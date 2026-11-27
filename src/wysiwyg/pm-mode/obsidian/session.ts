import type { EditorView as CmView, ViewUpdate } from "@codemirror/view";
import { setIcon, type Menu } from "obsidian";
import type { CommonSettings, TategakiV2Settings } from "../../../types/settings";
import { t } from "../../../shared/i18n";
import { resolveAutoTcyDigitRange } from "../../../shared/aozora-tcy";
import { PmModeDisplay, type PmModeOpenTimings, type PmModeUpdateTimings } from "../pm/view";
import type { PmModeDecorationSettings } from "../pm/decorations";
import { createPmModeMount, type PmModeMount } from "./mount";
import { markCalloutColorForm } from "../../shared/callout-colors";
import { PmModeCmFollower } from "./cm-follower";
import { PmModeOffscreenSkip } from "./offscreen-skip";
import { PmModeChunkSkip } from "./chunk-skip";
import { computePmModeStyle } from "./styles/settings-style";
import { ObsidianPmModeParts, type PmModeObsidianEnv } from "./parts";
import { PmModeEditGuard, readSelectionHints } from "./edit-guard";
import { PmModeSourceOwner, PmModeWriteLifetime, type SourceOwnerBinding } from "./source-owner";
import { syncDisplaySelection } from "./display-selection";
import { showPmModeEditNotice } from "./key-notice";
import { showPmModeDeletedNotice, showPmModePlainEditDiscardedNotice, showPmModePlainEditNotice, showPmModePlainEditUnavailableNotice } from "./input-notice";
import { PmModePlainEdit, type PmModePlainEditPort } from "./plain-edit";
import { PmModeInput, type PmModeFocusEntry } from "./input-wiring";
import { readDisplaySettings } from "./display-settings";
import { createTailSpacerElement } from "./display-visuals";
import { createCollapsePreview } from "./collapse-preview";
import { readContentOrigin } from "./content-coordinates";
import { createCompositionWidgetElement, normalizePreeditDisplay } from "./composition-presentation";
import type { SurfaceRecord } from "./input-surface";
import type { EditContext } from "../input/edit-target";

/**
 * The folded heading lines after a CM change. Each heading's line start is mapped through the
 * change (after text inserted there) and its line end before text inserted there; the line
 * holding the mapped start is the heading's new line. So a line break typed before the heading
 * moves the fold with it, and edits on both sides of an unedited heading in one transaction keep
 * it (M1-3/M1-4 review R3, Q1: an intended difference from V's shift by the total line delta,
 * M1 design §9). When the heading's whole text was deleted (the mapped end is not after the
 * mapped start), the fold is dropped rather than passed to the next line. The line model then
 * drops the lines that are no longer foldable headings.
 */
export function shiftCollapsedForUpdate(collapsed: ReadonlySet<number>, update: ViewUpdate, sectionEnd?: (line: number) => number | null | undefined): Set<number> {
	const mapped = new Set<number>();
	const before = update.startState.doc, after = update.state.doc;
	for (const line of collapsed) {
		if (line < 0 || line >= before.lines) continue;
		const heading = before.line(line + 1);
		const start = update.changes.mapPos(heading.from, 1), end = update.changes.mapPos(heading.to, -1);
		if (end <= start) continue;
		// 1.5.0 A2 round 1 (D-A2-12): the same rule as `mapCollapsedHeadingLines`: the fold goes when the update removes the lines it hides.
		const last = sectionEnd?.(line);
		if (last !== undefined && last !== null && last > line && last < before.lines && update.changes.mapPos(before.line(last + 1).to, -1) <= update.changes.mapPos(heading.to, 1)) continue;
		mapped.add(after.lineAt(start).number - 1);
	}
	return mapped;
}

/** The time of the last rebuild after a CM change, in ms (M1-5 diagnostics). */
export interface PmModeRebuildTimings {
	/** Reading CM's whole text. */
	text: number;
	/** The whole rebuild (folds, text, display update, presentation). */
	total: number;
	display: PmModeUpdateTimings | null;
}
/** The time of building the session (opening), in ms (M1-5 diagnostics). */
export interface PmModeSessionOpenTimings {
	/** The whole constructor. */
	total: number;
	/** The shadow root and its frame. */
	mount: number;
	/** The display: model, chunk layout, decorations, ProseMirror's view (`stages`). */
	display: number;
	stages: PmModeOpenTimings;
	/** The rest: the CodeMirror subscription and the presentation. */
	rest: number;
}

/** Switches for comparisons in tests and benches (not settings). */
export interface PmModeSessionOptions {
	/** Focus may return only to the active, open view. */
	isActive?(): boolean;
	/** 1.5.0 A5 (D-A5-9): the box of the outline list while it lies over the display (null when closed): a caret that is revealed is shown to the left of it. */
	revealObscured?: () => DOMRect | null;
	/** 1.5.0 A5 (D-A5-11): what the button "Discard composition" of a notice runs (null where there is nothing to discard). */
	offerDiscard?(): (() => void) | null;
	/** The persistent view's identity, path, write stop and notices (M2-2a). */
	sourceOwner?: SourceOwnerBinding;
	/**
	 * The input surface, the focus, the pointer lending and the range display (M2-2b). On with `sourceOwner` (the
	 * product's way in) and off without it, unless set: the M1 tests open a display with no owner and no surface.
	 */
	inputSurface?: boolean;
	/** The view out of the accessibility tree (D25). On unless false. */
	accessibilityHidden?: boolean;
	/**
	 * Skip the layout of blocks outside the view (offscreen-skip.ts). Off unless true: turning it on costs time
	 * that grows with the square of the number of paragraphs (M1-5 report §12; D25 as revised on 2026-10-21).
	 */
	offscreenSkip?: boolean;
	/**
	 * Group runs of text lines into chunks in the view's document (CHUNK1). On unless false, and off with
	 * `offscreenSkip`: that skip is per line on the root's children, so it is measured on the flat view.
	 */
	chunked?: boolean;
	/**
	 * Skip the chunks outside the view, with estimated sizes until they are shown (CHUNK2-B, chunk-skip.ts;
	 * chunked-skip design §9). On unless false; only with chunks.
	 */
	chunkSkip?: boolean;
	/** 1.5.0 A1a: the shared menu's items after Copy, Cut and Paste (the view's commands: `command-adapter.ts`). */
	commandMenu?: (menu: Menu) => void;
	/** 1.5.0 A1a: something the toolbar's buttons depend on may have changed (CodeMirror changed: can-undo; the input surface's state changed): the view reads the states again, if they differ. */
	onCommandStateChange?: () => void;
	/** 1.5.0 A3e: the display was made again for a reason other than a CodeMirror update (a fold of a heading, a setting): what the view's outline shows may have changed. */
	onDisplayRebuilt?: () => void;
}

export class PmModeSession {
	private inputRecord: { record: SurfaceRecord; closed(): void } | null = null;
	/** Disabled: only this no-op hook runs; no recorder, DOM listener or serializer is called. */
	private readonly recordInput: SurfaceRecord = (kind, detail) => { try { this.inputRecord?.record(kind, detail); } catch { /* Diagnostics cannot interrupt an input. */ } };
	/** 1.5.0 A3d: the diagnostics of the clicks on parts (`part-clicks.ts`: a link opened, a callout folded) go the way the input's do. */
	readonly recordPart: SurfaceRecord = (kind, detail) => this.recordInput(kind, detail);
	/** One read-only diagnostic subscriber per session; never replaces the surface. */
	subscribeInputRecords(record: SurfaceRecord, closed: () => void): () => void {
		if (this.destroyed || this.inputRecord) throw new Error("Input record subscription unavailable");
		const entry = { record, closed }; this.inputRecord = entry;
		return () => { if (this.inputRecord === entry) this.inputRecord = null; };
	}

	readonly editGuard = new PmModeEditGuard();
	readonly sourceOwner: PmModeSourceOwner;
	/** The input surface and what keeps the focus on it; null when the session was made without it. */
	readonly input: PmModeInput | null;
	/**
	 * 1.5.0 A3c: the paragraph plain editing (the field over the block the caret is in); null where there is no input surface. The input surface's parts ask it through `plainEditPort` (made before it, so
	 * the surface can be given it).
	 */
	plainEdit: PmModePlainEdit | null = null;
	private readonly plainEditPort: PmModePlainEditPort = {
		isActive: () => this.plainEdit?.isActive() ?? false, focus: () => this.plainEdit?.focus() ?? false, owns: event => this.plainEdit?.owns(event) ?? false,
		ownsElement: element => this.plainEdit?.ownsElement(element) ?? false, handleEscape: event => this.plainEdit?.handleEscape(event) ?? false,
		holdsCaret: () => this.plainEdit?.holdsCaret() ?? false, caretRect: () => this.plainEdit?.caretRect() ?? null,
	};
	readonly mount: PmModeMount;
	readonly display: PmModeDisplay;
	readonly skip: PmModeOffscreenSkip;
	/** Null without chunks or with `chunkSkip: false`. */
	readonly chunkSkip: PmModeChunkSkip | null;
	private follower: PmModeCmFollower;
	/** A1a: told after each CodeMirror update (`options.onCommandStateChange`). */
	private readonly onCommandStateChange: (() => void) | undefined;
	private readonly onDisplayRebuilt: (() => void) | undefined;
	/** 1.5.0 A5 (D-A5-17): where the outline list lies over the display now (null while it does not), and the room (CSS px) written at the start of a vertical document for it. */
	private readonly revealObscured: (() => DOMRect | null) | undefined;
	private headRoom = 0;
	private destroyed = false;
	private renderedSettings: { enableRuby: boolean; plainTextView: boolean };
	/** Folded heading lines (the view's state; CM's text is not changed). */
	private collapsed = new Set<number>();
	private readonly parts: ObsidianPmModeParts | null;
	private timings: PmModeRebuildTimings | null = null;
	private readonly openTiming: PmModeSessionOpenTimings;
	/** The style the blocks were last measured with (offscreen-skip.ts). */
	private measuredStyle = "";
	/** D-C-22: the writing mode the display was last given; a change of it (not of any other setting) shows the caret again. */
	private presentedWritingMode = "";
	/** Without `env` (pure tests), Obsidian parts are not drawn and atoms show their source text. */
	constructor(container: HTMLElement, readonly cm: CmView, private settings: TategakiV2Settings, private common: CommonSettings = settings.common, env?: PmModeObsidianEnv, options: PmModeSessionOptions = {}) {
		const t0 = performance.now();
		this.onCommandStateChange = options.onCommandStateChange;
		this.onDisplayRebuilt = options.onDisplayRebuilt;
		this.revealObscured = options.revealObscured;
		this.mount = createPmModeMount(container, settings, common, changed => {
			if (changed.height) this.skip?.remeasure();
			this.chunkSkip?.onLineLengthChange();
			this.input?.layoutChanged();
			this.plainEdit?.relayout();
		});
		const chunked = options.chunked !== false && options.offscreenSkip !== true;
		this.chunkSkip = chunked && options.chunkSkip !== false ? new PmModeChunkSkip(this.mount.pmHost, this.mount.scroll, () => { this.input?.chunkLayoutChanged(); this.plainEdit?.relayout(); }, () => this.input?.chunkShown()) : null;
		const t1 = performance.now();
		this.parts = env ? new ObsidianPmModeParts(env, () => ({ settings: this.settings, writingMode: computePmModeStyle(this.settings, this.common).writingMode }), () => this.partsLayoutChanged()) : null;
		try {
			const presentation = computePmModeStyle(settings, common);
			this.display = new PmModeDisplay(this.mount.pmHost, cm.state.doc.toString(), this.options(), {
				presentation: { classes: presentation.classes, writingMode: presentation.writingMode },
				parts: this.parts ?? undefined, partHost: this.mount.host,
				icon: (element, name) => setIcon(element, name), label: key => t(key),
				onToggleFold: line => this.toggleFold(line),
				// A1e (E1): the tooltip of what a folded heading hides, put in the icon's own window.
				collapsePreview: createCollapsePreview(),
				decorationSettings: this.decorationSettings(),
				accessibilityHidden: options.accessibilityHidden !== false,
				chunked,
				chunks: this.chunkSkip?.hooks,
				// R2-6: Typewriter's tail spacer element is made here (it writes its size with Obsidian's helper), not in the pure layer.
				createTailSpacer: createTailSpacerElement,
				// M4b (D-M4-1): the reserved room of a composition: an element with the stylesheet's class (the window is the display's at the time it is made).
				createCompositionWidget: text => createCompositionWidgetElement(this.mount.pmHost.ownerDocument, text),
			});
			const t2 = performance.now();
			this.measuredStyle = this.styleKey();
			this.presentedWritingMode = computePmModeStyle(this.settings, this.common).writingMode;
			this.skip = new PmModeOffscreenSkip(this.display.view.dom, options.offscreenSkip === true);
			this.renderedSettings = this.options().settings;
			const notice = options.sourceOwner?.notice ?? showPmModeEditNotice;
			const mac = /Mac/.test(container.ownerDocument.defaultView?.navigator.platform ?? "");
			this.sourceOwner = new PmModeSourceOwner(cm, this.editGuard, () => this.editContext(), { ...(options.sourceOwner ?? {
				lifetime: new PmModeWriteLifetime(), getPath: () => env?.getSourcePath() ?? null, getPair: () => cm,
				rangeDisplay: "custom-highlight", notice: showPmModeEditNotice,
			}), mac, notice: (reason, operation) => { this.recordInput("notice", { reason, operation }); notice(reason, operation); }, deleted: info => { this.recordInput("notice", { reason: "deleted", ...info }); (options.sourceOwner?.deleted ?? showPmModeDeletedNotice)(info); } }, () => !!this.input && (this.input.surface.isComposing() || !!this.input.surface.text()));
			this.input = (options.inputSurface ?? !!options.sourceOwner)
				? new PmModeInput({ container, mount: this.mount, display: this.display, owner: this.sourceOwner,
					isActive: options.isActive, record: this.recordInput, commandMenu: options.commandMenu, onSurfaceStateChange: options.onCommandStateChange, rangeDisplay: options.sourceOwner?.rangeDisplay ?? "custom-highlight", resync: () => this.syncSelection(),
					// M4b (D-M4-8): the setting is read where a composition starts, from the settings the view has now.
					preeditDisplay: () => normalizePreeditDisplay(this.settings.pmPreeditDisplay),
					// M3c: the settings of the pseudo caret, the band, the visual focus and Typewriter are the current writing mode's keys (`display-settings.ts`).
					displaySettings: readDisplaySettings(settings, common),
					onRevealPosition: (line, offset, scale) => this.chunkSkip?.keepAfterReveal(line, offset, scale), revealObscured: () => options.revealObscured?.() ?? null, offerDiscard: () => options.offerDiscard?.() ?? null, plainEdit: this.plainEditPort })
				: null;
			if (this.input) { this.plainEdit = this.createPlainEdit(container, this.input, () => options.isActive?.() !== false, mac); this.sourceOwner.afterGuard = () => this.plainEdit?.flushPending(); }
			this.follower = this.createFollower();
			if (!this.follower.attach()) throw new Error("CodeMirror subscription failed");
			this.syncSelection();
			this.applyStyle();
			const t3 = performance.now();
			this.openTiming = { total: t3 - t0, mount: t1 - t0, display: t2 - t1, stages: this.display.openTimings, rest: t3 - t2 };
		} catch (error) {
			this.plainEdit?.destroy();
			this.input?.destroy();
			this.sourceOwner?.destroy();
			this.follower?.detach();
			this.chunkSkip?.destroy();
			this.skip?.destroy();
			this.display?.destroy();
			this.mount.destroy();
			throw error;
		}
	}
	private createFollower(): PmModeCmFollower {
		return new PmModeCmFollower(this.cm, update => {
			const checked = this.sourceOwner.observe(update);
			if (update.docChanged) {
				if (checked) {
					this.display.applyChecked(this.display.state, checked.after);
					this.collapsed = new Set(checked.options.collapsedHeadingLines);
				} else this.rebuild(update);
			}
			// A3c: the block the field is open on is carried through the change (and its decorations made again) before the selection is synced
			if (update.docChanged) this.plainEdit?.documentChanged(update);
			this.syncSelection(update.transactions);
			this.input?.transactionsApplied(update.transactions, this.sourceOwner.history.running);
			this.onCommandStateChange?.();
			// A3c: the caret left the block the field is open on (a click, a key, a command): the field is written and opened on the block the caret is in
			this.plainEdit?.selectionChanged();
		}, [this.editGuard.extension, this.sourceOwner.history.extension, this.input?.navigation.extension ?? []],
		// A3d R3 (D-A3d-19): the note's own editor took or lost the focus: the caret and the range are drawn or taken away (nothing is synced)
		() => this.input?.noteFocusChanged());
	}
	/** 1.5.0 A3c: the paragraph plain editing's controller, with what it asks of the session. */
	private createPlainEdit(container: HTMLElement, input: PmModeInput, isActive: () => boolean, mac: boolean): PmModePlainEdit {
		return new PmModePlainEdit({
			container, scrollHost: this.mount.scroll, display: this.display, owner: this.sourceOwner,
			writingMode: () => (computePmModeStyle(this.settings, this.common).writingMode === "horizontal-tb" ? "horizontal-tb" : "vertical-rl"),
			mac,
			plainTextView: () => this.settings.wysiwyg.plainTextView === true,
			surfaceBusy: () => input.surface.documentAction() !== "ready",
			onActiveChange: active => { input.setDisplaySettings(readDisplaySettings(this.settings, this.common, active)); this.onCommandStateChange?.(); },
			onTextChange: () => this.onCommandStateChange?.(),
			focusSurface: () => { input.focusFromEntry("command"); },
			// R2: the input surface's own condition for taking the focus back (`canRestoreFocus` of `input-wiring.ts`)
			canFocus: () => isActive() && container.ownerDocument.hasFocus(),
			notify: notice => {
				this.recordInput("notice", { reason: `plain-edit-${notice.kind}` });
				if (notice.kind === "target-changed" || notice.kind === "leave-blocked") showPmModePlainEditNotice(notice.kind);
				else if (notice.kind === "discarded") showPmModePlainEditDiscardedNotice(notice.text);
				else showPmModePlainEditUnavailableNotice(notice.reason);
			},
			ariaLabel: () => t("toolbar.source.toggle"),
			record: this.recordInput,
		});
	}
	private editContext(): EditContext {
		const hints = readSelectionHints(this.cm.state);
		return { state: this.display.state, options: this.options(), selection: this.cm.state.selection.main, anchorHint: hints?.anchor, headHint: hints?.head };
	}
	private syncSelection(transactions: readonly import("@codemirror/state").Transaction[] = []): void {
		// R2-5: the visual focus is decided first, so the display's selection update (and its one ProseMirror update) draws it; `selectionSynced` draws what that update did not.
		this.input?.prepareFocus();
		syncDisplaySelection(this.display, this.editContext());
		this.input?.selectionSynced(transactions);
	}
	/** The leaf became active, or the view opened while active (the entries of the focus, M2 design §6.1). */
	focusInput(reason: PmModeFocusEntry): boolean { return !this.destroyed && !!this.input?.focusFromEntry(reason); }
	private options() {
		return { collapsedHeadingLines: new Set(this.collapsed), settings: { enableRuby: this.settings.wysiwyg.enableRuby !== false, plainTextView: this.settings.wysiwyg.plainTextView === true } };
	}
	private decorationSettings(): PmModeDecorationSettings {
		const range = resolveAutoTcyDigitRange(this.settings.wysiwyg);
		return { autoTcy: { enabled: this.settings.wysiwyg.enableAutoTcy === true, minDigits: range.minDigits, maxDigits: range.maxDigits, digitsOnly: this.settings.wysiwyg.autoTcyDigitsOnly === true },
			writingMode: computePmModeStyle(this.settings, this.common).writingMode };
	}
	private styleKey(): string {
		const style = computePmModeStyle(this.settings, this.common);
		return JSON.stringify([style.variables, style.classes, style.writingMode]);
	}
	private applyStyle(): void {
		const style = computePmModeStyle(this.settings, this.common);
		this.display.setPresentation(style.classes, style.writingMode);
		this.display.setDecorationSettings(this.decorationSettings());
	}
	private rebuild(update?: ViewUpdate): void {
		if (this.destroyed) return;
		const t0 = performance.now();
		if (update) this.collapsed = shiftCollapsedForUpdate(this.collapsed, update, line => this.display.state.lineModel.lineHeadingSectionEnd[line]);
		const options = this.options();
		const t1 = performance.now();
		const text = this.cm.state.doc.toString();
		const t2 = performance.now();
		this.display.update(text, options);
		// The line model keeps only the lines that are still foldable headings.
		this.collapsed = new Set(this.display.state.lineModel.collapsedHeadingLines);
		this.renderedSettings = options.settings;
		this.applyStyle();
		// A3c: the display's nodes were replaced: the plain editing's decorations are made again for the block the field is on. (R10: after a CodeMirror update the follower's `documentChanged` does it, once, for
		// the block carried through the change; here, with the lines of the field as they were before it, it would be made twice)
		if (!update) this.plainEdit?.reapply();
		this.syncSelection();
		this.timings = { text: t2 - t1, total: performance.now() - t0, display: this.display.lastTimings };
		// 1.5.0 A3e: a rebuild that no CodeMirror update asked for (a fold of a heading, the Ruby display turned on or off) changes what the display shows and what the outline lists: the outline is told. A rebuild for a
		// CodeMirror update is followed by the follower's own notice (`onCommandStateChange`). (A hook of its own: the toolbar's states are read where the settings change, `PmModeView.updateSettings`.)
		if (!update) this.onDisplayRebuilt?.();
	}
	/** The last rebuild's stages (for diagnostics). */
	get lastRebuildTimings(): PmModeRebuildTimings | null { return this.timings; }
	/** The stages of building this session (for diagnostics). */
	get openTimings(): PmModeSessionOpenTimings { return this.openTiming; }
	/** A fold toggle was clicked (V:2017-2041 toggleHeadingFold, without the selection and scroll). A3a (D-A3-5): a fold that hides the caret's line moves the caret to the heading's text (Nyoze's `headingFold.ts`). */
	toggleFold(line: number): void {
		if (this.destroyed) return;
		const end = this.display.state.lineModel.lineHeadingSectionEnd[line];
		if (end === null || end === undefined || end <= line) return;
		const next = new Set(this.collapsed);
		if (next.has(line)) next.delete(line); else { next.add(line); this.moveCaretOutOf([line]); }
		this.collapsed = next;
		this.rebuild();
	}
	/** The selection's lines (the anchor's and the head's, 0-based). */
	private selectionLines(): number[] {
		const { doc, selection } = this.cm.state, { anchor, head } = selection.main;
		return [doc.lineAt(head).number - 1, doc.lineAt(anchor).number - 1];
	}
	/** Where `headings` (heading lines, in the order of the note) are folded, the caret (not a range) goes to the text of the first one that hides its line; one selection transaction. */
	private moveCaretOutOf(headings: readonly number[]): void {
		// (a range stays: what a range holds that a fold hides is told where it is written, A2)
		if (!this.cm.state.selection.main.empty) return;
		const state = this.display.state, ends = state.lineModel.lineHeadingSectionEnd, lines = this.selectionLines();
		for (const heading of [...headings].sort((a, b) => a - b)) {
			const end = ends[heading];
			if (end === null || end === undefined || !lines.some(line => line > heading && line <= end)) continue;
			const text = state.lines[heading] ?? "", marker = /^#{1,6}[ \t]+/.exec(text);
			this.sourceOwner.placeCaret(state.lineRanges[heading].from + (marker ? marker[0].length : text.length));
			return;
		}
	}
	/**
	 * 1.5.0 A3a (D-A3-5): the fold commands: the fold of the section the caret is in (the nearest heading at or above its line; none above the first heading: nothing), every heading that has something under it folded, or
	 * every fold taken off. The display is made again once; a fold that hides the caret moves it to the heading. Whether anything changed.
	 */
	foldCommand(kind: "toggle" | "fold-all" | "unfold-all"): boolean {
		if (this.destroyed) return false;
		const ends = this.display.state.lineModel.lineHeadingSectionEnd, foldable = (line: number): boolean => { const end = ends[line]; return end !== null && end !== undefined && end > line; };
		if (kind === "unfold-all") {
			if (!this.collapsed.size) return false;
			this.collapsed = new Set(); this.rebuild(); return true;
		}
		if (kind === "fold-all") {
			const all = new Set<number>();
			for (let line = 0; line < ends.length; line++) if (foldable(line)) all.add(line);
			if (all.size === this.collapsed.size && [...all].every(line => this.collapsed.has(line))) return false;
			this.moveCaretOutOf([...all]); this.collapsed = all; this.rebuild(); return true;
		}
		let heading = this.selectionLines()[0];
		while (heading >= 0 && (ends[heading] === null || ends[heading] === undefined)) heading--;
		if (heading < 0 || !foldable(heading)) return false;
		this.toggleFold(heading);
		return true;
	}
	/** Lay every block out once more and remember its size (a theme change; offscreen-skip.ts). */
	remeasureLayout(): void {
		if (this.destroyed) return;
		this.skip.remeasure();
		this.input?.layoutChanged();
		this.plainEdit?.relayout();
	}
	/** 1.5.0 A5 (D-A5-28): the theme changed (`css-change`): the form of Obsidian's callout colours (colours, or the numbers of an RGB colour) is read again. */
	refreshCalloutColorForm(): void {
		if (this.destroyed) return;
		markCalloutColorForm(this.mount.host);
	}
	/** 1.5.0 A3d (D-A3d-11, D-A3d-42): a part changed its size without a change of the note (Obsidian folded or unfolded a callout): the caret, the range and the paragraph plain editing's field are placed again. */
	partsLayoutChanged(): void {
		if (this.destroyed) return;
		this.input?.layoutChanged();
		this.plainEdit?.relayout();
	}
	/** Folded heading lines (for tests and diagnostics). */
	get collapsedLines(): ReadonlySet<number> { return this.collapsed; }
	checkFollow(): boolean {
		if (this.destroyed) return false;
		if (this.follower.isAttached()) return true;
		this.follower.detach();
		this.sourceOwner.reconnect();
		this.follower = this.createFollower();
		if (!this.follower.attach()) return false;
		this.rebuild();
		return true;
	}
	/** The room at the start of the document now (CSS px; for tests and diagnostics). */
	get headRoomExtent(): number { return this.headRoom; }
	/**
	 * 1.5.0 A5 (D-A5-17): while the outline list lies over the right side of a vertical document, the start of the document (the right end) is given room as wide as the part of the list that covers the display, so the first
	 * columns can be scrolled out to the left of the list (the scroll cannot go past the start otherwise). The room is the scrolling element's own padding at its start side (a custom property, `--tategaki-pm-head-room`): it is
	 * outside the display's root, so no block, chunk or line changes its size or its place in the document; the content moves by the room along the scroll's origin and the scroll is moved by the same length, so what is
	 * shown does not move. The input surface and the overlays (the caret, the band, the range) are in the scrolling element's content coordinates, so they are drawn again (`layoutChanged`). It is 0 for a horizontal
	 * document (each line's right end cannot be moved out from under the list without laying the lines out again: a known limit) and while the list is closed. Called when the list opens, closes or changes its size, and
	 * when the settings change (the writing direction).
	 */
	syncHeadRoom(): void {
		if (this.destroyed) return;
		const scroll = this.mount.scroll, win = scroll.ownerDocument.defaultView;
		if (!win) return;
		const covered = this.revealObscured?.() ?? null;
		const vertical = win.getComputedStyle(scroll).writingMode.startsWith("vertical");
		let room = 0;
		if (covered && vertical) {
			const origin = readContentOrigin(scroll), box = scroll.getBoundingClientRect();
			const viewRight = box.left + (scroll.clientLeft + scroll.clientWidth) * origin.scale;
			room = Math.max(0, Math.ceil((viewRight - covered.left) / origin.scale));
		}
		if (room === this.headRoom) return;
		const delta = room - this.headRoom, before = scroll.scrollLeft;
		this.headRoom = room;
		scroll.setCssProps({ "--tategaki-pm-head-room": `${room}px` });
		// the content moved by `delta` toward the end (left) of the scrolling element's origin; the scroll follows (the browser keeps it inside the new range)
		if (vertical) scroll.scrollLeft = Math.min(0, before - delta);
		this.input?.chunkLayoutChanged();
		this.input?.layoutChanged();
	}
	updateSettings(settings: TategakiV2Settings, common: CommonSettings = settings.common): void {
		const rebuild = this.renderedSettings.enableRuby !== (settings.wysiwyg.enableRuby !== false) || this.renderedSettings.plainTextView !== (settings.wysiwyg.plainTextView === true);
		this.settings = settings; this.common = common;
		this.mount.updateSettings(settings, common);
		// M3c: a change of the caret's width or color, the three flags or Typewriter reaches the open view here (the plugin's `updateSettings` calls every open view).
		this.input?.setDisplaySettings(readDisplaySettings(settings, common, this.plainEdit?.isActive() ?? false));
		if (rebuild) this.rebuild(); else this.applyStyle();
		// Font, line height, ruby and writing mode change the size of every block; a rebuild for the
		// settings replaces every block. Other settings do not need the full layout.
		const style = this.styleKey();
		if (rebuild || style !== this.measuredStyle) { this.measuredStyle = style; this.skip.remeasure(); this.chunkSkip?.onLineLengthChange(); this.input?.layoutChanged(); }
		// D-C-22 (O-3): the writing mode changed: the new layout starts at the head of the document; the caret (a range's head) is shown once, in the next display frame.
		const writingMode = computePmModeStyle(settings, common).writingMode;
		if (writingMode !== this.presentedWritingMode) { this.presentedWritingMode = writingMode; this.input?.writingModeChanged(); }
		// Frontmatter depends on the hide / show settings and the writing mode.
		this.parts?.refreshFrontmatter();
		// A3c: the font, the line height or the writing direction changed what the field needs
		this.plainEdit?.relayout();
		// A5 (D-A5-17): the room at the start of a vertical document is for a vertical one only
		this.syncHeadRoom();
	}
	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		try { this.inputRecord?.closed(); } catch { /* Diagnostics cannot interrupt closing a view. */ }
		this.inputRecord = null;
		this.plainEdit?.destroy();
		this.input?.destroy();
		this.sourceOwner.destroy();
		this.follower.detach();
		this.chunkSkip?.destroy();
		this.skip.destroy();
		this.display.destroy();
		this.mount.destroy();
	}
}
