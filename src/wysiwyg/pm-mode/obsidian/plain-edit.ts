// New for 1.5.0 A3c (D-A3c-1 to D-A3c-5; the form of the old writing mode's `sot-plain-edit-controller.ts` and Nyoze's `paragraphPlainMode.ts`, neither copied). The paragraph plain editing ("段落プレーン編集") of the new writing mode:
// a `textarea` over the block the caret is in, holding that block's Markdown as it is in the note, written back in ONE change when the caret leaves the block, when it is closed with Esc, the button or the command, and when
// the view is left (§4.4). Nothing is written while the text is typed (the field's Undo is the textarea's own). The rules (the block, the keys, the check before a write) are `input/plain-edit.ts`; the write is
// `PmModeSourceOwner.runPlainEdit` (the plain replacement of A2 through the same gate as every write of the view).
// How the field is placed (§5, Q1 (a): the text after it is pushed): the block's own nodes are taken out of the layout (a class, a node decoration) and a room, a widget in the display, stands in their place in the flow;
// the field is a child of the scrolling element, outside the display's root (the root is `aria-hidden`: a focused element inside it makes Chromium show the whole text to assistive technology, D25), placed over the room in
// the scrolling element's content coordinates, so it goes with the text when the view scrolls. Its block size is what its text needs (measured), and the room is given the same, so what follows moves. No timer: the
// field is laid out when it is opened, at each `input`, when the layout changes (the view's size, the chunks) and after each change of the note.
// A3c round 3 (R15): the field has its own Undo and Redo (`input/plain-edit-history.ts`): the browser's Undo list is one for the whole document, and a field with no step of its own would let Edit > Undo take back a character typed
// in the note's own editor. The keys (`classifyPmHistoryChord`) and the edit menu's commands (`beforeinput` historyUndo / historyRedo) are taken here and not let through to the browser. (R16): while the field holds the note's caret
// the display's reveal is given the field's box in place of the caret of the block's own nodes, which are out of the layout and have no box (`caretRect`).
import type { ViewUpdate } from "@codemirror/view";
import { ChangeSet, MapMode } from "@codemirror/state";
import type { PmModeDisplay } from "../pm/view";
import type { PlacementRect } from "./surface-placement";
import { classifyPmHistoryChord } from "./history-keys";
import { PlainEditHistory, type PlainEditChangeKind } from "../input/plain-edit-history";
import type { PmModeSourceOwner } from "./source-owner";
import type { SourceChange } from "../input/source-change";
import {
	plainEditBlockAt, plainEditDestinationCaret, plainEditHeadingLevel, plainEditLineAt, plainEditOpenSelection, plainEditTargetHolds, planPlainEditKey, planPlainEditWrite, resolvePlainEditBlock,
	type PlainEditBlock, type PlainEditDestination, type PlainEditWritingMode,
} from "../input/plain-edit";
import { resolvePlainEditHomeEndSelection } from "../input/plain-edit-navigation";
import { blockIndexOfLine } from "./focus-block";
import { readContentOrigin, toContentLeft, toContentRight, toContentTop } from "./content-coordinates";
import { windowDomHelpers } from "../../../shared/dom-helpers";
import { asElement } from "./composed-tree";

/** Why the field was not opened. */
export type PlainEditRefusal = "plain-text-view" | "busy" | "read-only" | "no-block";
/** What the controller has to tell (the view says it in words: `input-notice.ts`). */
export type PlainEditNotice =
	| { readonly kind: "target-changed" }
	| { readonly kind: "leave-blocked" }
	| { readonly kind: "discarded"; readonly text: string }
	| { readonly kind: "unavailable"; readonly reason: PlainEditRefusal };

export interface PlainEditDeps {
	/** The view's element (a double click on a part opens the field on it). */
	readonly container: HTMLElement;
	/** The scrolling element: the field is its child, placed in its content coordinates. */
	readonly scrollHost: HTMLElement;
	readonly display: PmModeDisplay;
	readonly owner: PmModeSourceOwner;
	writingMode(): PlainEditWritingMode;
	/** R15: the platform's history keys (Cmd+Z on a Mac, Ctrl+Z and Ctrl+Y elsewhere). */
	readonly mac: boolean;
	plainTextView(): boolean;
	/** The input surface is composing, committing or holds text: the field is not opened over it. */
	surfaceBusy(): boolean;
	/** The field was opened or closed: Typewriter and what depends on it (the toolbar's states) are read again. */
	onActiveChange(active: boolean): void;
	/** The field's text changed: the toolbar's states are read again. */
	onTextChange?(): void;
	/** Give the focus back to the input surface (after the field was closed). */
	focusSurface(): void;
	/**
	 * A3c round 1 (R2): the view is the active one and its window has the focus (the input surface's own condition, `canRestoreFocus` of `input-wiring.ts`). Where it is not (the note's own editor in another tab is being typed
	 * in) the field takes no focus and does not pull the note's caret back; it is written and opened again by the same rules, with no focus (the old writing mode's `isLeafActive`).
	 */
	canFocus(): boolean;
	notify(notice: PlainEditNotice): void;
	ariaLabel(): string;
	record?(kind: string, detail?: Record<string, unknown>): void;
}

/** What the input surface's parts ask of the field (the focus, the pointer, the menu, the Escape guard). */
export interface PmModePlainEditPort {
	isActive(): boolean;
	/** Give the field the focus (where it is open); whether it has it. */
	focus(): boolean;
	/** The event came from the field. */
	owns(event: Event): boolean;
	ownsElement(element: Element): boolean;
	/** The view's Escape guard: the key closes the field (writing it); true where it did. */
	handleEscape(event: KeyboardEvent): boolean;
	/** R16: the field is open and the note's caret is in the block it holds: the caret the display shows is the field's. */
	holdsCaret(): boolean;
	/** R16: the field's box in the page (viewport coordinates); null where it has none (the view is not shown). */
	caretRect(): PlacementRect | null;
}

interface Opened {
	/** The block as it is in the note now (its range is carried through the changes the note gets), with the text it had when the field was opened. */
	block: PlainEditBlock;
	readonly field: HTMLTextAreaElement;
	readonly room: HTMLElement;
	composing: boolean;
	/** The note changed under the field, or the gate refused the write (the reading view, a stale display): nothing was written, the text stays; the next explicit close (Esc, the button, the command) tries again and then discards it (§4.2, R1, R3). */
	retained: boolean;
	/** R6: a change of the note took the block's whole range away (it was replaced): what the range is carried to is not the block, whatever the text there is. */
	stale: boolean;
	/** R15: the field's own Undo and Redo (the texts it has had). */
	readonly history: PlainEditHistory;
	readonly listeners: (() => void)[];
	laid: { inline: number; block: number; right: number; left: number; top: number; vertical: boolean } | null;
}

const TAB = "\t";

export class PmModePlainEdit implements PmModePlainEditPort {
	private opened: Opened | null = null;
	/** A write of the field's own is going on: the follower's calls about it are not the note changing under the field. */
	private committing = false;
	private destroyed = false;
	/** The caret left the block while a dispatch of the owner's own was going on: the write is made when it returns (`flushPending`, the owner's `afterGuard`). */
	private pendingSelection = false;
	private readonly onDoubleClick = (event: MouseEvent): void => this.openOnPart(event);

	constructor(private readonly deps: PlainEditDeps) {
		deps.container.addEventListener("dblclick", this.onDoubleClick);
	}

	// ------------------------------------------------------------------------------------------------------------------------------ the port
	isActive(): boolean { return this.opened !== null; }
	hasFocus(): boolean {
		const field = this.opened?.field;
		return !!field && (field.getRootNode() as Document | ShadowRoot).activeElement === field;
	}
	focus(): boolean {
		const field = this.opened?.field;
		if (!field || !field.isConnected) return false;
		if (!this.hasFocus()) field.focus({ preventScroll: true });
		return this.hasFocus();
	}
	owns(event: Event): boolean {
		const field = this.opened?.field;
		return !!field && event.composedPath().includes(field);
	}
	ownsElement(element: Element): boolean { return !!this.opened && this.opened.field === element; }
	holdsCaret(): boolean {
		const opened = this.opened;
		if (!opened || this.destroyed) return false;
		const head = this.deps.owner.cm.state.selection.main.head;
		return head >= opened.block.from && head <= opened.block.to;
	}
	caretRect(): PlacementRect | null {
		const opened = this.opened;
		if (!opened || !opened.field.isConnected) return null;
		const box = opened.field.getBoundingClientRect();
		return box.width === 0 && box.height === 0 ? null : { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
	}
	/** The field holds a composition that has not ended (the view is not made again, and is not settled, under it: D-M4-13). */
	isComposing(): boolean { return this.opened?.composing === true; }
	/** The text of the field that is not written (a closing view tells it), or null. */
	unsavedText(): string | null {
		const opened = this.opened;
		return opened && opened.field.value !== opened.block.text ? opened.field.value : null;
	}
	/** The field's range and block, for the tests and the diagnostics. */
	get snapshot(): { readonly block: PlainEditBlock; readonly value: string; readonly retained: boolean; readonly composing: boolean } | null {
		const opened = this.opened;
		return opened ? { block: opened.block, value: opened.field.value, retained: opened.retained, composing: opened.composing } : null;
	}

	// ------------------------------------------------------------------------------------------------------------------------------ opening
	/** Open the field on the block the caret is in. */
	enter(): "opened" | PlainEditRefusal | "already" {
		if (this.destroyed) return "no-block";
		if (this.opened) return "already";
		const { deps } = this;
		if (deps.plainTextView()) return "plain-text-view";
		if (deps.surfaceBusy()) return "busy";
		if (!deps.owner.canWritePlainEdit()) return "read-only";
		const selection = deps.owner.cm.state.selection.main, state = deps.display.state;
		if (state.source.length !== deps.owner.cm.state.doc.length) return "no-block";
		const block = plainEditBlockAt(state, selection.head);
		if (!block) return "no-block";
		return this.openBlock(block, plainEditOpenSelection(block, selection.anchor, selection.head)) ? "opened" : "no-block";
	}
	/** The command and the button: open it, or close it writing what it holds. Where it cannot be opened the reason is told. */
	toggle(): boolean {
		if (this.opened) return this.exit();
		const result = this.enter();
		if (result === "opened" || result === "already") return true;
		this.deps.notify({ kind: "unavailable", reason: result });
		return false;
	}
	private openBlock(block: PlainEditBlock, selection: { readonly start: number; readonly end: number }): boolean {
		const { deps } = this, doc = deps.scrollHost.ownerDocument, state = deps.display.state;
		const first = blockIndexOfLine(state.blockLine, block.startLine), last = blockIndexOfLine(state.blockLine, block.endLine);
		const field = windowDomHelpers(doc).createEl("textarea"), room = windowDomHelpers(doc).createDiv();
		field.className = "tategaki-pm-plain-edit";
		field.value = block.text;
		field.spellcheck = false;
		field.setAttribute("autocorrect", "off"); field.setAttribute("autocapitalize", "off"); field.setAttribute("autocomplete", "off");
		field.setAttribute("aria-label", deps.ariaLabel());
		field.setAttribute("wrap", "soft");
		room.className = "tategaki-pm-plain-room";
		room.setAttribute("aria-hidden", "true");
		const listeners: (() => void)[] = [];
		const on = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void): void => { field.addEventListener(type, handler); listeners.push(() => field.removeEventListener(type, handler)); };
		const opened: Opened = { block, field, room, composing: false, retained: false, stale: false, history: new PlainEditHistory(block.text), listeners, laid: null };
		on("keydown", event => this.onKeyDown(event));
		on("beforeinput", event => this.onBeforeInput(opened, event));
		on("input", event => { this.recordInput(opened, event); this.layout(); deps.onTextChange?.(); });
		on("compositionstart", () => { opened.composing = true; });
		// (a caret of the note that left the block while the composition was going on is dealt with when it ends; the confirmed text is one step of the field's Undo, as it is one input of the writer's)
		on("compositionend", () => { opened.composing = false; opened.history.record(field.value, field.selectionStart ?? field.value.length, "other"); this.layout(); deps.onTextChange?.(); this.selectionChanged(); });
		deps.scrollHost.append(field);
		this.opened = opened;
		deps.display.setPlainEdit({ first, last, room });
		deps.onActiveChange(true);
		this.layout();
		// (R2: no focus, and no scroll to it, where the view is not the active one: the writer is in another editor)
		if (deps.canFocus()) { field.focus({ preventScroll: true }); field.scrollIntoView({ block: "nearest", inline: "nearest" }); }
		field.setSelectionRange(selection.start, selection.end);
		deps.record?.("plain-edit-open", { startLine: block.startLine, endLine: block.endLine, kind: block.kind, length: block.text.length });
		return true;
	}
	private openAtOffset(offset: number, destination: PlainEditDestination): boolean {
		const block = plainEditBlockAt(this.deps.display.state, offset);
		if (!block) return false;
		const caret = plainEditDestinationCaret(block, { offset, caret: destination.caret });
		return this.openBlock(block, { start: caret, end: caret });
	}
	/** A double click on a part (a table, a callout, a math block, a definition list, the frontmatter, an image): the field opens on its block (Q2 (a)). */
	private openOnPart(event: MouseEvent): void {
		if (this.destroyed || !event.isTrusted) return;
		// (1.6.0 Y1, D-Y-1: a popout window is another realm, where `instanceof Element` is false; asElement looks at nodeType)
		const frame = event.composedPath().map(node => asElement(node)).find((node): node is HTMLElement => node !== null && (node.tagName === "TG-WIDGET" || node.tagName === "TG-FRONTMATTER"));
		if (!frame) return;
		const { display, owner } = this.deps, state = display.state;
		let index: number;
		try {
			const position = display.view.posAtDOM(frame, 0), layout = display.displayLayout;
			index = layout ? layout.blockIndexAt(position) : state.sourceMap.blockIndexAtPm(position);
		} catch { return; }
		const block = resolvePlainEditBlock(state, state.blockLine[index]);
		if (!block || this.deps.plainTextView() || !owner.canWritePlainEdit()) return;
		// (R8: while the field is open, a double click on a part of another block is a move of the caret to it: the field is written and opened there, as a click on another block does; on the block it is on, nothing)
		if (this.opened) { if (this.opened.block.startLine !== block.startLine) owner.placeCaret(block.from); return; }
		if (this.deps.surfaceBusy()) return;
		owner.placeCaret(block.from);
		this.enter();
	}

	// ------------------------------------------------------------------------------------------------------------------------------ the layout
	/** Give the field the size its text needs, the room the same, and put the field over the room (content coordinates of the scrolling element). Reads first, then writes; nothing is written that did not change. */
	private layout(): void {
		const opened = this.opened;
		if (!opened || this.destroyed) return;
		const { scrollHost } = this.deps, { field, room } = opened;
		const win = scrollHost.ownerDocument.defaultView;
		if (!field.isConnected || !room.isConnected || !win) return;
		const vertical = this.deps.writingMode() === "vertical-rl";
		// 1.5.0 A5 (D-A5-8): the field of a heading block has the heading's face; the level follows the `#` marks as they are typed (a field that is not a heading any more has none). The field is outside the display's root, so the root's
		// class "the heading font is Obsidian's" is copied onto it (the stylesheet's rules for the field are keyed by this attribute and class)
		const headingLevel = opened.block.kind === "heading" ? plainEditHeadingLevel(field.value) : null;
		if (headingLevel === null) field.removeAttribute("data-tategaki-pm-heading"); else if (field.getAttribute("data-tategaki-pm-heading") !== String(headingLevel)) field.setAttribute("data-tategaki-pm-heading", String(headingLevel));
		field.classList.toggle("tategaki-heading-font-obsidian", !!scrollHost.querySelector(".tategaki-pm-root.tategaki-heading-font-obsidian"));
		const laid = opened.laid, sameDirection = !!laid && laid.vertical === vertical;
		// the inline extent (the length of a line) is the room's: it fills the block of the display it stands in
		let origin = readContentOrigin(scrollHost);
		const roomBox = room.getBoundingClientRect();
		const inline = Math.max(1, (vertical ? roomBox.height : roomBox.width) / origin.scale);
		if (!sameDirection || laid.inline !== inline) field.setCssStyles({ inlineSize: `${inline}px` });
		// the block extent: what the text needs (measured with the least block size: the content then overflows by its own size), at least a line
		field.classList.add("tategaki-pm-plain-measuring");
		const needed = vertical ? field.scrollWidth : field.scrollHeight;
		field.classList.remove("tategaki-pm-plain-measuring");
		const style = win.getComputedStyle(field), fontSize = parseFloat(style.fontSize) || 18, lineHeight = parseFloat(style.lineHeight) || fontSize * 1.8;
		const block = Math.max(Math.ceil(needed), Math.ceil(lineHeight));
		field.setCssStyles({ blockSize: `${block}px` });
		if (!sameDirection || laid.block !== block) room.setCssStyles({ blockSize: `${block}px` });
		// the place: read again (the room's size moved what follows it, not where it starts, but the scrolling element's own size may have changed)
		origin = readContentOrigin(scrollHost);
		const box = room.getBoundingClientRect();
		const top = toContentTop(origin, box.top), right = toContentRight(origin, box.right), left = toContentLeft(origin, box.left);
		if (vertical) field.setAttribute("data-tategaki-pm-vertical", ""); else field.removeAttribute("data-tategaki-pm-vertical");
		field.setCssStyles(vertical ? { right: `${right}px`, top: `${top}px` } : { left: `${left}px`, top: `${top}px` });
		opened.laid = { inline, block, right, left, top, vertical };
	}
	/** The layout may have changed (the view's size, the chunks, the writing direction, the settings): the field is put over its room again. */
	relayout(): void {
		if (this.opened) { this.opened.laid = null; this.layout(); }
	}

	// ------------------------------------------------------------------------------------------------------------------------------ the keys
	private onKeyDown(event: KeyboardEvent): void {
		const opened = this.opened;
		if (!opened || !event.isTrusted) return;
		// Whatever the input method is doing is the input method's (the field's own).
		if (event.isComposing || opened.composing || event.key === "Process" || event.key === "Unidentified") return;
		const field = opened.field, plain = !event.ctrlKey && !event.metaKey && !event.altKey;
		if (event.key === "Escape" && plain && !event.shiftKey) { event.preventDefault(); event.stopPropagation(); this.exit(); return; }
		// R15: Undo and Redo are the field's own (the browser's would take back the note's last input); a key with no step to go to does nothing.
		const history = classifyPmHistoryChord(event, this.deps.mac);
		if (history) { event.preventDefault(); this.stepHistory(opened, history); return; }
		// Tab puts a tab character in the field (the browser's own would take the focus out); Shift+Tab does nothing; neither leaves the field.
		if (event.key === "Tab" && plain) {
			event.preventDefault();
			if (!event.shiftKey) this.insertTab(opened);
			return;
		}
		if (event.key === "Home" || event.key === "End") {
			const selection = resolvePlainEditHomeEndSelection({ text: field.value, key: event.key, selectionStart: field.selectionStart ?? 0, selectionEnd: field.selectionEnd ?? 0, selectionDirection: field.selectionDirection,
				shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey });
			if (selection) { event.preventDefault(); field.setSelectionRange(selection.start, selection.end, selection.direction); }
			return;
		}
		const plan = planPlainEditKey(this.deps.display.state, opened.block, { key: event.key, mode: this.deps.writingMode(), value: field.value, selectionStart: field.selectionStart ?? 0, selectionEnd: field.selectionEnd ?? 0,
			shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey });
		if (plan.kind === "native") return;
		event.preventDefault();
		if (plan.kind === "move") this.finish({ change: plan.change, to: plan.to, reopen: true });
	}
	private insertTab(opened: Opened): void {
		// (`setRangeText` sends no `input`: the layout and the toolbar's states are asked here, and the step is recorded here. A3c round 3, R15: the browser does not know this change, so the field's own list takes it back, and
		// `document.execCommand("insertText")`, which the browser would know, adds a warning to `lint:obsidian` (it is deprecated) and is not used: R14 of round 2 is closed by this)
		const { field, history } = opened;
		history.record(field.value, field.selectionStart ?? field.value.length, "other");
		field.setRangeText(TAB, field.selectionStart ?? 0, field.selectionEnd ?? 0, "end");
		history.record(field.value, field.selectionStart ?? field.value.length, "other");
		this.layout();
		this.deps.onTextChange?.();
	}
	/** R15: a change of the field's text the browser made (an `input` that is not part of a composition): it is a step of the list, joined to the run it continues. */
	private recordInput(opened: Opened, event: Event): void {
		const input = event as InputEvent, field = opened.field;
		if (opened.composing || input.isComposing) return;
		const caret = field.selectionStart ?? field.value.length;
		const kind: PlainEditChangeKind = input.inputType === "insertText" && field.selectionStart === field.selectionEnd ? "typing"
			: input.inputType === "deleteContentBackward" ? "backspace" : input.inputType === "deleteContentForward" ? "delete" : "other";
		opened.history.record(field.value, caret, kind);
	}
	/** R15: the edit menu's (and the context menu's) Undo and Redo reach the field as a `beforeinput`: they are the field's own steps too and are not let through to the browser, whose list is the whole document's. */
	private onBeforeInput(opened: Opened, event: InputEvent): void {
		if (event.inputType !== "historyUndo" && event.inputType !== "historyRedo") return;
		// (an input method's own undo while it composes is the input method's)
		if (opened.composing || event.isComposing) return;
		event.preventDefault();
		this.stepHistory(opened, event.inputType === "historyUndo" ? "undo" : "redo");
	}
	/** One step of the field's own Undo or Redo: a change nobody told of is recorded first, so that it can be undone; where there is no step to go to nothing is done. */
	private stepHistory(opened: Opened, operation: "undo" | "redo"): void {
		if (this.opened !== opened || this.destroyed) return;
		const { field, history } = opened;
		history.record(field.value, field.selectionStart ?? field.value.length, "other");
		const restore = operation === "undo" ? history.undo() : history.redo();
		if (!restore) return;
		field.value = restore.value;
		field.setSelectionRange(restore.start, restore.end);
		this.layout();
		this.deps.onTextChange?.();
		this.deps.record?.("plain-edit-history", { operation, length: restore.value.length });
	}
	/** The view's window-capture Escape guard: it stops the key before the field's own listener sees it. */
	handleEscape(event: KeyboardEvent): boolean {
		const opened = this.opened;
		if (!opened || event.key !== "Escape" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
		if (!event.isTrusted || !this.owns(event) || event.isComposing || opened.composing) return false;
		event.preventDefault();
		this.exit();
		return true;
	}

	// ------------------------------------------------------------------------------------------------------------------------------ writing and leaving
	/**
	 * Close the field writing what it holds (Esc, the button, the command: the writer's explicit close): the caret goes where it was in the text. A field that was kept (the note changed under it, the gate refused the write) is
	 * tried again; where it still cannot be written this close discards it and tells the text (R1: only this close does). Whether it was closed.
	 */
	exit(): boolean {
		return this.finish({ change: undefined, to: null, reopen: false, explicit: true });
	}
	/**
	 * §4.4: before an operation that leaves the note as it is (a file switch, the page viewer, a window change, the outline's jump, the writing direction): the field is closed, writing what it holds. True where
	 * nothing is left in it (nothing was open, or it was written); false where it could not be (the field stays, and its text with it: this is not an explicit close).
	 */
	settle(): boolean {
		if (!this.opened) return true;
		if (this.opened.composing) return false;
		return this.finish({ change: undefined, to: null, reopen: false });
	}
	/**
	 * §4.4: the view is going away and nothing can stop it (the tab's close button, a window closing, quitting): the field is closed writing what it holds. A composition is ended first (R5, D-M4-12: taking the focus
	 * off the field makes the browser confirm it, the text goes into the field, as the input surface's closing does). The text that could not be written is returned for the view to tell, once (D10: nothing is told
	 * here); null where nothing is lost.
	 */
	settleForClose(): string | null {
		const opened = this.opened;
		if (!opened) return null;
		if (opened.composing) opened.field.blur();
		const lost = this.unsavedText();
		if (!opened.composing && this.finish({ change: undefined, to: null, reopen: false, silent: true })) return null;
		return lost;
	}
	/**
	 * Write the field and, where `to` is given, open the next block there. `change`: the write (undefined: the field's text against the block's); `to`: the offset (of the note after the write) the caret goes to and, with
	 * `reopen`, where the field opens next; `mapped`: an offset of the note before the write that is carried through it (a click in another block).
	 * R1: `explicit` is the writer's own close (Esc, the button, the command) and the only way a field that was kept (`retained`) is discarded; every other way (a key, a click elsewhere, a stoppable operation, a closing view) leaves
	 * the field and its text where they are and answers false. `silent`: nothing is told here (the closing view tells the lost text, once).
	 */
	private finish(next: { change: SourceChange | null | undefined; to: PlainEditDestination | null; reopen: boolean; mapped?: number; explicit?: boolean; silent?: boolean }): boolean {
		const opened = this.opened, { owner } = this.deps;
		if (!opened || this.committing || opened.composing) return false;
		const explicit = next.explicit === true, silent = next.silent === true;
		const { field, block } = opened, value = field.value;
		const change = next.change !== undefined ? next.change : planPlainEditWrite(block, value);
		let offset = next.to ? next.to.offset : block.from + Math.min(field.selectionStart ?? value.length, value.length);
		if (change) {
			if (opened.stale || !plainEditTargetHolds(owner.cm.state.doc, { from: block.from, to: block.to, text: block.text })) {
				// §4.2: the note is not what the field was opened on: nothing is written; the text stays. Told once; the explicit close after that discards it.
				if (!opened.retained) { opened.retained = true; if (!silent) this.deps.notify({ kind: "target-changed" }); this.holdSelection(opened); return false; }
				if (!explicit) { this.holdSelection(opened); return false; }
				return this.discard(opened);
			}
			if (next.mapped !== undefined) offset = ChangeSet.of([{ from: change.from, to: change.to, insert: change.insert }], owner.cm.state.doc.length).mapPos(next.mapped, 1);
			let receipt: string;
			this.committing = true;
			try { receipt = owner.runPlainEdit(change, offset); } finally { this.committing = false; }
			if (receipt !== "committed") {
				// the write was refused (the owner said why where it knows): the field stays with its text
				this.holdSelection(opened);
				if (receipt === "busy") { if (!silent) this.deps.notify({ kind: "leave-blocked" }); return false; }
				// R3: the gate refused it (the reading view, a display that is not the note): it is kept as a changed note keeps it, so that the explicit close after this one can discard it
				if (opened.retained && explicit) return this.discard(opened);
				opened.retained = true;
				return false;
			}
		} else if (next.mapped !== undefined) offset = next.mapped;
		this.closeField();
		if (!change) owner.placeCaret(offset);
		if (next.reopen && next.to ? this.openAtOffset(offset, next.to) : false) return true;
		if (this.deps.canFocus()) this.deps.focusSurface();
		return true;
	}
	/** The explicit close of a field that was kept and still cannot be written: its text is discarded and told (D10: the first characters). */
	private discard(opened: Opened): true {
		this.deps.notify({ kind: "discarded", text: opened.field.value });
		this.closeField();
		if (this.deps.canFocus()) this.deps.focusSurface();
		return true;
	}
	/**
	 * The field stays open although the caret of the note is elsewhere (a write that was refused after a click): the note's caret is put back into the block, and the field has the focus. Where the view is not the active
	 * one (R2) neither: the writer is in the note's own editor and the field must not take the caret or the focus from it.
	 */
	private holdSelection(opened: Opened): void {
		if (!this.deps.canFocus()) return;
		const head = this.deps.owner.cm.state.selection.main.head;
		if (head < opened.block.from || head > opened.block.to) this.deps.owner.placeCaret(opened.block.from + Math.min(opened.field.selectionStart ?? 0, opened.field.value.length));
		this.focus();
	}
	private closeField(): void {
		const opened = this.opened;
		if (!opened) return;
		this.opened = null;
		for (const remove of opened.listeners) remove();
		opened.field.remove();
		this.deps.display.setPlainEdit(null);
		this.deps.onActiveChange(false);
		this.deps.record?.("plain-edit-close", { startLine: opened.block.startLine, endLine: opened.block.endLine });
	}

	// ------------------------------------------------------------------------------------------------------------------------------ the note changes under the field
	/** The caret of the note moved (the session calls this after each CodeMirror update): out of the block it is a click, a key or a command elsewhere: the field is written and opened on the block the caret is in now. */
	selectionChanged(): void {
		const opened = this.opened;
		if (!opened || this.committing || this.destroyed) return;
		const head = this.deps.owner.cm.state.selection.main.head;
		if (head >= opened.block.from && head <= opened.block.to) return;
		// (the transaction was the owner's own selection move: a write made now would be nested in its dispatch)
		if (this.deps.owner.guard.running) { this.pendingSelection = true; return; }
		this.finish({ change: undefined, to: { offset: head, caret: "at" }, reopen: true, mapped: head });
	}
	/** The owner's move of the selection is over: a caret that left the block meanwhile is dealt with now. */
	flushPending(): void {
		if (!this.pendingSelection) return;
		this.pendingSelection = false;
		this.selectionChanged();
	}
	/** The note changed (the session calls this after the display was made again): the block's range is carried through the change and the display's decorations are made again for it. */
	documentChanged(update: ViewUpdate): void {
		const opened = this.opened;
		if (!opened || this.committing || this.destroyed || !update.docChanged) return;
		const changes = update.changes;
		const gone = changes.mapPos(opened.block.from, 1, MapMode.TrackDel) === null || changes.mapPos(opened.block.to, -1, MapMode.TrackDel) === null;
		// R13: a field with no edit of the writer's own follows the note (the old writing mode reads the note's text again where the field has no unwritten text): the note's editor is being typed in beside it
		if (!opened.composing && opened.field.value === opened.block.text) { this.followNote(opened, changes, gone); return; }
		// R6: a change that took the block's whole range away (the note was replaced, the block's lines were deleted) leaves a range that the carried positions cannot tell from the block (an empty line is an empty range anywhere
		// between two breaks): the field is kept as a changed note keeps it
		if (gone) opened.stale = true;
		const from = changes.mapPos(opened.block.from, 1), to = Math.max(from, changes.mapPos(opened.block.to, -1));
		const state = this.deps.display.state;
		const startLine = plainEditLineAt(state, from) ?? opened.block.startLine, endLine = plainEditLineAt(state, to) ?? opened.block.endLine;
		opened.block = { ...opened.block, from, to, startLine, endLine };
		this.deps.display.setPlainEdit({ first: blockIndexOfLine(state.blockLine, startLine), last: blockIndexOfLine(state.blockLine, endLine), room: opened.room });
		this.layout();
	}
	/**
	 * R13: the note changed under a field that holds only what it was opened with (or last read): the block is decided again at the line the range was carried to (`resolveFocusBlockForLineIndex`, as for any block) and the
	 * field is made again with the note's text now, its caret carried through the change; it is not kept (nothing of the writer's is in it), nothing is told, and the focus is not taken (R2: the field's own focus is as it was).
	 * Where there is no block to read (the range was replaced as a whole, the line is hidden) the field is closed: it holds nothing that would be lost.
	 */
	private followNote(opened: Opened, changes: ChangeSet, gone: boolean): void {
		const { display } = this.deps, state = display.state;
		const line = gone ? null : plainEditLineAt(state, changes.mapPos(opened.block.from, 1));
		const block = line === null ? null : resolvePlainEditBlock(state, line);
		if (!block) { this.closeField(); return; }
		const field = opened.field, length = block.text.length;
		const carry = (offset: number): number => Math.max(0, Math.min(changes.mapPos(opened.block.from + offset, 1) - block.from, length));
		const start = carry(field.selectionStart ?? 0), end = carry(field.selectionEnd ?? 0);
		opened.block = block; opened.retained = false; opened.stale = false;
		field.value = block.text;
		field.setSelectionRange(start, end);
		opened.history.reset(block.text);
		display.setPlainEdit({ first: blockIndexOfLine(state.blockLine, block.startLine), last: blockIndexOfLine(state.blockLine, block.endLine), room: opened.room });
		this.layout();
		this.deps.onTextChange?.();
	}
	/** The display's nodes were replaced (a fold, a rebuild): the decorations are made again for the block the field is on, and the field is put over its room. */
	reapply(): void {
		const opened = this.opened;
		if (!opened || this.committing || this.destroyed) return;
		const state = this.deps.display.state;
		this.deps.display.setPlainEdit({ first: blockIndexOfLine(state.blockLine, opened.block.startLine), last: blockIndexOfLine(state.blockLine, opened.block.endLine), room: opened.room });
		this.layout();
	}
	/** The note's own editor was replaced or the view is going: what the field holds that cannot be written is the caller's to tell (`unsavedText`). */
	destroy(): void {
		if (this.destroyed) return;
		this.deps.container.removeEventListener("dblclick", this.onDoubleClick);
		const opened = this.opened;
		if (opened) {
			this.opened = null;
			for (const remove of opened.listeners) remove();
			opened.field.remove();
			try { this.deps.display.setPlainEdit(null); } catch { /* the display may be gone already */ }
		}
		this.destroyed = true;
	}
}
