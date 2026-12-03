// New for 1.5.0 A1a (D-A1-1, D-A1-4, D-A1-7, D-A1-8). Not in Nyoze. The new writing mode's `CommandUiAdapter`: what the shared toolbar (`src/wysiwyg/shared/command-toolbar.ts`) and the shared context menu
// (`command-context-menu.ts`) ask of a view. It has only the commands the new mode has (the shared parts make a button or an item only for a command the adapter has): writing direction, Undo and Redo, file switch,
// the page viewer (book mode), the display settings, the outline, the ruby display, the Typewriter menu, the plain-text display, and Select all (menu). The commands that write the note are added by stage: A1b the inline formats,
// A1c the block commands (headings, lists, quote, code block, rule), A1d the ruby, the tate-chu-yoko, the link and the format clearing.
// Pure of the DOM and of the view: the view gives a host, so the rules (when a command cannot be used, what each one does) are tested without a view.
import { Notice, type App } from "obsidian";
import type { CommandUiAdapter } from "../../shared/command-adapter";
import type { ViewHeaderActionDefinition } from "../../shared/view-header-actions";
import { t } from "../../../shared/i18n";
import type { WritingMode, WysiwygSettings } from "../../../types/settings";
import type { DocumentActionStatus } from "./document-action";
import type { InlineFormat, InlineFormatReading } from "../input/source-command-inline";
import type { BlockCommand, BlockCommandId, BlockReading } from "../input/source-command-block";
import type { NotationId, NotationReading, NotationUnavailable } from "../input/source-command-notation";

/** What the adapter needs of the view. */
export interface PmModeCommandHost {
	readonly app: App;
	/** What the input surface holds: ready, or composing, committing, holding text (`documentActionStatus`). */
	documentActionStatus(): DocumentActionStatus;
	/** The note's own editor is in a mode that can be written (the source mode of the paired Markdown view). */
	canWriteNote(): boolean;
	/** The view has a note open (a session). */
	hasNote(): boolean;
	writingMode(): WritingMode;
	toggleWritingMode(): void;
	canUndo(): boolean;
	canRedo(): boolean;
	runHistory(direction: "undo" | "redo"): void;
	openFileSwitcher(): void;
	toggleReadingMode(): void;
	openSettings(): void;
	openOutline(): void;
	toolbarDisplay?: CommandUiAdapter["toolbarDisplay"];
	/** The `wysiwyg` settings now, and a change to them (the plugin's `updateSettings`: saved, and every open view is told). */
	wysiwyg(): WysiwygSettings;
	updateWysiwyg(patch: Partial<WysiwygSettings>): Promise<void>;
	selectAll(): void;
	hasSelection(): boolean;
	/** 1.5.0 A1b: whether the inline format can be put on the selection now and whether the selection has it (read when the selection changes, not at every key); and the command itself. */
	inlineFormatReading(format: InlineFormat): InlineFormatReading;
	runInlineFormat(format: InlineFormat): void;
	/** 1.5.0 A1c: whether the block command can be used on the selection's lines and whether the caret's line has it (read when the selection or the note changes); the heading level of the caret's line; and the command itself. */
	blockCommandReading(id: BlockCommandId): BlockReading;
	headingLevel(): number;
	runBlockCommand(command: BlockCommand): void;
	/** 1.5.0 A1d: whether the ruby, link, tate-chu-yoko and clearing commands can be used on the selection (read when the selection or the note changes), and whether the tate-chu-yoko button is on; the dialogs of the ruby and the link; the commands that need none. */
	notationReading(id: NotationId): NotationReading;
	openRubyDialog(): void;
	openLinkDialog(): void;
	runTcy(): void;
	runClearFormatting(): void;
	/** 1.5.0 A3c: the paragraph plain editing's field is open (the commands that change the note's lines or its history are not used meanwhile: §6), and the button and the command that open and close it. */
	plainEditActive?(): boolean;
	togglePlainEdit?(): void;
	/** 1.6.0 S1 round 1 (D-S1R-1): the plain-text display is on (the paragraph plain editing's button is not pressed then). */
	plainTextViewActive?(): boolean;
}

/** The commands that need the input surface to be ready (nothing composing, committing or held): they replace the view, write the note, or move the selection the surface holds. */
// (1.5.0 A3d: "linkOpen" is the Mod+click on a link, which has the gate the outline's jump has: nothing composing, committing or held)
const NEEDS_READY: ReadonlySet<string> = new Set(["fileSwitch", "readingMode", "undo", "redo", "selectAll", "sourceMode", "outlineJump", "linkOpen"]);
/** The commands that write the note: the note's own editor must be writable too. */
const NEEDS_WRITABLE_NOTE: ReadonlySet<string> = new Set(["undo", "redo"]);
/**
 * 1.5.0 A1b: the toolbar's ids of the inline format commands and the format each writes (the underline of the current writing mode has no format in the new mode's notation). Each needs the input surface ready and a
 * note that can be written, like Undo, and a selection it can take (`InlineUnavailable`).
 */
const INLINE_COMMAND: Readonly<Record<string, InlineFormat>> = { bold: "strong", italic: "em", strikethrough: "strike", highlight: "highlight", inlineCode: "code" };
/** 1.5.0 A1c: the toolbar's ids of the block commands (the menu's items have the same ids); they need the input surface ready, a note that can be written, and lines they can go on (`BlockUnavailable`). */
const BLOCK_COMMANDS: ReadonlySet<string> = new Set<BlockCommandId>(["heading", "bulletList", "taskList", "orderedList", "blockquote", "codeBlock", "horizontalRule"]);
/** 1.5.0 A1d: the toolbar's ids of the ruby, link, tate-chu-yoko and format clearing commands (the menu's items have the same ids); they need the surface ready, a note that can be written, and a selection they can take. */
const NOTATION_COMMANDS: ReadonlySet<string> = new Set<NotationId>(["link", "ruby", "tcy", "clearFormatting"]);

/** Why a command cannot be used now: the words for a label or a notice, and whether the reason is that there is no selection (the toolbar's label leaves that one out: A1f). */
export interface PmModeDisabled { readonly reason: string; readonly noSelection: boolean }
type DisabledHost = Pick<PmModeCommandHost, "documentActionStatus" | "canWriteNote" | "hasNote" | "inlineFormatReading" | "blockCommandReading" | "notationReading" | "plainEditActive" | "plainTextViewActive">;
/** 1.5.0 A3c (§6): the commands the paragraph plain editing's field does not allow while it is open (they would change the lines it holds, or the history under it): the formats, the blocks and lists, the ruby, tate-chu-yoko, the link, the format clearing, Undo, Redo and Select all. */
const BLOCKED_BY_PLAIN_EDIT: ReadonlySet<string> = new Set(["undo", "redo", "selectAll"]);

/**
 * Why a command cannot be used now, in words for a label (null: it can), and the kind of the reason. The writing direction, the display settings, the outline, the ruby display, the Typewriter menu and the
 * toolbar display menu change a setting and nothing in the note or the surface, so they are always available (the writing direction button already worked during a composition). The plain-text display is too,
 * except while the paragraph plain editing's field is open (1.6.0 S1 round 1, D-S1R-1: the two are not on together; the field is open on the display the plain-text display would replace).
 */
export function pmModeCommandDisabled(host: DisabledHost, command: string, strict = false): PmModeDisabled | null {
	const other = (reason: string): PmModeDisabled => ({ reason, noSelection: false });
	if (command === "plainTextView") return host.plainEditActive?.() === true ? other(t("pm.command.disabled.plainEdit")) : null;
	const inline = Object.prototype.hasOwnProperty.call(INLINE_COMMAND, command) ? INLINE_COMMAND[command] : null;
	const block = BLOCK_COMMANDS.has(command) ? command as BlockCommandId : null;
	const notation = NOTATION_COMMANDS.has(command) ? command as NotationId : null;
	if (!NEEDS_READY.has(command) && !inline && !block && !notation) return null;
	const status = host.documentActionStatus();
	if (status === "wait-for-composition") return other(t("pm.command.disabled.composing"));
	// "Committing" is the moment of one synchronous write (the surface sets it and clears it inside one commit): nothing the person does can land in it, so what is SHOWN (the buttons' states) does not
	// take it for a state (it would flicker at every key, and would be left on if the states were read inside the commit); a command that is RUN does (`strict`: it refuses when asked inside a commit).
	if (status === "busy-flushing" && strict) return other(t("pm.command.disabled.committing"));
	if (status === "recovery-required") return other(t("pm.command.disabled.retained"));
	if (!host.hasNote()) return other(t("pm.command.disabled.noNote"));
	// (D-S1R-1: the paragraph plain editing's button is not pressed in the plain-text display: the field does not open there, and the shared toolbar has disabled it there since A3c, with no reason told. Its command
	// `pm-plain-edit-toggle` is as it was: in the plain-text display it tells why, and where a field is open it closes it)
	if (command === "sourceMode" && host.plainTextViewActive?.() === true) return other(t("pm.command.disabled.plainTextView"));
	const plainEdit = host.plainEditActive?.() === true;
	if (plainEdit && (BLOCKED_BY_PLAIN_EDIT.has(command) || inline || block || notation)) return other(t("pm.command.disabled.plainEdit"));
	// (the button that closes the field is available where it is open; the one that opens it needs a note that can be written)
	if ((NEEDS_WRITABLE_NOTE.has(command) || inline || block || notation || (command === "sourceMode" && !plainEdit)) && !host.canWriteNote()) return other(t("pm.command.disabled.readOnly"));
	if (inline) {
		const reading = host.inlineFormatReading(inline);
		if (reading.unavailable) return { reason: t(`pm.command.disabled.inline.${reading.unavailable}`), noSelection: reading.unavailable === "no-selection" };
	}
	if (block) {
		const reading = host.blockCommandReading(block);
		if (reading.unavailable) return other(t(`pm.command.disabled.block.${reading.unavailable}`));
	}
	if (notation) {
		const reading = host.notationReading(notation);
		if (reading.unavailable) return { reason: notationReason(reading.unavailable), noSelection: reading.unavailable === "no-selection" };
	}
	return null;
}

/** Why a command cannot be used now, in words (null: it can): `pmModeCommandDisabled`'s reason. */
export function pmModeCommandDisabledReason(host: DisabledHost, command: string, strict = false): string | null {
	return pmModeCommandDisabled(host, command, strict)?.reason ?? null;
}

/** The words of why a ruby, link, tate-chu-yoko or clearing command cannot be used: the lines the block commands do not go on have the block commands' words (R10), the rest the inline ones. */
function notationReason(reason: NotationUnavailable): string {
	switch (reason) {
		case "frontmatter": case "part": case "folded": case "rule": case "definition": case "code": return t(`pm.command.disabled.block.${reason}`);
		default: return t(`pm.command.disabled.inline.${reason}`);
	}
}

/**
 * 1.5.0 A1h (D-A1h-3): the view's own operations, in the view header (`view-header-actions.ts`), from the left to the right: the writing direction, the file switch, the page viewer, the display settings, the
 * outline. The toolbar's adapter does not have them while the header shows them (the shared toolbar makes a button only for a command the adapter has); when the header is not shown (Obsidian's "Show tab
 * title bar" is off, or a theme hides it) the adapter has them again, and the toolbar has them in the place it always had them (D-A1h-6).
 */
export const PM_MODE_HEADER_COMMANDS = ["writingMode", "fileSwitch", "readingMode", "settings", "outline"] as const;
/** The adapter's members the five commands are made of (taken out of the toolbar's adapter while the header has them). */
const VIEW_ACTION_MEMBERS = ["getWritingMode", "toggleWritingMode", "openFileSwitcher", "toggleReadingMode", "isReadingMode", "openSettings", "openOutline"] as const;

export interface PmModeAdapterOptions {
	/** The five view operations are in the toolbar (the header is not shown): the default, and what the toolbar was before A1h. False: they are in the header and the toolbar has none of them. */
	readonly viewActions?: boolean;
}

/** The definitions for the header component: the same commands as the toolbar's buttons (the same ids, icons, labels, rules of when they cannot be used and what a press does). */
export function createPmModeHeaderActionDefinitions(host: PmModeCommandHost): ViewHeaderActionDefinition[] {
	const guarded = (command: string, run: () => void) => (): void => { if (pmModeCommandDisabledReason(host, command, true) === null) run(); };
	const vertical = (): boolean => host.writingMode() === "vertical-rl";
	return [
		// (the same icon, label and rule as the shared toolbar's button: the icon shows the direction the note is in now, the label the one a press changes it to; always available, composing too)
		{ id: "writingMode", icon: () => (vertical() ? "arrow-down-up" : "arrow-left-right"), title: () => t(vertical() ? "toolbar.writingMode.toHorizontal" : "toolbar.writingMode.toVertical"), onClick: () => host.toggleWritingMode() },
		{ id: "fileSwitch", icon: () => "folder-open", title: () => t("toolbar.fileSwitch"), onClick: guarded("fileSwitch", () => host.openFileSwitcher()), disabledReason: () => pmModeCommandDisabledReason(host, "fileSwitch") },
		{ id: "readingMode", icon: () => "book", title: () => t("toolbar.readingMode.enter"), onClick: guarded("readingMode", () => host.toggleReadingMode()), disabledReason: () => pmModeCommandDisabledReason(host, "readingMode") },
		{ id: "settings", icon: () => "settings", title: () => t("common.displaySettings"), onClick: () => host.openSettings() },
		{ id: "outline", icon: () => "list-tree", title: () => t("toolbar.outline"), onClick: () => host.openOutline() },
	];
}

export function createPmModeCommandAdapter(host: PmModeCommandHost, options: PmModeAdapterOptions = {}): CommandUiAdapter {
	const adapter = createFullPmModeCommandAdapter(host);
	if (options.viewActions === false) for (const member of VIEW_ACTION_MEMBERS) delete adapter[member];
	return adapter;
}

function createFullPmModeCommandAdapter(host: PmModeCommandHost): CommandUiAdapter {
	const reason = (command: string): string | null => pmModeCommandDisabledReason(host, command);
	/** A command that is asked when it cannot be used (a button that stayed enabled until the next state read) does nothing: the reason is what the label says (and a commit that is going on counts, too). */
	const guarded = (command: string, run: () => void) => (): void => { if (pmModeCommandDisabledReason(host, command, true) === null) run(); };
	const wysiwyg = (): WysiwygSettings => host.wysiwyg();
	const toggle = (patch: (current: WysiwygSettings) => Partial<WysiwygSettings>) => async (): Promise<void> => { await host.updateWysiwyg(patch(wysiwyg())); };
	return {
		app: host.app,
		getWritingMode: () => host.writingMode(),
		toggleWritingMode: () => host.toggleWritingMode(),
		// Undo and Redo: the key's own path (CodeMirror's command through `PmModeHistory`)
		undo: guarded("undo", () => host.runHistory("undo")),
		redo: guarded("redo", () => host.runHistory("redo")),
		canUndo: () => host.canUndo(),
		canRedo: () => host.canRedo(),
		openFileSwitcher: guarded("fileSwitch", () => host.openFileSwitcher()),
		toggleReadingMode: guarded("readingMode", () => host.toggleReadingMode()),
		isReadingMode: () => false,
		openSettings: () => host.openSettings(),
		openOutline: () => host.openOutline(),
		toolbarDisplay: host.toolbarDisplay,
		toggleRuby: async () => {
			const next = !(wysiwyg().enableRuby !== false);
			try {
				await host.updateWysiwyg({ enableRuby: next });
				new Notice(t(next ? "notice.ruby.enabled" : "notice.ruby.disabled"), 1800);
			} catch {
				new Notice(t("notice.ruby.toggleFailed"), 2500);
			}
		},
		isRubyEnabled: () => wysiwyg().plainTextView !== true && wysiwyg().enableRuby !== false,
		togglePlainTextView: toggle(current => ({ plainTextView: !(current.plainTextView === true) })),
		isPlainTextView: () => wysiwyg().plainTextView === true,
		// Typewriter (the current writing mode's keys; the new mode follows them, M3c)
		toggleTypewriterScroll: toggle(current => ({ sotTypewriterMode: !(current.sotTypewriterMode === true) })),
		isTypewriterScrollEnabled: () => wysiwyg().sotTypewriterMode === true,
		toggleTypewriterBlockHighlight: toggle(current => ({ sotTypewriterBlockHighlightEnabled: !(current.sotTypewriterBlockHighlightEnabled !== false) })),
		isTypewriterBlockHighlightEnabled: () => wysiwyg().sotTypewriterBlockHighlightEnabled !== false,
		toggleTypewriterCurrentLineHighlight: toggle(current => ({ sotTypewriterCurrentLineHighlightEnabled: !(current.sotTypewriterCurrentLineHighlightEnabled !== false) })),
		isTypewriterCurrentLineHighlightEnabled: () => wysiwyg().sotTypewriterCurrentLineHighlightEnabled !== false,
		toggleTypewriterNonFocusDim: toggle(current => ({ sotTypewriterNonFocusDimEnabled: !(current.sotTypewriterNonFocusDimEnabled !== false) })),
		isTypewriterNonFocusDimEnabled: () => wysiwyg().sotTypewriterNonFocusDimEnabled !== false,
		// Inline formats (A1b): the toolbar's and the menu's own commands; the underline has none here
		toggleBold: guarded("bold", () => host.runInlineFormat("strong")),
		isBoldActive: () => host.inlineFormatReading("strong").active,
		toggleItalic: guarded("italic", () => host.runInlineFormat("em")),
		isItalicActive: () => host.inlineFormatReading("em").active,
		toggleStrikethrough: guarded("strikethrough", () => host.runInlineFormat("strike")),
		isStrikethroughActive: () => host.inlineFormatReading("strike").active,
		toggleHighlight: guarded("highlight", () => host.runInlineFormat("highlight")),
		isHighlightActive: () => host.inlineFormatReading("highlight").active,
		toggleInlineCode: guarded("inlineCode", () => host.runInlineFormat("code")),
		isInlineCodeActive: () => host.inlineFormatReading("code").active,
		// Block commands (A1c): the heading's menu (1 to 6, taking it off), the lists, the quote, the code block and the rule; the selection's lines are the plan's, the caret's line gives the states
		setHeading: (level: number) => guarded("heading", () => host.runBlockCommand({ kind: "heading", level }))(),
		clearHeading: guarded("heading", () => host.runBlockCommand({ kind: "clearHeading" })),
		getHeadingLevel: () => host.headingLevel(),
		toggleBulletList: guarded("bulletList", () => host.runBlockCommand({ kind: "bullet" })),
		isBulletListActive: () => host.blockCommandReading("bulletList").active,
		toggleTaskList: guarded("taskList", () => host.runBlockCommand({ kind: "task" })),
		isTaskListActive: () => host.blockCommandReading("taskList").active,
		toggleOrderedList: guarded("orderedList", () => host.runBlockCommand({ kind: "ordered" })),
		isOrderedListActive: () => host.blockCommandReading("orderedList").active,
		toggleBlockquote: guarded("blockquote", () => host.runBlockCommand({ kind: "quote" })),
		isBlockquoteActive: () => host.blockCommandReading("blockquote").active,
		toggleCodeBlock: guarded("codeBlock", () => host.runBlockCommand({ kind: "code" })),
		isCodeBlockActive: () => host.blockCommandReading("codeBlock").active,
		insertHorizontalRule: guarded("horizontalRule", () => host.runBlockCommand({ kind: "rule" })),
		// The ruby, the link, tate-chu-yoko and format clearing (A1d): the first two ask a dialog; the shared parts use `toggleTcy` and `isTcyActive` (no `insertTcy` and `clearTcy`)
		insertLink: guarded("link", () => host.openLinkDialog()),
		insertRuby: guarded("ruby", () => host.openRubyDialog()),
		toggleTcy: guarded("tcy", () => host.runTcy()),
		isTcyActive: () => host.notationReading("tcy").active,
		clearFormatting: guarded("clearFormatting", () => host.runClearFormatting()),
		// A3c: the paragraph plain editing (the toolbar's "sourceMode" button, as the old writing mode's)
		...(host.togglePlainEdit ? { toggleSourceMode: guarded("sourceMode", () => host.togglePlainEdit?.()), isSourceMode: () => host.plainEditActive?.() === true } : {}),
		// Select all (the menu): the key's own path (the display's navigation)
		selectAll: guarded("selectAll", () => host.selectAll()),
		hasSelection: () => host.hasSelection(),
		commandDisabledReason: reason,
		// A1f: the toolbar's label leaves the reason out where it is that there is no selection (the kind of the reason, not its words)
		commandDisabledReasonShown: command => !pmModeCommandDisabled(host, command)?.noSelection,
	};
}
