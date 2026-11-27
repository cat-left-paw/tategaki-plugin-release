import { MarkdownEditingModeError } from "../../sot/markdown-editing-mode";
import { ItemView, MarkdownView, Notice, Scope, TFile, type WorkspaceLeaf } from "obsidian";
import type { EditorView as CmView } from "@codemirror/view";
import type TategakiV2Plugin from "../../../core/plugin";
import type { TategakiV2Settings } from "../../../types/settings";
import { t } from "../../../shared/i18n";
import { getNoteDisplayTitle } from "../../../shared/note-title";
import { createPmModeTabTitle, type PmModeTabTitle } from "./tab-title";
import { computePmModeStyle } from "./styles/settings-style";
import { TATEGAKI_PM_VIEW_TYPE, canOpenPmMode } from "./entry";
import { resolvePmModeCapabilities, type PmModeCapabilities } from "./capabilities";
import { PmWorkspaceController } from "./pm-workspace";
import { PmModeSession } from "./session";
import type { PmModeObsidianEnv } from "./parts";
import { NO_BLOCK_READINGS, PmModeWriteLifetime, type CommandReceipt } from "./source-owner";
import { showPmModeEditNotice } from "./key-notice";
import { ownerScopeKeys } from "./key-router";
import { PmModeCompositionRecovery } from "./composition-recovery";
import type { DocumentActionStatus } from "./document-action";
import { showPmModeLeaveBlockedNotice, showPmModeLostTextNotice, showPmModePlainEditDiscardedNotice, showPmModePlainEditNotice } from "./input-notice";
import { navigationScopeKeys } from "./navigation/scope-keys";
import { createPmModeToolbar, type PmModeToolbar } from "./toolbar";
import { isToolbarDisplayActivation } from "../../shared/toolbar-display-keys";
import { ToolbarAutoHide } from "../../shared/toolbar-auto-hide";
import { ToolbarSingleRow } from "../../shared/toolbar-single-row";
import { INLINE_FORMATS, type InlineFormat, type InlineFormatReading } from "../input/source-command-inline";
import { BLOCK_COMMAND_IDS, type BlockCommand, type BlockCommandId, type BlockReading, type BlockReadings } from "../input/source-command-block";
import { NO_NOTATION_READINGS, NOTATION_IDS, type NotationId, type NotationReading, type NotationReadings } from "../input/source-command-notation";
import { RubyInputModal, type RubyInputResult } from "../../../shared/ui/ruby-input-modal";
import { LinkInputModal, type LinkInputResult } from "../../../shared/ui/link-input-modal";
import { createPmModeCommandAdapter, createPmModeHeaderActionDefinitions, pmModeCommandDisabledReason, type PmModeCommandHost } from "./command-adapter";
import { createViewHeaderActions, type ViewHeaderActions } from "../../shared/view-header-actions";
import { CommandContextMenu } from "../../shared/command-context-menu";
import { FileSwitchModal } from "../../../shared/ui/file-switch-modal";
import { orderFileSwitchItems } from "./file-switch";
import { ensureNewNote, newNotePath } from "./new-note";
import { NewNoteModal } from "../../../shared/ui/new-note-modal";
import { SettingsPanelModal } from "../../../shared/ui/settings-panel/settings-panel";
import { matchTabSwitchCommand, readTabSwitchHotkeys, type HotkeySource, type KeyContext } from "./tab-switch-keys";
import { PmModeOutlinePanel, rememberOutlineOpen, takeRememberedOutlineOpen } from "./outline-panel";
import { createPmModeOutlineHost } from "./outline-host";
import { createPartClicks, type PartClicks } from "./part-clicks";

/** A1b: the toolbar's label of each inline format (the notice names it), and the notice's words for a refusal of the plan (the other refusals are the environment's, told by the owner). */
const INLINE_FORMAT_LABEL: Readonly<Record<InlineFormat, "toolbar.bold" | "toolbar.italic" | "toolbar.strikethrough" | "toolbar.highlight" | "toolbar.inlineCode">> = { strong: "toolbar.bold", em: "toolbar.italic", strike: "toolbar.strikethrough", highlight: "toolbar.highlight", code: "toolbar.inlineCode" };
const INLINE_REFUSAL_REASON: Readonly<Partial<Record<string, "pm.notice.format.reason.structure" | "pm.notice.format.reason.inside-inline" | "pm.notice.format.reason.partial-ruby" | "pm.notice.format.reason.location" | "pm.notice.format.reason.busy" | "pm.notice.format.reason.setext" | "pm.notice.format.reason.html-start" | "pm.notice.format.reason.callout-join">>> = {
	setext: "pm.notice.format.reason.setext", "html-start": "pm.notice.format.reason.html-start", "callout-join": "pm.notice.format.reason.callout-join",
	busy: "pm.notice.format.reason.busy",
	structure: "pm.notice.format.reason.structure", "newline-in-payload": "pm.notice.format.reason.structure", "inside-inline": "pm.notice.format.reason.inside-inline", "partial-ruby": "pm.notice.format.reason.partial-ruby",
	"partial-atom": "pm.notice.format.reason.location", "atom-neighbor": "pm.notice.format.reason.location", gap: "pm.notice.format.reason.location",
};

/** A1c: the words the notice of a refused block command names the command by (the toolbar's own labels). */
function blockCommandLabel(command: BlockCommand): string {
	switch (command.kind) {
		case "heading": return t("toolbar.heading.level", { level: command.level });
		case "clearHeading": return t("toolbar.heading.clear");
		case "bullet": return t("toolbar.bulletList");
		case "task": return t("toolbar.taskList");
		case "ordered": return t("toolbar.orderedList");
		case "quote": return t("toolbar.blockquote");
		case "code": return t("toolbar.codeBlock");
		case "rule": return t("toolbar.horizontalRule");
	}
}

/** A1d: the toolbar's labels of the ruby, link, tate-chu-yoko and clearing commands (the notice of a refusal names the command by them). */
const NOTATION_LABEL: Readonly<Record<NotationId, "toolbar.linkInsert" | "toolbar.rubyInsert" | "toolbar.tcyInsert" | "toolbar.clearFormatting">> = { link: "toolbar.linkInsert", ruby: "toolbar.rubyInsert", tcy: "toolbar.tcyInsert", clearFormatting: "toolbar.clearFormatting" };

export class PmModeView extends ItemView {
	currentFile: TFile | null = null;
	pairedMarkdownLeaf: WorkspaceLeaf | null = null;
	pairedMarkdownView: MarkdownView | null = null;
	pairedMarkdownBadgeLeaf: WorkspaceLeaf | null = null;
	pairedMarkdownBadgeEl: HTMLElement | null = null;
	pairedMismatchNotified = false;
	private closed = false;
	private session: PmModeSession | null = null;
	private readonly writeLifetime = new PmModeWriteLifetime();
	private readonly compositionRecovery = new PmModeCompositionRecovery(this.app, () => this.session?.input?.surface ?? null,
		() => !this.closed && this.app.workspace.getActiveViewOfType(PmModeView) === this, () => this.restoreInputFocus());
	/** The running session, or null (for the development diagnostics, M1-5). */
	get activeSession(): PmModeSession | null { return this.session; }
	private readonly workspaceController = new PmWorkspaceController(this);
	private capabilities: PmModeCapabilities;
	/** The document the view's element was in when the view was made (R3-1): a popout move puts the element into another one (`checkWindow`). */
	private boundDocument: Document | null = null;
	/** A rebuild of the view for the window it moved into is going on (R3-1): the notices that come meanwhile are not acted on. */
	private reopening = false;
	private escapeDisposer: (() => void) | null = null;
	private navigationScopeDisposers: (() => void)[] = [];
	/** M4a (D-M4-12): the surface was settled for the closing of this view (a composition ended, what was left on it told); done once. */
	private settled = false;
	/** M4a (R4-1, D-M4-13): the text of a session that went away, until the session that takes it over has it (if none ever does, closing the view tells it). */
	private carried: string | null = null;
	/** M4a: this view's held text goes to the view that replaces it in a new window (`reopenInThisWindow`): closing this one tells nothing. */
	private handingOver = false;
	/** M4a (D-M4-11): the state an entry that events run again and again (the single-view constraint) last told about, so that it tells once for a state. */
	private lastBlockedNotice: DocumentActionStatus | null = null;
	/** C-d (D-T-1): the three-button toolbar above the display, and the element of the frame that holds the display (the session's container: its size is the display's). */
	private toolbar: PmModeToolbar | null = null;
	/** A1h (D-A1h-3): the element the toolbar's buttons are in, and the five view operations (writing direction, file switch, page viewer, display settings, outline) in Obsidian's view header. */
	private toolbarEl: HTMLElement | null = null;
	private headerActions: ViewHeaderActions | null = null;
	private frameBody: HTMLElement | null = null;
	/** A1a (D-A1-6): hides the toolbar when typing or pressing in the body, shows it at the top edge or by the focus (the setting `autoHideToolbar`). */
	private autoHide: ToolbarAutoHide | null = null;
	private singleRow: ToolbarSingleRow | null = null;
	/** A1a (D-A1-1): the shared context menu's items after Copy, Cut and Paste (Select all, and the commands of the later stages). */
	private commandMenu: CommandContextMenu | null = null;
	/** A1a (D-A1-8): what the toolbar's buttons last read (can-undo, can-redo, what the surface holds, the note's mode): the buttons are read again only when it differs. */
	private commandStateKey = "";
	/** A1b (D-A1-8): what the inline format commands may do with the selection now, read when the states are read (the selection's line only, never the text). */
	private inlineReadings = new Map<InlineFormat, InlineFormatReading>();
	/** A1c: what the block commands can do for the selection's lines now, and the caret's line's states (read with the inline formats). */
	private blockReadings: BlockReadings = NO_BLOCK_READINGS;
	/** A1d: what the ruby, link, tate-chu-yoko and clearing commands can do for the selection now (read with the others). */
	private notationReadings: NotationReadings = NO_NOTATION_READINGS;
	/** A0 (D-A0-6): makes the tab's header again when the note's title changes (`tab-title.ts`). */
	private tabTitle: PmModeTabTitle | null = null;
	/** 1.5.0 A3e (D-A3e-2): the outline of this view, made when it is first opened (`outline-panel.ts`). */
	private outline: PmModeOutlinePanel | null = null;
	/** 1.5.0 A3d: the Mod+click on a link and the fold of a callout (`part-clicks.ts`). */
	private partClicks: PartClicks | null = null;
	constructor(leaf: WorkspaceLeaf, private readonly plugin: TategakiV2Plugin) {
		super(leaf);
		// Obsidian 1.14.5 View/ItemView do not create a scope. Workspace delegates to view.scope.
		this.scope = new Scope(this.app.scope);
		const win = this.containerEl.ownerDocument.defaultView;
		this.capabilities = win && win !== window ? resolvePmModeCapabilities(win) : plugin.pmModeCapabilities;
	}
	getViewType(): string { return TATEGAKI_PM_VIEW_TYPE; }
	/** 1.5.0 A0 (D-A0-6): the note's title, as the current writing mode's tab shows it (the frontmatter `title`, else the file's name). */
	getDisplayText(): string { return getNoteDisplayTitle(this.app.metadataCache, this.currentFile); }
	getIcon(): string { return "user-round-pen"; }
	getCurrentFilePath(): string | null { return this.currentFile?.path ?? null; }
	isClosed(): boolean { return this.closed; }
	/** Command palette entry (K4); ordinary compositions have already ended when the palette opens. */
	requestCompositionRecovery(): void { this.compositionRecovery.request(); }
	/**
	 * 1.5.0 A5 (D-A5-11): the input surface has the focus again after the confirmation of "Discard composition" is closed (the notice's button had it and went). The surface does not take the focus while it is composing
	 * (`InputSurface.focus`), and a composition that was kept (cancel) is the case here: the element is given the focus as it is, only while it is composing, in use and not lent (D-A5-26: `focusComposingSurface`);
	 * nothing else is touched.
	 */
	private restoreInputFocus(): void {
		const input = this.session?.input;
		if (!input || this.session?.focusInput("command")) return;
		input.focusComposingSurface();
	}
	/** 1.5.0 A5 (D-A5-11): whether the input surface has a composition now (the command that discards it is in the palette only then). */
	hasComposition(): boolean { return (this.session?.input?.surface.compositionState() ?? null) !== null; }
	closeSelf(): void {
		if (this.closed) return;
		// M4a (D-M4-12): before `closed` is set (the owner writes only for a view that is not closed) and before the leaf is detached.
		this.settleBeforeClose();
		this.closed = true;
		this.leaf.detach();
	}
	/** M4a (D-M4-11): what a document action finds on the input surface (composing, committing, held text); no side effect. */
	documentActionStatus(): DocumentActionStatus {
		const surface = this.session?.input?.surface;
		return surface ? surface.documentAction() : "ready";
	}
	/**
	 * M4a (D-M4-11): a stoppable entry (Tategaki's own opening, replacing or closing of its views: `mode-manager.ts`) asks whether this view may be left. While the surface is composing, is
	 * committing or holds text (a write that was refused), the answer is no: the entry does nothing, and one notice says to finish the composition, or to delete or copy the text, and to
	 * do it again (Nyoze `classifyInputSurfaceDocumentAction`: `wait-for-composition`, `busy-flushing`, `recovery-required`). `repeat: false` (an entry that events run again and again)
	 * tells once for a state, until the surface is ready again.
	 */
	requestLeave(options: { repeat?: boolean } = {}): boolean {
		// 1.5.0 A3c (§4.4): the paragraph plain editing's field is closed first, writing what it holds; where it cannot be, the entry is stopped (the field stays)
		if (this.session?.plainEdit && !this.session.plainEdit.settle()) { if (options.repeat !== false) showPmModePlainEditNotice("leave-blocked"); this.refreshCommandStates(); return false; }
		const status = this.documentActionStatus();
		if (status === "ready") { this.lastBlockedNotice = null; return true; }
		if (options.repeat !== false || this.lastBlockedNotice !== status) showPmModeLeaveBlockedNotice(status, status === "wait-for-composition" ? this.compositionRecovery.offerFromNotice() : null);
		this.lastBlockedNotice = status;
		return false;
	}
	/**
	 * M4a (D-M4-12): this view is going away and nothing can stop it: the tab's close button, closing the window, quitting, the plugin unloading or its setting turned off, the paired
	 * leaf lost. In this order: (1) a composition is ended while the surface is still shown (the focus is taken off it, as for the tab keys, R-D2), so its text is written to the note
	 * if the paired Markdown can still be written; (2) what is left on the surface after that (text held because a write was refused, a composition that did not end) is told in a
	 * notice with its first characters (D10; never written to the clipboard). No character is dropped without a notice. It runs before `closed` is set and before the session is
	 * destroyed, once (`settled`). `final: false` is for Obsidian's `quit` event: the app is about to quit, but nothing here knows that it will, so the view is not marked settled and
	 * tells again (the same text) if it is closed later.
	 */
	settleBeforeClose(final = true): void {
		if (this.settled || this.handingOver) return;
		if (final) this.settled = true;
		// 1.5.0 A3c (§4.4): the paragraph plain editing's field is written; what could not be written is told with its first characters (D10)
		const unwritten = this.session?.plainEdit?.settleForClose() ?? null;
		if (unwritten) showPmModePlainEditDiscardedNotice(unwritten);
		const surface = this.session?.input?.surface;
		if (!surface) {
			const lost = this.carried; this.carried = null;
			if (lost) showPmModeLostTextNotice(lost);
			return;
		}
		const left = surface.settleBeforeLeave();
		if (left) showPmModeLostTextNotice(left);
	}
	async onOpen(): Promise<void> {
		const leaf = this.leaf as WorkspaceLeaf & { __tategakiInitialFile?: unknown; __tategakiReopenPair?: unknown; __tategakiReopenRetained?: unknown };
		const file = leaf.__tategakiInitialFile;
		const pair = leaf.__tategakiReopenPair;
		const retained = leaf.__tategakiReopenRetained;
		delete leaf.__tategakiInitialFile;
		delete leaf.__tategakiReopenPair;
		delete leaf.__tategakiReopenRetained;
		// M4a: text that the view this one replaces held goes with this view from here on: any way out before its surface has it tells it.
		const handedOver = (retained as { text?: unknown } | null | undefined)?.text;
		if (typeof handedOver === "string" && handedOver) this.carried = handedOver;
		if (!(file instanceof TFile)) {
			// 1.5.0 A3d F3 (D-A3d-21): no note was handed to this view: it is a tab that Obsidian made again (a restart). It calls `setState` after `onOpen`, with what `getState` saved: the note is
			// in that. The view waits for it (it is not closed here), and closes only where there is no note to open (`restoreFromState`).
			this.waitingForState = true;
			if (this.restored !== undefined) this.restoreFromState();
			// (A3d round 1, D-A3d-40: a tab restored with the layout whose `setState` never comes closes itself, saying nothing, when the layout is ready: Obsidian's own restore has called every tab's `setState` by then. Where the layout
			// is ready already (a tab opened later) `setState` follows `onOpen` at once and there is no later moment to ask this at that this code may use: its runtime has no timer.)
			else if (!this.app.workspace.layoutReady) this.app.workspace.onLayoutReady(() => { if (!this.closed && this.waitingForState) { this.waitingForState = false; this.closeSelf(); } });
			return;
		}
		await this.openNote(file, pair, retained);
	}
	/** 1.5.0 A3d F3: the note this view was restored with (`setState`): the path, null where the state had none, undefined until `setState` came. */
	private restored: string | null | undefined = undefined;
	/** `onOpen` ran with no note handed to the view: `setState` decides. */
	private waitingForState = false;
	/**
	 * What Obsidian saves of this tab in the layout: the note's path (1.5.0 A3d F3). While the note of a restored tab is being found, the path it was given.
	 * Writing the state back (`setState`) opens nothing in a view that has its note.
	 */
	getState(): Record<string, unknown> { return { filePath: this.currentFile?.path ?? this.restored ?? undefined }; }
	/**
	 * 1.5.0 A3d F3 (D-A3d-21): Obsidian restores a tab with `onOpen` and then `setState` (the order is not relied on: `setState` first is told to `onOpen`). Only the first state of a view that has no note counts; a view
	 * that was handed its note (every opening of the plugin's own) ignores it.
	 */
	setState(state: unknown, _result?: unknown): Promise<void> {
		// (it returns at once: Obsidian's own restore waits for every tab's `setState` before the layout is ready)
		if (this.restored === undefined && !this.currentFile) {
			const path = (state as { filePath?: unknown } | null | undefined)?.filePath;
			this.restored = typeof path === "string" && path !== "" ? path : null;
			if (this.waitingForState) this.restoreFromState();
		}
		return new Promise<void>(resolve => resolve());
	}
	/**
	 * The restored tab opens its note when the layout is ready (its paired Markdown tab, which Obsidian restores too, is there to be found then: `pm-workspace.ts`). It closes, without a notice, where the state has no
	 * path or the vault has no such note; where the new writing mode cannot open here, as it does for any opening (`openNote`). It is not made active: a tab that came back with the layout stays where it was. `setState` does
	 * not wait for the layout (Obsidian's own restore waits for every tab's `setState` before it is ready: waiting here would be a deadlock): it hands the opening to the layout's ready callback and returns.
	 */
	private restoreFromState(): void {
		this.waitingForState = false;
		const file = this.restored ? this.app.vault.getAbstractFileByPath(this.restored) : null;
		if (!(file instanceof TFile)) { this.closeSelf(); return; }
		this.app.workspace.onLayoutReady(() => { if (!this.closed) void this.openNote(file, undefined, undefined); });
	}
	/** The rest of `onOpen`: the note is known (handed to the view, or restored). */
	private async openNote(file: TFile, pair: unknown, retained: unknown): Promise<void> {
		if (!canOpenPmMode(this.capabilities)) {
			// 1.5.0 A4 (D-A4-7): where the writing mode cannot run (a tab that came back with the layout), the same note opens in the legacy writing mode. The replacement is the mode manager's (a leaf cannot be replaced from inside its own `onOpen`).
			new Notice(t("pm.notice.unavailable") + (this.capabilities.unavailableReason ?? ""), 3000);
			this.plugin.modeManager.replaceLeafWith(this, file, this.leaf, "sot");
			return;
		}
		this.currentFile = file;
		// A0 (D-A0-6): from here the tab follows the note's title (the frontmatter changing, a rename).
		this.tabTitle = createPmModeTabTitle(this);
		// A1h (D-A1h-2): Obsidian's `View.open` runs `load()` (it writes the view header's title from `getDisplayText()`) before `onOpen()`, where the note is decided, so the header holds the fallback title and
		// nothing writes it again. Written once now that the note is known (the tab's header is made again with it, and the header's title is written).
		this.tabTitle.refresh(true);
		// R3-1: a view that is made again for the window it moved into takes the Markdown leaf of the one it replaces, if that is still the file's, so that the
		// same CodeMirror (and its selection) is the owner.
		const pairedLeaf = pair as WorkspaceLeaf | null | undefined;
		if (pairedLeaf && pairedLeaf.view instanceof MarkdownView && pairedLeaf.view.file?.path === file.path && this.app.workspace.getLeavesOfType("markdown").includes(pairedLeaf)) {
			this.pairedMarkdownLeaf = pairedLeaf; this.pairedMarkdownView = pairedLeaf.view;
		}
		// (position, overflow and padding are the class's rule in styles.css)
		this.contentEl.classList.add("tategaki-pm-content");
		this.buildFrame();
		try {
			const markdown = await this.workspaceController.ensureMarkdownViewForFile(file);
			if (this.closed) return;
			const cm = (markdown?.editor as (MarkdownView["editor"] & { cm?: CmView }) | undefined)?.cm;
			if (!markdown || !cm?.state?.doc || !this.workspaceController.verifyPairedMarkdownViewFile(markdown, file)) {
				if (!this.pairedMismatchNotified) new Notice(t("pm.notice.cmMissing"), 3000);
				this.closeSelf(); return;
			}
			this.session = this.createSession(cm);
			// A3d (D-A3d-1 to D-A3d-5, D-A3d-9): a Mod+click on a link opens it; a click on a collapsible callout's title folds it
			this.partClicks = createPartClicks({
				container: this.frameBody ?? this.contentEl, app: this.app, sourcePath: () => this.currentFile?.path ?? "",
				blockedReason: () => pmModeCommandDisabledReason(this.commandHost(), "linkOpen", true),
				ignore: event => this.session?.plainEdit?.owns(event) ?? false, layoutChanged: () => this.session?.partsLayoutChanged(), record: (kind, detail) => this.session?.recordPart(kind, detail),
			});
			this.refreshCommandStates();
			// A3e (D-A3e-2): the view that this one replaced in the leaf (a switch of the note, a move to another window) had the outline open.
			if (takeRememberedOutlineOpen(this.leaf)) this.outlinePanel().open();
			// R4-1: the text the replaced view's input surface held (not written to the document) stays on this one's, with the reason it was not written.
			const held = retained as { text?: unknown; failure?: unknown } | null | undefined;
			if (held && typeof held.text === "string") {
				// M4a: if this surface does not take it over, it is told as lost (never dropped without a word).
				if (this.session.input?.surface.adoptRetained({ text: held.text, failure: (held.failure ?? null) as never })) this.carried = null;
				else if (held.text) { this.carried = null; showPmModeLostTextNotice(held.text); }
			}
			// Record every rename, including a rename away and back between two input events.
			const vault = this.app.vault;
			if (vault) this.registerEvent(vault.on("rename", (file, oldPath) => {
				const path = this.currentFile?.path;
				if (file === this.currentFile || path?.startsWith(file.path + "/") || path?.startsWith(oldPath + "/")) this.session?.sourceOwner.reconnect();
			}));
			this.workspaceController.registerWorkspacePairGuards();
			this.registerEvent(this.app.workspace.on("layout-change", () => { this.checkWindow(); this.checkFollow(); this.refreshCommandStates(); }));
			// The first entry of the focus (M2 design §6.1): the leaf became active. Synchronous, in the event (no timer).
			this.registerEvent(this.app.workspace.on("active-leaf-change", leaf => { if (leaf === this.leaf) this.session?.focusInput("active-leaf"); }));
			// A theme or appearance change can change every block's size (offscreen-skip.ts), and the form of the callout colours (D-A5-28).
			this.registerEvent(this.app.workspace.on("css-change", () => { this.session?.refreshCalloutColorForm(); this.session?.remeasureLayout(); }));
			// M4a (D-M4-12): Obsidian quits. Nothing here can stop it, so a composition is ended while the surface is shown and what is left is told (the view is not closed by this: `final` is false).
			this.registerEvent(this.app.workspace.on("quit", () => this.settleBeforeClose(false)));
			const win = this.containerEl.ownerDocument.defaultView;
			this.boundDocument = this.containerEl.ownerDocument;
			this.bindEscapeGuard();
			this.register(() => { this.escapeDisposer?.(); this.escapeDisposer = null; });
			const scope = this.scope;
			if (scope) {
				// A specific scope record stops lookup even if it returns undefined. Delegate explicitly when
				// the surface is not focused, so paired editors and modals keep their application hotkeys.
				const route = (event: KeyboardEvent, context: unknown): unknown => {
					if (!this.closed && this.app.workspace.getActiveViewOfType(PmModeView) === this
						&& (this.inputHasFocus() || isToolbarDisplayActivation(event, this.toolbarEl))) return true;
					return (this.app.scope as Scope & { handleKey(event: KeyboardEvent, context: unknown): unknown }).handleKey(event, context);
				};
				// R4-2, R-D1: Escape is answered `false` (handled) while the surface holds the focus (a composition too: M3d). In a popout window Obsidian does not hand the key to the window's own
				// listeners only: its listener on the popout window (capture, made when the window was) sends a copy of the key to the main window first (app.js 1.15.0, the relay `PV`/`dI`),
				// and the main window's workspace listener for Escape (a `window` keydown listener that skips an event whose default was prevented) then moves the focus to the main
				// window's last note. Our own Escape guard on the popout window comes after the relay and stops only the original. `false` makes `Keymap` prevent the default on the copy
				// (the copy's `preventDefault` also calls the original's), which is how the current writing mode keeps the focus in its window, and it does not pass Escape to Obsidian while
				// composing either. Cancelling the composition is the IME's: the view's own Escape guard and the surface leave a composition's end as it is (`input.escape` does nothing while composing).
				// 1.5.0 A5 (D-A5-38, F-6): with the focus on the page's body (the view's header was clicked, a dialog went) Obsidian's workspace listener, which ran for any Escape that nothing handled, made the last note's tab the
				// active one. The view is the active one and nothing else is to take the key (a menu or a dialog has its own scope, which comes first), so the Escape is the view's: it gives the focus back to the surface
				// (which never scrolls: `focus` is called with `preventScroll`) and says it is handled. The focus on any other element (a button of the toolbar, another view's field) goes on to the app as before.
				const escape = (event: KeyboardEvent, context: unknown): unknown => {
					const surface = this.session?.input?.surface, doc = this.containerEl.ownerDocument;
					const active = !this.closed && !!surface && this.app.workspace.getActiveViewOfType(PmModeView) === this;
					// (A3e: the outline's list is the view's own: an Escape with the focus in it is the list's, and in a popout window it must not reach the main window either)
					if (active && (this.inputHasFocus() || this.outline?.contains(doc.activeElement))) return false;
					if (active && (!doc.activeElement || doc.activeElement === doc.body || doc.activeElement === doc.documentElement)) { this.session?.focusInput("command"); return false; }
					return (this.app.scope as Scope & { handleKey(event: KeyboardEvent, context: unknown): unknown }).handleKey(event, context);
				};
				const handler = scope.register(null, "Escape", escape);
				this.register(() => scope.unregister(handler));
				// D9: while the surface is focused, true stops app lookup and lets the surface handle the key once.
				for (const { modifiers, key } of ownerScopeKeys(/Mac/.test(win?.navigator.platform ?? ""))) {
					const owned = scope.register([...modifiers], key, route);
					this.register(() => scope.unregister(owned));
				}
				this.registerNavigationScope();
				this.register(() => this.clearNavigationScope());
				// R4-3: the tab shortcuts share this record with the toolbar’s Space key. Other keys reach the app.
				const mac = /Mac/.test(win?.navigator.platform ?? "");
				const tabKeys = scope.register(null, null, (event: KeyboardEvent, context: unknown) => {
					if (isToolbarDisplayActivation(event, this.toolbarEl)) return true;
					return this.onTabSwitchKey(event, context as KeyContext, mac);
				});
				this.register(() => scope.unregister(tabKeys));
			}
			// The view opened while its leaf is the active one: the other entry of the focus.
			if (this.app.workspace.getActiveViewOfType(PmModeView) === this) this.session?.focusInput("open");
		} catch (error) {
			if (this.closed) return;
			new Notice(t(error instanceof MarkdownEditingModeError ? "notice.sotEditingModeFailed" : "pm.notice.cmMissing"), 3000);
			this.closeSelf();
		}
	}
	/** Obsidian parts (D23) render through the app and live as children of this view. */
	private partsEnv(): PmModeObsidianEnv {
		return { app: this.app, component: this, getSourcePath: () => this.currentFile?.path ?? "" };
	}
	/**
	 * M4a (D-M4-12): the paired Markdown leaf is still in the workspace. The editor of a leaf that was closed (or whose note was deleted) is not a place to write: Obsidian does not save what is
	 * written into it, so a composition that ended there would be lost without a word. A write to it is refused as stale and the text stays on the surface, to be told.
	 */
	private pairedLeafListed(): boolean {
		const leaf = this.pairedMarkdownLeaf;
		return !!leaf && this.app.workspace.getLeavesOfType("markdown").includes(leaf);
	}
	private createSession(cm: CmView): PmModeSession {
		const session = new PmModeSession(this.frameBody ?? this.contentEl, cm, this.plugin.settings, this.plugin.getEffectiveCommonSettings(), this.partsEnv(), { commandMenu: menu => { this.readInlineFormats(); this.readBlockCommands(); this.readNotationCommands(); this.commandMenu?.fill(menu); }, onCommandStateChange: () => this.refreshCommandStates(), isActive: () => !this.closed && this.app.workspace.getActiveViewOfType(PmModeView) === this, sourceOwner: {
			lifetime: this.writeLifetime, getPath: () => this.currentFile?.path ?? null, getPair: () => this.pairedMarkdownLeaf,
			isCurrent: () => !this.closed && this.pairedMarkdownLeaf?.view === this.pairedMarkdownView && this.pairedMarkdownView?.file === this.currentFile
				&& (this.pairedMarkdownView?.editor as (MarkdownView["editor"] & { cm?: CmView }) | undefined)?.cm === cm && this.pairedLeafListed(),
			canWrite: () => this.pairedMarkdownView?.getMode() === "source",
			rangeDisplay: this.capabilities.rangeDisplay, notice: showPmModeEditNotice,
		}, onDisplayRebuilt: () => this.outline?.update(), revealObscured: () => (this.outline?.isOpen ? this.outline.element?.getBoundingClientRect() ?? null : null), offerDiscard: () => this.compositionRecovery.offerFromNotice() });
		// 1.5.0 A5 (D-A5-17): a session made while the outline list is open (the note was switched in the leaf, the note's editor was replaced) has its room at the start of a vertical document at once
		session.syncHeadRoom();
		return session;
	}
	/**
	 * R2-10 (H11): the window's capture guard that stops every Escape inside the view before the surface sees it, and closes a range first. It is on the
	 * window the view's element is in when the view is made (a view whose element went into another window is made again: `checkWindow`, R3-1).
	 */
	private bindEscapeGuard(): void {
		this.escapeDisposer?.(); this.escapeDisposer = null;
		const win = this.containerEl.ownerDocument.defaultView;
		if (!win) return;
		const guard = (event: KeyboardEvent): void => {
			if (event.key === "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && event.composedPath().includes(this.containerEl)) {
				// R2-10 (H11): this guard stops the key before the surface sees it, so the range closing is asked here, once, first.
				// R3-4: the stop depends on the conditions above only: it runs even if the closing throws.
				try { this.session?.input?.escape(event); } finally { event.stopPropagation(); }
			}
		};
		win.addEventListener("keydown", guard, { capture: true });
		this.escapeDisposer = () => win.removeEventListener("keydown", guard, { capture: true });
	}
	/**
	 * R3-1: `moveLeafToPopout` (Obsidian 1.15.0 `app.js`) takes the leaf out of its tab group and puts it into a new window's split; the leaf and its
	 * element are the same, the view is not made again. The session is then the one made for the old window: Chromium's `ShadowRoot.getSelection()` stays
	 * the old window's, and `Selection.getComposedRanges` does not exist in Obsidian's Chromium (the author's console), so a click puts neither a caret nor a
	 * range there. The way back to "opened in that window from the start" (which works) is to make the view again: the leaf's view is closed and opened anew.
	 * The text is in CodeMirror (the paired Markdown leaf is kept, so its selection stays). Text held on the input surface (a write that was refused, R4-1) is taken over by the
	 * new view's surface as it is, not written; only a composition (or a commit) that is going on keeps the view as it is, until a later notice finds none. The notice
	 * that moved it comes from `layout-change` (the split's `insertChild` asks for it) and `onResize` (the new window's own resize). Neither starts a rebuild while one is going on.
	 */
	private checkWindow(): void {
		if (this.closed || this.reopening || !this.session) return;
		const doc = this.containerEl.ownerDocument;
		if (doc === this.boundDocument || !doc.defaultView) return;
		// A composition (or a commit) that is going on is not moved (a new surface would lose it): the next notice, with none, makes the view again.
		const surface = this.session.input?.surface;
		if (surface && (surface.isComposing() || surface.isCommitting()) || this.session.plainEdit?.isComposing()) return;
		// A3c (§4.4): the paragraph plain editing's field is written first; where it cannot be, the view stays as it is until the next notice
		if (this.session.plainEdit && !this.session.plainEdit.settle()) return;
		void this.reopenInThisWindow();
	}
	/** Close this view and open a new one in its leaf (the public `setViewState` twice; Obsidian's own `rebuildView` does the same with `open(null)`). */
	private async reopenInThisWindow(): Promise<void> {
		const file = this.currentFile;
		if (!file) return;
		this.reopening = true;
		const leaf = this.leaf as WorkspaceLeaf & { __tategakiInitialFile?: unknown; __tategakiReopenPair?: unknown; __tategakiReopenRetained?: unknown };
		const active = this.app.workspace.getActiveViewOfType(PmModeView) === this;
		try {
			leaf.__tategakiInitialFile = file;
			leaf.__tategakiReopenPair = this.pairedMarkdownLeaf;
			// R4-1: text held on the input surface (not written, because the write was refused) goes to the new view's surface as it is.
			leaf.__tategakiReopenRetained = this.session?.input?.surface.retainedState() ?? null;
			rememberOutlineOpen(this.leaf, this.outline?.isOpen === true);
			const held = leaf.__tategakiReopenRetained as { text: string } | null;
			// M4a: closing this view does not tell that text lost: the new view has it (if it cannot take it, it tells it).
			this.handingOver = !!held;
			try {
				await leaf.setViewState({ type: "empty" });
				await leaf.setViewState({ type: TATEGAKI_PM_VIEW_TYPE, state: {}, active });
			} catch (error) {
				// No new view took the text: it is told here.
				if (held && !(this.leaf.view instanceof PmModeView)) showPmModeLostTextNotice(held.text);
				throw error;
			}
		} catch (error) {
			console.error("Tategaki: the new writing mode could not be opened again in its new window", error);
			new Notice(t("pm.notice.cmMissing"), 3000);
		} finally {
			this.handingOver = false;
			delete leaf.__tategakiInitialFile;
			delete leaf.__tategakiReopenPair;
			delete leaf.__tategakiReopenRetained;
			this.reopening = false;
		}
	}
	/** R3-1: the leaf's own resize hook (called for the leaves of a window when that window resizes): it can be the first sign that the element went into another window. */
	onResize(): void { this.checkWindow(); }
	/**
	 * R4-3: a key that Obsidian runs a tab command for. While the surface holds the focus and composes, the focus is taken off it first, so that the browser ends the composition
	 * (and the OS input method with it) while the surface is still shown and the text is committed to this note; then the same command runs, and `false` says the key is handled
	 * (as the app's own hotkey would). Without a composition, or without the focus on the surface, the command only runs (as before). Where the command cannot be run from here
	 * (no `executeCommandById`), the key goes on to the app (`undefined`) after the focus was taken off. A command that did not switch (one tab) gives the focus back.
	 */
	private onTabSwitchKey(event: KeyboardEvent, context: KeyContext, mac: boolean): unknown {
		if (this.closed || event.repeat) return undefined;
		const app = this.app as unknown as { hotkeyManager?: HotkeySource; commands?: { executeCommandById?(id: string): boolean } };
		const id = matchTabSwitchCommand(readTabSwitchHotkeys(app.hotkeyManager, mac), context, mac);
		if (!id || this.app.workspace.getActiveViewOfType(PmModeView) !== this) return undefined;
		const surface = this.session?.input?.surface;
		if (surface && surface.hasFocus() && surface.isComposing()) surface.element.blur();
		const run = app.commands?.executeCommandById;
		if (typeof run !== "function") return undefined;
		let executed = false;
		try { executed = run.call(app.commands, id) === true; } catch (error) { console.error("Tategaki: the tab command could not be run", error); }
		// (the command moves the active leaf at once when it switches; if this view is still the active one the focus it lost goes back to its surface)
		if (surface && this.app.workspace.getActiveViewOfType(PmModeView) === this && !surface.hasFocus()) surface.focus();
		return executed ? false : undefined;
	}
	private checkFollow(): void {
		if (this.closed || !this.session) return;
		try {
			const currentCm = (this.pairedMarkdownView?.editor as (MarkdownView["editor"] & { cm?: CmView }) | undefined)?.cm;
			if (!currentCm) throw new Error("Markdown editor missing");
			if (currentCm !== this.session.cm) {
				// M4a (D-M4-13, J13, J21): a composition (or a commit) that is going on is not cut off (a new surface would lose it): the next notice, with none, replaces the session.
				const surface = this.session.input?.surface;
				// (R5: the field of the paragraph plain editing holds a composition too: it is not cut off either)
				if (surface?.isComposing() || surface?.isCommitting() || this.session.plainEdit?.isComposing()) return;
				// Text held on the surface goes to the new session's surface as it is (the same way a move into a new window hands it over, R4-1).
				const held = surface?.retainedState() ?? null;
				// A3c: the field of the plain editing belongs to the editor that went: what it held cannot be written there (told with its first characters)
				const fieldText = this.session.plainEdit?.unsavedText() ?? null;
				if (fieldText) showPmModePlainEditDiscardedNotice(fieldText);
				this.session.destroy(); this.session = null;
				this.carried = held?.text ?? null;
				this.session = this.createSession(currentCm);
				this.refreshCommandStates();
				if (held && this.session.input?.surface.adoptRetained(held)) this.carried = null;
				else if (held) { this.carried = null; showPmModeLostTextNotice(held.text); }
				// A new session is a new surface (J13): it takes the focus when the leaf is active.
				if (this.app.workspace.getActiveViewOfType(PmModeView) === this) this.session.focusInput("open");
			} else if (!this.session.checkFollow()) throw new Error("Markdown subscription missing");
		} catch {
			new Notice(t("pm.notice.cmMissing"), 3000);
			this.closeSelf();
		}
	}
	/**
	 * 1.5.0 A5 (D-A5-5): the frame (where the toolbar was, and shows no body while it is hidden: it only fades) has the page's colour, as the legacy writing mode's frame has: the page background with a page frame, the
	 * background colour without (`--tategaki-pm-page-background` is that choice). A variable, written again when the settings change; the rule is in styles.css.
	 */
	private applyFrameBackground(settings: TategakiV2Settings): void {
		const style = computePmModeStyle(settings, this.plugin.getEffectiveCommonSettings());
		this.contentEl.setCssProps({ "--tategaki-pm-frame-background": style.variables["--tategaki-pm-page-background"] });
	}
	async updateSettings(settings: TategakiV2Settings): Promise<void> {
		this.applyFrameBackground(settings);
		this.session?.updateSettings(settings, this.plugin.getEffectiveCommonSettings());
		this.registerNavigationScope();
		this.autoHide?.setEnabled(settings.autoHideToolbar === true);
		this.singleRow?.setEnabled(settings.toolbarSingleRow === true);
		this.commandStateKey = "";
		// (the formats' states depend on the display's settings too: the plain-text display, the Ruby display)
		this.readInlineFormats();
		this.readBlockCommands();
		this.readNotationCommands();
		this.toolbar?.update();
		this.headerActions?.refresh();
		await Promise.resolve();
	}
	/**
	 * C-d (D-T-1): the frame of the view is a column: the toolbar (its height is its own) and the body, which holds the display and is what the session sizes the display from (so a toolbar
	 * that is there when the view opens is part of the first measure, and the chunks are measured against the body's height). Layout and look are classes (`styles.css`).
	 */
	private buildFrame(): void {
		const doc = this.contentEl.ownerDocument;
		this.contentEl.classList.add("tategaki-pm-frame");
		this.applyFrameBackground(this.plugin.settings);
		const bar = doc.createElement("div"), body = doc.createElement("div");
		body.className = "tategaki-pm-body";
		this.contentEl.append(bar, body);
		this.frameBody = body;
		// A1a (D-A1-1): the shared toolbar and the shared context menu items, made with this view's adapter (only the commands the new mode has)
		const host = this.commandHost();
		// (A1f, F2: no submenu in a popout window: the Escape that closes only a submenu brings the main window in front there; `createPmModeContextMenu`)
		this.commandMenu = new CommandContextMenu(createPmModeCommandAdapter(host), { ownsClipboardItems: true, submenus: () => this.contentEl.ownerDocument.defaultView === window });
		// A1h (D-A1h-3, D-A1h-4, D-A1h-6): the five view operations are in Obsidian's view header (`addAction`); the toolbar has the rest. While the header is not shown (Obsidian's "Show tab title bar" is off, or a theme
		// hides it) the toolbar has the five too, where it always had them (`placeViewActions`).
		this.toolbarEl = bar;
		this.headerActions = createViewHeaderActions(this, createPmModeHeaderActionDefinitions(host), {
			keepFocus: true,
			formatDisabledTitle: (title, reason) => t("toolbar.disabledReason", { title, reason }),
			onVisibilityChange: visible => this.placeViewActions(visible),
		});
		this.toolbar = createPmModeToolbar(bar, createPmModeCommandAdapter(host, { viewActions: !this.headerActions.isVisible() }), () => host.writingMode());
		this.autoHide = new ToolbarAutoHide({ frame: this.contentEl, toolbar: bar, body });
		this.autoHide.setEnabled(this.plugin.settings.autoHideToolbar === true);
		// A5 (D-A5-7): the toolbar on one row, with the setting
		this.singleRow = new ToolbarSingleRow({ frame: this.contentEl, toolbar: bar });
		this.singleRow.setEnabled(this.plugin.settings.toolbarSingleRow === true);
	}
	/** A1h (D-A1h-6): the header was shown or hidden: the toolbar is made again with the five view operations (the header is hidden) or without them (the header shows them). */
	private placeViewActions(headerVisible: boolean): void {
		const bar = this.toolbarEl;
		if (this.closed || !bar || !this.toolbar) return;
		this.toolbar.destroy();
		const host = this.commandHost();
		this.toolbar = createPmModeToolbar(bar, createPmModeCommandAdapter(host, { viewActions: !headerVisible }), () => host.writingMode());
		this.commandStateKey = "";
		this.refreshCommandStates();
	}
	/** What the command adapter asks of the view (`command-adapter.ts`). */
	private commandHost(): PmModeCommandHost {
		return {
			app: this.app,
			documentActionStatus: () => this.documentActionStatus(),
			canWriteNote: () => this.canWriteNote(),
			hasNote: () => this.session !== null,
			writingMode: () => this.plugin.settings.common.writingMode,
			toggleWritingMode: () => { void this.toggleWritingMode(); },
			canUndo: () => this.session?.sourceOwner.canUndo() ?? false,
			canRedo: () => this.session?.sourceOwner.canRedo() ?? false,
			runHistory: direction => { this.session?.sourceOwner.runHistoryCommand(direction); },
			openFileSwitcher: () => this.openFileSwitcher(),
			toggleReadingMode: () => { void this.toggleReadingMode(); },
			openSettings: () => this.openSettingsPanel(),
			openOutline: () => this.openOutline(),
			toolbarDisplay: {
				settings: () => this.plugin.settings,
				update: patch => this.plugin.updateSettings(patch),
				onClose: () => {
					if (this.closed || this.app.workspace.getActiveViewOfType(PmModeView) !== this) return;
					const doc = this.contentEl.ownerDocument;
					const focus = doc.activeElement;
					if (!focus || focus === doc.body || this.toolbarEl?.contains(focus)) this.restoreInputFocus();
				},
			},
			wysiwyg: () => this.plugin.settings.wysiwyg,
			updateWysiwyg: patch => this.plugin.updateSettings({ wysiwyg: { ...this.plugin.settings.wysiwyg, ...patch } }),
			selectAll: () => { this.session?.input?.navigation.selectAll(); },
			hasSelection: () => !(this.session?.sourceOwner.selectionEmpty() ?? true),
			inlineFormatReading: format => this.inlineReadings.get(format) ?? { unavailable: "no-selection", active: false },
			runInlineFormat: format => this.runInlineFormat(format),
			blockCommandReading: (id: BlockCommandId): BlockReading => this.blockReadings.commands[id],
			headingLevel: () => this.blockReadings.headingLevel,
			runBlockCommand: command => this.runBlockCommand(command),
			notationReading: (id: NotationId): NotationReading => this.notationReadings[id],
			openRubyDialog: () => this.openRubyDialog(),
			openLinkDialog: () => this.openLinkDialog(),
			runTcy: () => this.runOwnerCommand("tcy", owner => owner.runTcyCommand()),
			runClearFormatting: () => this.runOwnerCommand("clearFormatting", owner => owner.runClearFormatting()),
			plainEditActive: () => this.session?.plainEdit?.isActive() ?? false,
			togglePlainEdit: () => this.togglePlainEdit(),
		};
	}
	/** The note's own editor is in a mode that can be written (the source mode of the paired Markdown view). */
	private canWriteNote(): boolean { return this.pairedMarkdownView?.getMode() === "source"; }
	/**
	 * 1.5.0 A3c (D-A3c-1): the paragraph plain editing: the toolbar's button and the plugin's command (`pm-plain-edit-toggle`, no default key). Opens the field on the block the caret is in, or closes it writing what it holds; where
	 * it cannot be opened the reason is told. The toolbar's states are read again.
	 */
	togglePlainEdit(): boolean {
		if (this.closed || this.reopening || !this.session?.plainEdit) return false;
		const result = this.session.plainEdit.toggle();
		this.commandStateKey = "";
		this.refreshCommandStates();
		return result;
	}
	/** Whether the focus is on this view's input: the input surface or the paragraph plain editing's field (the view scope's handlers ask: the keys of the field are its own). */
	private inputHasFocus(): boolean { return !!this.session?.input?.surface.hasFocus() || !!this.session?.plainEdit?.hasFocus(); }
	/**
	 * A1a (D-A1-8): the toolbar's buttons are read again when what they depend on has changed, not at every key: one small key of what is asked (the history depths, what the surface holds, the note's
	 * mode), never the text. Called after each CodeMirror update and each change of the input surface's state.
	 */
	private refreshCommandStates(): void {
		if (this.closed || !this.toolbar) return;
		this.outline?.update();
		const owner = this.session?.sourceOwner;
		// ("committing" is one synchronous write: it is not a state the buttons show, `pmModeCommandDisabledReason`)
		const status = this.documentActionStatus();
		const key = [owner?.canUndo() ?? false, owner?.canRedo() ?? false, status === "busy-flushing" ? "ready" : status, this.canWriteNote(), this.session !== null, this.session?.plainEdit?.isActive() ?? false].join("|");
		// (A1b: the inline formats' states are part of the key: the caret moving into bold text changes a button; typing with no selection reads two neighbours, not the text)
		const full = key + "|" + this.readInlineFormats() + "|" + this.readBlockCommands() + "|" + this.readNotationCommands();
		if (full === this.commandStateKey) return;
		this.commandStateKey = full;
		this.toolbar.update();
		this.headerActions?.refresh();
	}
	/** A1b: reads each inline format's state for the selection now (kept for the toolbar, the menu and the commands' reasons); returns a key of them. */
	private readInlineFormats(): string {
		const owner = this.session?.sourceOwner;
		this.inlineReadings.clear();
		for (const format of INLINE_FORMATS) this.inlineReadings.set(format, owner?.readInlineFormat(format) ?? { unavailable: "no-selection", active: false });
		return INLINE_FORMATS.map(format => { const reading = this.inlineReadings.get(format); return `${reading?.unavailable ?? ""}${reading?.active ? "+" : "-"}`; }).join(",");
	}
	/** A1d (D-A1d-3, D-A1d-9): reads what the ruby, link, tate-chu-yoko and clearing commands can do for the selection now (kept for the toolbar, the menu and the commands' reasons); returns a key of it. */
	private readNotationCommands(): string {
		const readings = this.session?.sourceOwner.readNotationCommands() ?? NO_NOTATION_READINGS;
		this.notationReadings = readings;
		return NOTATION_IDS.map(id => `${readings[id].unavailable ?? ""}${readings[id].active ? "+" : "-"}`).join(",");
	}
	/** A1d: what is said when a command of these was not written (nothing is said for what the owner said already, or for a write or a thing to do that is none). */
	private tellNotation(id: NotationId, receipt: CommandReceipt): void {
		if (receipt === "committed" || receipt === "noop") return;
		if (receipt === "invalid-tcy") { new Notice(t("notice.tcy.invalidSelection"), 2500); return; }
		const reason = INLINE_REFUSAL_REASON[receipt];
		if (reason) new Notice(t("pm.notice.block", { command: t(NOTATION_LABEL[id]), reason: t(reason) }), 4000);
	}
	/** A1d: a command that needs no dialog (the tate-chu-yoko, the format clearing): the owner plans and writes it; where the plan refuses, nothing is written and one notice says so in the command's words. */
	private runOwnerCommand(id: NotationId, run: (owner: NonNullable<PmModeView["session"]>["sourceOwner"]) => CommandReceipt): void {
		const owner = this.session?.sourceOwner;
		if (!owner || this.closed) return;
		const receipt = run(owner);
		this.commandStateKey = "";
		this.refreshCommandStates();
		this.tellNotation(id, receipt);
	}
	/**
	 * A1d (D-A1d-2): the ruby's dialog. It opens with what the selection is (the base text; the reading now where the selection is one ruby), taking the snapshot of the note and the selection with it; what it gives is
	 * written from that snapshot: where the view was closed or made again, the note or the selection is not what it was, nothing is written (`stale`, said once). The input surface takes the focus back, whatever the dialog gave.
	 */
	private openRubyDialog(): void {
		const owner = this.session?.sourceOwner;
		if (!owner || this.closed) return;
		const prepared = owner.prepareRuby();
		if (typeof prepared === "string") { this.tellNotation("ruby", prepared); return; }
		this.session?.focusInput("command");
		const wysiwyg = this.plugin.settings.wysiwyg;
		this.openDialog(new RubyInputModal(this.app, prepared.target.text, (result: RubyInputResult) => {
			this.finishDialog("ruby", owner, result.cancelled ? null : () => owner.runRuby(prepared.snapshot, result.ruby ?? "", result.isDot));
		}, {
			initialRuby: prepared.target.reading,
			customEmphasisChars: wysiwyg.customEmphasisChars ?? [],
			onCustomEmphasisCharsChange: chars => { void this.saveCustomEmphasisChars(chars); },
			contentFontFamily: this.plugin.settings.common.fontFamily ?? "",
		}));
	}
	/** A1d (D-A1d-2, D-A1d-8): the link's dialog: the same, with the selected characters as the text (empty at a caret: the dialog asks for it). */
	private openLinkDialog(): void {
		const owner = this.session?.sourceOwner;
		if (!owner || this.closed) return;
		const prepared = owner.prepareLink();
		if (typeof prepared === "string") { this.tellNotation("link", prepared); return; }
		this.session?.focusInput("command");
		this.openDialog(new LinkInputModal(this.app, prepared.target.text, (result: LinkInputResult) => {
			this.finishDialog("link", owner, result.cancelled || !result.url ? null : () => owner.runLink(prepared.snapshot, result.url ?? "", prepared.target.text === "" ? result.text : null));
		}));
	}
	/** A1d: after a dialog: the view must still be the one it was opened for; what the dialog gave is written (or nothing, when it was cancelled) and the states are read again. The focus: `openDialog`. */
	private finishDialog(id: NotationId, owner: object, write: (() => CommandReceipt) | null): void {
		if (this.closed || this.session?.sourceOwner !== owner) {
			if (write) new Notice(t("pm.notice.keyBlocked", { reason: t("pm.notice.input.stale") }), 4000);
		} else if (write) {
			const receipt = write();
			this.commandStateKey = "";
			this.refreshCommandStates();
			this.tellNotation(id, receipt);
		}
	}
	/**
	 * A1d (D-A1d-2): Obsidian's `Modal` saves the element that has the focus when it opens and, when it closes, gives the focus back to it after `onClose` (so a focus given in `onClose` is lost, and the saved
	 * element may be a toolbar button the keyboard reached). The input surface is to have the focus after a dialog, however it was closed: it has it when the dialog opens (the modal then saves this view's shadow
	 * host, which the focus safety net sends to the surface), and the dialog's `close` is run with the focus given to the surface once the modal has done its own. No timer: nothing is scheduled.
	 */
	private openDialog(modal: { open: () => void; close: () => void }): void {
		const close = modal.close;
		let given = false;
		modal.close = () => {
			close.call(modal);
			if (given) return;
			given = true;
			if (!this.closed) this.session?.focusInput("command");
		};
		modal.open();
	}
	/** A1d: the custom emphasis characters of the ruby's dialog are saved as the old writing mode saves them (the first character of each, no repeats, 20 at most). */
	private async saveCustomEmphasisChars(chars: string[]): Promise<void> {
		const normalized: string[] = [];
		for (const entry of chars) {
			const first = Array.from(String(entry).trim())[0] ?? "";
			if (first && !normalized.includes(first) && normalized.length < 20) normalized.push(first);
		}
		const wysiwyg = this.plugin.settings.wysiwyg, current = wysiwyg.customEmphasisChars ?? [];
		if (current.length === normalized.length && current.every((char, index) => char === normalized[index])) return;
		try { await this.plugin.updateSettings({ wysiwyg: { ...wysiwyg, customEmphasisChars: normalized } }); } catch { new Notice(t("notice.customEmphasis.saveFailed"), 2500); }
	}
	/** A1c (D-A1c-2, D-A1c-3): reads what each block command can do for the selection's lines now (kept for the toolbar, the menu and the commands' reasons); returns a key of it. */
	private readBlockCommands(): string {
		const readings = this.session?.sourceOwner.readBlockCommands() ?? NO_BLOCK_READINGS;
		this.blockReadings = readings;
		return BLOCK_COMMAND_IDS.map(id => `${readings.commands[id].unavailable ?? ""}${readings.commands[id].active ? "+" : "-"}`).join(",") + ":" + readings.headingLevel;
	}
	/**
	 * A1c (D-A1c-1): a block command of the toolbar or the menu, as an inline format is run: the owner plans and writes it (one transaction, the display checked); where the plan refuses, nothing is written and one
	 * notice says so in the command's words. An environment's refusal was told by the owner already.
	 */
	private runBlockCommand(command: BlockCommand): void {
		const owner = this.session?.sourceOwner;
		if (!owner || this.closed) return;
		const receipt = owner.runBlockCommand(command);
		this.commandStateKey = "";
		this.refreshCommandStates();
		if (receipt === "committed" || receipt === "noop") return;
		const reason = INLINE_REFUSAL_REASON[receipt];
		if (reason) new Notice(t("pm.notice.block", { command: blockCommandLabel(command), reason: t(reason) }), 4000);
	}
	/**
	 * A1b (D-A1-2, D-A1-3): an inline format command of the toolbar or the menu. The owner plans and writes it (one transaction, the display checked); where the plan refuses (no candidate that displays as
	 * intended, an end inside a Ruby), nothing is written and one notice says so in the command's words. An environment's refusal was told by the owner already.
	 */
	private runInlineFormat(format: InlineFormat): void {
		const owner = this.session?.sourceOwner;
		if (!owner || this.closed) return;
		const removing = this.inlineReadings.get(format)?.active === true;
		const receipt = owner.runInlineFormat(format);
		this.commandStateKey = "";
		this.refreshCommandStates();
		if (receipt === "committed" || receipt === "noop") return;
		const reason = INLINE_REFUSAL_REASON[receipt];
		if (reason) new Notice(t(removing ? "pm.notice.format.remove" : "pm.notice.format.add", { format: t(INLINE_FORMAT_LABEL[format]), reason: t(reason) }), 4000);
	}
	/** A1a (D-A1-7): the file switcher (the notes opened lately first); the note chosen is opened in this leaf's new writing mode, unless the surface holds something (`requestLeave` tells why). */
	private openFileSwitcher(): void {
		const files = orderFileSwitchItems(this.app.vault.getMarkdownFiles(), this.app.workspace.getLastOpenFiles());
		new FileSwitchModal(this.app, files, file => { void this.switchToFile(file); }, input => this.openNewNoteModal(input)).open();
		if (files.length === 0) new Notice(t("notice.switchableFilesNotFound"), 2000);
	}
	/**
	 * A1b (J1): "create a new note" of the switcher: the name is asked, the note is made in the folder of the note that is open and opened in this leaf as a switch is. The entry is stoppable as the switch is: it asks
	 * the surface before anything is made, so that a note is not made and then not opened.
	 */
	private openNewNoteModal(initialValue = ""): void {
		const baseFolder = this.currentFile?.parent?.path ?? "";
		new NewNoteModal(this.app, { defaultFolder: baseFolder, initialValue }, name => { void this.createNewNote(name, baseFolder); }).open();
	}
	private async createNewNote(name: string, baseFolder: string): Promise<void> {
		if (this.closed || this.reopening) return;
		if (!this.requestLeave() || pmModeCommandDisabledReason(this.commandHost(), "fileSwitch", true) !== null) return;
		// The note that is open (round 2, P3-8): one notice, as a switch to it says, not the new note's "opening the existing note" and the switch's "already displayed".
		const path = newNotePath(name, baseFolder);
		if (path !== null && path === this.currentFile?.path) { new Notice(t("notice.fileAlreadyDisplayed"), 1500); return; }
		const file = await ensureNewNote(this.app, name, baseFolder);
		if (file) await this.switchToFile(file);
	}
	/**
	 * A1a (D-A1-7): the view is made again in its leaf for the note chosen (the form of `reopenInThisWindow`: the leaf is emptied, then given this view's type, with the note as its first file). The note's
	 * own editor of the old note is left as it is, as it was before this view opened; the new view finds or opens the editor of its own note. The entry is stoppable: it asks the surface first.
	 */
	private async switchToFile(file: TFile): Promise<void> {
		if (this.closed || this.reopening) return;
		if (this.currentFile?.path === file.path) { new Notice(t("notice.fileAlreadyDisplayed"), 1500); return; }
		// (the stoppable entry is asked first: it says why with one notice when the surface is composing, committing or holds text; the reason check then refuses what it does not know)
		if (!this.requestLeave() || pmModeCommandDisabledReason(this.commandHost(), "fileSwitch", true) !== null) return;
		this.reopening = true;
		const leaf = this.leaf as WorkspaceLeaf & { __tategakiInitialFile?: unknown };
		const active = this.app.workspace.getActiveViewOfType(PmModeView) === this;
		try {
			leaf.__tategakiInitialFile = file;
			rememberOutlineOpen(this.leaf, this.outline?.isOpen === true);
			await leaf.setViewState({ type: "empty" });
			await leaf.setViewState({ type: TATEGAKI_PM_VIEW_TYPE, state: {}, active });
		} catch (error) {
			rememberOutlineOpen(this.leaf, false);
			console.error("Tategaki: the new writing mode could not open the note", error);
			new Notice(t("notice.fileSwitchFailed"), 2500);
		} finally {
			delete leaf.__tategakiInitialFile;
			this.reopening = false;
		}
	}
	/** A1a (D-A1-7): the page viewer (book mode) in this leaf. Where it returns to is the mode manager's (the old writing mode, until the page viewer's own return to the new mode exists). */
	private async toggleReadingMode(): Promise<void> {
		const file = this.currentFile;
		if (!file) { new Notice(t("notice.targetFileNotFound"), 2500); return; }
		const opened = await this.plugin.modeManager.toggleReadingView(file, { targetLeaf: this.leaf, returnViewMode: "pm" });
		new Notice(t(opened ? "notice.bookMode.opened" : "notice.bookMode.closed"), 2000);
	}
	/**
	 * 1.5.0 A3a (D-A3-2): the plugin's item move commands (`sot-list-move-up`, `sot-list-move-down`): whether the item the caret is in can move (`probe`, the command's `checkCallback`), or the move itself. Nothing is said
	 * where it cannot (the command is not offered then).
	 */
	runListMove(op: "move-up" | "move-down", probe = false): boolean {
		// 1.5.0 A3c (§6): not while the paragraph plain editing's field is open
		if (this.session?.plainEdit?.isActive()) return false;
		return !this.closed && this.session !== null && this.session.sourceOwner.runListOutline(op, probe) === "committed";
	}
	/** 1.5.0 A3a (D-A3-5): a heading fold command (`outline-commands.ts`). */
	runFoldCommand(kind: "toggle" | "fold-all" | "unfold-all"): boolean {
		// 1.5.0 A3c (§6): not while the paragraph plain editing's field is open (its words are the toolbar's: "not available during paragraph plain editing")
		if (this.session?.plainEdit?.isActive()) { new Notice(t("pm.command.disabled.plainEdit"), 2500); return false; }
		return !this.closed && (this.session?.foldCommand(kind) ?? false);
	}
	/**
	 * D-T-2: the same switch as the current mode's: `common.writingMode` is changed and saved, and every open view is told (the plugin's `updateSettings`). A composition is not stopped by it.
	 * Round 2 (P3-7, the author's decision): the reading mode's page mode is not turned off by it, as the current writing mode's button leaves it: the plugin's rule turns it off for a change of
	 * `common` unless `preview.pageModeEnabled` is given, so it is given, as it is now.
	 */
	private async toggleWritingMode(): Promise<void> {
		// A3c (§4.4): the paragraph plain editing's field is written before the direction changes
		if (this.session?.plainEdit && !this.session.plainEdit.settle()) { showPmModePlainEditNotice("leave-blocked"); return; }
		const { common, preview } = this.plugin.settings;
		await this.plugin.updateSettings({ common: { ...common, writingMode: common.writingMode === "vertical-rl" ? "horizontal-tb" : "vertical-rl" }, preview: { ...preview, pageModeEnabled: preview.pageModeEnabled } });
	}
	/** D-T-3: the display settings panel of the current mode (`mode: "sot"`); what it changes is shared, so it reaches this view through the plugin's `updateSettings` too. */
	private openSettingsPanel(): void {
		new SettingsPanelModal(this.app, this.plugin, async newSettings => { await this.plugin.updateSettings(newSettings); }, { mode: "pm", isCeImeMode: false, sotTypewriterUnavailable: false }).open();
	}
	/** 1.5.0 A3e (D-A3e-2): the outline of the new writing mode: a list in this view (`outline-panel.ts`), opened and closed by the button; Obsidian's own outline is not used. */
	private openOutline(): void { this.outlinePanel().toggle(); }
	private outlinePanel(): PmModeOutlinePanel {
		return this.outline ??= new PmModeOutlinePanel({ frame: this.contentEl, body: this.frameBody ?? this.contentEl, host: createPmModeOutlineHost({
			session: () => this.session, isClosed: () => this.closed, blockedReason: () => pmModeCommandDisabledReason(this.commandHost(), "outlineJump", true),
			settlePlainEdit: () => !this.session?.plainEdit || this.session.plainEdit.settle(),
			// 1.5.0 A5 (D-A5-17): the room at the start of a vertical document follows the list (opened, closed, resized)
			changed: () => this.session?.syncHeadRoom(), placed: () => this.session?.syncHeadRoom(),
		}) });
	}
	private clearNavigationScope(): void { for (const dispose of this.navigationScopeDisposers.splice(0)) dispose(); }
	private registerNavigationScope(): void {
		this.clearNavigationScope();
		const scope = this.scope, input = this.session?.input;
		if (!scope || !input) return;
		const mac = /Mac/.test(this.containerEl.ownerDocument.defaultView?.navigator.platform ?? "");
		// A3a (D-A3-2): the item move keys too (Cmd/Ctrl+arrow): with the keys the navigation has, the app's hotkeys are not looked up while the surface has the focus
		const listMoveKeys = input.navigation.mode === "vertical-rl" ? ["ArrowRight", "ArrowLeft"] : ["ArrowUp", "ArrowDown"];
		const keys = navigationScopeKeys(mac, input.navigation.mode);
		for (const key of listMoveKeys) if (!keys.some(entry => entry.key === key && entry.modifiers.length === 1 && entry.modifiers[0] === "Mod")) keys.push({ modifiers: ["Mod"], key });
		for (const { modifiers, key } of keys) {
			const record = scope.register(modifiers, key, (event: KeyboardEvent, context: unknown): unknown => {
				if (!this.closed && this.app.workspace.getActiveViewOfType(PmModeView) === this && this.inputHasFocus()) return true;
				return (this.app.scope as Scope & { handleKey(event: KeyboardEvent, context: unknown): unknown }).handleKey(event, context);
			});
			this.navigationScopeDisposers.push(() => scope.unregister(record));
		}
	}
	async onClose(): Promise<void> {
		// M4a (D-M4-12): the same settling as `closeSelf`, for a close that comes from Obsidian (the tab's close button, a close command, a window closing, the plugin unloading).
		this.settleBeforeClose();
		this.closed = true;
		this.compositionRecovery.destroy();
		this.outline?.destroy(); this.outline = null;
		this.partClicks?.destroy(); this.partClicks = null;
		this.autoHide?.destroy(); this.autoHide = null;
		this.singleRow?.destroy(); this.singleRow = null;
		this.headerActions?.destroy(); this.headerActions = null;
		this.toolbar?.destroy(); this.toolbar = null; this.toolbarEl = null; this.commandMenu = null;
		this.session?.destroy(); this.session = null;
		this.workspaceController.clearPairedMarkdownBadge();
		await Promise.resolve();
	}
}
