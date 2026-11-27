// New for 1.5.0 A3c (D-A3c-1 to D-A3c-4). The rules of the paragraph plain editing ("段落プレーン編集"), with no DOM and no Obsidian: which block of the note the field is opened on, what it writes back and where it opens
// next. The block is the old writing mode's (`resolveSoTFocusBlockForLineIndex`, the same function `getBlockLineRange` of `sot-plain-edit-controller.ts` calls: a paragraph, a list item, a quote line, a rule, an
// empty line and a heading are one line; a code block (its fences included), a math block, a table, a callout, a definition list and the frontmatter are all of their lines; the lines a folded heading hides have no block).
// The keys are the old writing mode's too (`handleEnter`, `handleBackspace`, `handleDelete`, `handleArrowKey`), with the one difference of D-A3c-4: a join with the line before or after is made only where that line is
// a one-line block as well. Nyoze's `paragraphPlainMode.ts` is not copied (its blocks are only paragraphs, headings, code blocks and HTML, and it reads the note again to write back); its form is followed.
// A plan is a value: the one change to write (the block's source range `[from, to)` replaced by the field's text: the plain replacement of A2, `source-raw.ts`) and where the field opens next, in the offsets of the
// note after that write. The write itself is the owner's (`PmModeSourceOwner.runPlainEdit`).
import { resolveSoTFocusBlockForLineIndex, type SoTFocusBlockKind, type SoTFocusBlockResolverState } from "../../sot/sot-focus-block-resolver";
import type { PmModeDocumentState } from "../pm/document-state";
import type { SourceChange } from "./source-change";

/** What of the document state the rules read. */
export type PlainEditState = Pick<PmModeDocumentState, "source" | "lines" | "lineRanges" | "lineModel">;

/** The block the field is opened on: its lines, its source range and its text. */
export interface PlainEditBlock {
	readonly kind: SoTFocusBlockKind;
	readonly startLine: number;
	readonly endLine: number;
	/** The source range `[from, to)`: from the start of the first line to the end of the last (the line break after it is not in it). */
	readonly from: number;
	readonly to: number;
	readonly text: string;
	/** A block of several lines (a code block, a math block, a table, a callout, a definition list, the frontmatter): Enter, Backspace, Delete and the arrows are the field's own there. */
	readonly multi: boolean;
}

const MULTI_LINE_KINDS: ReadonlySet<SoTFocusBlockKind> = new Set<SoTFocusBlockKind>(["callout", "table", "deflist", "code-block", "math-block", "frontmatter-block"]);

/**
 * 1.5.0 A5 (D-A5-8): the level (1 to 6) of the heading that a field's text is, read as the display reads a heading line (`#` marks at the start, up to three spaces before them, then a space or the end of the line), or null. The field of a
 * heading block is given the heading's face by it (the font, the weight, the colour, the size); a setext heading (underlined with = or -) is not a heading of the display's line model, so it has none.
 */
export function plainEditHeadingLevel(text: string): number | null {
	const match = /^ {0,3}(#{1,6})(?=[ \t]|$)/.exec(text.split("\n", 1)[0] ?? "");
	return match ? match[1].length : null;
}

/** The state of the line model the block resolver reads (the same fields `obsidian/focus-block.ts` gives it for the visual focus). */
function resolverState(state: PlainEditState): SoTFocusBlockResolverState {
	const model = state.lineModel;
	return {
		lineBlockKinds: model.lineBlockKinds, lineCodeBlockPart: model.lineCodeBlockPart, lineMathBlockStart: model.lineMathBlockStart, lineMathBlockEnd: model.lineMathBlockEnd,
		lineCalloutBlockStart: model.lineCalloutBlockStart, lineCalloutBlockEnd: model.lineCalloutBlockEnd, lineTableBlockStart: model.lineTableBlockStart, lineTableBlockEnd: model.lineTableBlockEnd,
		lineDeflistBlockStart: model.lineDeflistBlockStart, lineDeflistBlockEnd: model.lineDeflistBlockEnd, lineHeadingSectionEnd: model.lineHeadingSectionEnd, lineHeadingHiddenBy: model.lineHeadingHiddenBy,
		lineRanges: state.lineRanges as SoTFocusBlockResolverState["lineRanges"],
	};
}

/** The line (0-based) that holds a source offset (a line holds the offsets from its start to its end); null where there is none. */
export function plainEditLineAt(state: Pick<PlainEditState, "lineRanges">, offset: number): number | null {
	const ranges = state.lineRanges;
	if (!Number.isFinite(offset) || ranges.length === 0) return null;
	let low = 0, high = ranges.length - 1;
	while (low <= high) {
		const middle = (low + high) >>> 1, range = ranges[middle];
		if (offset < range.from) high = middle - 1; else if (offset > range.to) low = middle + 1; else return middle;
	}
	return null;
}

/** D-A3c-2: the block that holds line `line`, or null where there is none (a line a folded heading hides, a line with no kind the resolver knows, a line that is not there). */
export function resolvePlainEditBlock(state: PlainEditState, line: number): PlainEditBlock | null {
	if (!Number.isInteger(line) || line < 0 || line >= state.lineRanges.length) return null;
	const resolved = resolveSoTFocusBlockForLineIndex(resolverState(state), line);
	if (!resolved) return null;
	// (the resolver reads a run of paragraph lines as one block for the visual focus; the field is opened on the one line, as the old writing mode's is)
	const single = resolved.kind === "paragraph" || resolved.kind === "heading";
	const startLine = single ? resolved.lineIndex : resolved.blockStartLine, endLine = single ? resolved.lineIndex : resolved.blockEndLine;
	const first = state.lineRanges[startLine], last = state.lineRanges[endLine];
	if (!first || !last || last.to < first.from) return null;
	return { kind: resolved.kind, startLine, endLine, from: first.from, to: last.to, text: state.source.slice(first.from, last.to), multi: MULTI_LINE_KINDS.has(resolved.kind) };
}

/** The block the selection's head is in. */
export function plainEditBlockAt(state: PlainEditState, offset: number): PlainEditBlock | null {
	const line = plainEditLineAt(state, offset);
	return line === null ? null : resolvePlainEditBlock(state, line);
}

const isHidden = (state: PlainEditState, line: number): boolean => state.lineModel.lineHeadingHiddenBy[line] != null;

/** The block before or after `block`, skipping the lines a folded heading hides; null at an end of the note. */
export function plainEditNeighbor(state: PlainEditState, block: Pick<PlainEditBlock, "startLine" | "endLine">, direction: "prev" | "next"): PlainEditBlock | null {
	const step = direction === "prev" ? -1 : 1;
	let line = direction === "prev" ? block.startLine - 1 : block.endLine + 1;
	while (line >= 0 && line < state.lineRanges.length && isHidden(state, line)) line += step;
	return line < 0 || line >= state.lineRanges.length ? null : resolvePlainEditBlock(state, line);
}

/** D-A3c-3: the one change that writes the field's text back; null where the text is what it was when the field was opened (nothing is written). */
export function planPlainEditWrite(block: Pick<PlainEditBlock, "from" | "to" | "text">, value: string): SourceChange | null {
	return value === block.text ? null : { from: block.from, to: block.to, insert: value };
}

/** Where the field opens next: the block that holds `offset` (an offset of the note after the write), the caret at that offset, at the start of the block or at its end. */
export interface PlainEditDestination { readonly offset: number; readonly caret: "at" | "start" | "end" }

/** What a key of the field does (D-A3c-1 to D-A3c-4): the field's own default, nothing at all (the key is taken), or a write and the next block. */
export type PlainEditKeyPlan =
	| { readonly kind: "native" }
	| { readonly kind: "consume" }
	| { readonly kind: "move"; readonly change: SourceChange | null; readonly to: PlainEditDestination };

export type PlainEditWritingMode = "vertical-rl" | "horizontal-tb";

export interface PlainEditKeyInput {
	readonly key: string;
	readonly mode: PlainEditWritingMode;
	/** The field's text and selection. */
	readonly value: string;
	readonly selectionStart: number;
	readonly selectionEnd: number;
	readonly shiftKey: boolean;
	readonly altKey: boolean;
	readonly metaKey: boolean;
	readonly ctrlKey: boolean;
}

/** The writing direction's way to the next and the previous block: at the end of the text the arrow that goes on, at its start the arrow that goes back (vertical: left and right; horizontal: down and up). */
export function plainEditArrowDirection(mode: PlainEditWritingMode, key: string, atStart: boolean, atEnd: boolean): "prev" | "next" | null {
	if (mode === "vertical-rl") return atEnd && key === "ArrowLeft" ? "next" : atStart && key === "ArrowRight" ? "prev" : null;
	return atEnd && key === "ArrowDown" ? "next" : atStart && key === "ArrowUp" ? "prev" : null;
}

/**
 * The keys of a one-line block (D-A3c-1, §3): Enter splits the line at the caret (a plain line break: no list marker is added), Backspace at the start and Delete at the end join with the line before or after (D-A3c-4:
 * only where that line is a one-line block that is shown; where it is a block of several lines or is hidden, or there is none, the key is taken and nothing is done), the arrows at an end of the text go to the next
 * or the previous block (a block of several lines is opened whole: the caret at its end where the way was back, at its start where it was on; at an end of the note nothing is done and the key is the field's own).
 * `block` is the block the field was opened on, `state` the note as it is now. A block of several lines, a key with a modifier and any other key are the field's own.
 */
export function planPlainEditKey(state: PlainEditState, block: PlainEditBlock, input: PlainEditKeyInput): PlainEditKeyPlan {
	const native: PlainEditKeyPlan = { kind: "native" };
	if (block.multi || input.shiftKey || input.altKey || input.metaKey || input.ctrlKey) return native;
	const { value, selectionStart: start, selectionEnd: end } = input, collapsed = start === end;
	switch (input.key) {
		case "Enter": {
			const before = value.slice(0, Math.min(start, end)), after = value.slice(Math.max(start, end));
			return { kind: "move", change: planPlainEditWrite(block, `${before}\n${after}`), to: { offset: block.from + before.length + 1, caret: "at" } };
		}
		case "Backspace": {
			if (!collapsed || start !== 0) return native;
			const previous = block.startLine - 1;
			if (previous < 0 || isHidden(state, previous)) return { kind: "consume" };
			const before = resolvePlainEditBlock(state, previous);
			if (!before || before.multi) return { kind: "consume" };
			return { kind: "move", change: { from: before.from, to: block.to, insert: before.text + value }, to: { offset: before.from + before.text.length, caret: "at" } };
		}
		case "Delete": {
			if (!collapsed || start !== value.length) return native;
			const next = block.endLine + 1;
			if (next >= state.lineRanges.length || isHidden(state, next)) return { kind: "consume" };
			const after = resolvePlainEditBlock(state, next);
			if (!after || after.multi) return { kind: "consume" };
			return { kind: "move", change: { from: block.from, to: after.to, insert: value + after.text }, to: { offset: block.from + value.length, caret: "at" } };
		}
		case "ArrowLeft": case "ArrowRight": case "ArrowUp": case "ArrowDown": {
			if (!collapsed) return native;
			const direction = plainEditArrowDirection(input.mode, input.key, start === 0, start === value.length);
			if (!direction) return native;
			const target = plainEditNeighbor(state, block, direction);
			if (!target) return native;
			const change = planPlainEditWrite(block, value), delta = change ? value.length - (block.to - block.from) : 0;
			// (the target lies outside the block: its offsets move by what the write added or took away only where it is after the block)
			return direction === "prev"
				? { kind: "move", change, to: { offset: target.to, caret: "end" } }
				: { kind: "move", change, to: { offset: target.from + delta, caret: "start" } };
		}
		default: return native;
	}
}

/**
 * §4.2: whether the range the field was opened on is still the block it was: the text in it is what it was and it runs from the start of a line to the end of a line. `doc` is the note now, `range` the opened range
 * carried through the changes made since.
 */
export function plainEditTargetHolds(doc: PlainEditDocument, range: { readonly from: number; readonly to: number; readonly text: string }): boolean {
	if (range.from < 0 || range.to > doc.length || range.to < range.from) return false;
	if (doc.sliceString(range.from, range.to) !== range.text) return false;
	return (range.from === 0 || doc.sliceString(range.from - 1, range.from) === "\n") && (range.to === doc.length || doc.sliceString(range.to, range.to + 1) === "\n");
}
/** What the check reads of the note: CodeMirror's `Text` has both (reading a slice, not the whole note). */
export interface PlainEditDocument { readonly length: number; sliceString(from: number, to: number): string }
/** A string as a document, for the tests. */
export const plainEditDocumentOf = (text: string): PlainEditDocument => ({ length: text.length, sliceString: (from, to) => text.slice(from, to) });

/** The selection a field opened on `block` gets for the note's selection `[anchor, head]` (offsets of the note): the same place inside the field, kept inside it (the old writing mode's `getRangeFromSelection`). */
export function plainEditOpenSelection(block: Pick<PlainEditBlock, "from" | "to">, anchor: number, head: number): { readonly start: number; readonly end: number } {
	const length = block.to - block.from, clamp = (offset: number): number => Math.max(0, Math.min(offset - block.from, length));
	return { start: Math.min(clamp(anchor), clamp(head)), end: Math.max(clamp(anchor), clamp(head)) };
}

/** The caret a destination gives in the block it opens on (a caret at the start or the end of the field, or at an offset of the note). */
export function plainEditDestinationCaret(block: Pick<PlainEditBlock, "from" | "to">, destination: PlainEditDestination): number {
	if (destination.caret === "start") return 0;
	if (destination.caret === "end") return block.to - block.from;
	return Math.max(0, Math.min(destination.offset - block.from, block.to - block.from));
}
