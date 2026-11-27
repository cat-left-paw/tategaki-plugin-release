import type { PmModeDocumentState } from "../pm/document-state";
import { Fragment } from "../pm/prosemirror";
import type { BlockMapping } from "../source/source-map";
import type { SourceModelOptions } from "../source/source-model";
import type { DisplayExpectation } from "./display-signature";
import { applyCandidate, firstExact } from "./edit-check";
import { blocked, boundaryOnly, caretContext, deleteShown, editAt, editAtSource, emptyLine, newTransform, rangeBases, refusedRange, shownSpan, variants, type EditUserEvent, type Plan } from "./edit-plan";
import { resolveEditTarget, type EditContext } from "./edit-target";
import { contentEnd, contentStart, footnoteReferenceAt, graphemeAt, HIDDEN_LINE_KINDS, MARKER_KINDS, prefixEnd, sourceEndAt, sourceStartAt, textPositionAt, type TextPosition } from "./model-position";
import { afterJoinCaret, fenceRole, planRawEdit, RAW_NOTE, withRawReplace } from "./source-raw";
import type { EditIntent } from "./notation-inventory";
import type { SourceChange } from "./source-change";

export type DeleteKey = "Backspace" | "Delete";

/** `removes`: the old source the deletion means to remove (the notation check keeps everything else). */
function check(state: PmModeDocumentState, options: SourceModelOptions, bases: { changes: SourceChange[]; note: string }[], expected: DisplayExpectation, caret: number, userEvent: EditUserEvent, removes: { from: number; to: number }, withVariants = true, keepSeams = false): Plan {
	const intent: EditIntent = { ...removes, insert: false };
	const checked = firstExact(state, options, withVariants ? variants(state, bases) : bases, expected, intent, keepSeams);
	return checked ? editAt(checked, caret, userEvent) : blocked("structure");
}

/**
 * The deletion of the shown units `[pmFrom, pmTo)` of one line (a grapheme, a Ruby / TCY / math, a
 * footnote reference): `first` as given, then the edits a range over them would try (the marks of a
 * format or link they leave empty go with them, one edge of a hidden run at a time; M2-1 review S-2).
 */
function unitBases(state: PmModeDocumentState, first: SourceChange, pmFrom: number, pmTo: number, note: string): { changes: SourceChange[]; note: string }[] {
	return [...rangeBases(state, pmFrom, pmTo, "", note, "delete"), { changes: [first], note }];
}

/** A model document without block `index` (an empty line when it was the only one). */
function withoutBlock(state: PmModeDocumentState, index: number) {
	const children: import("../pm/prosemirror").PMNode[] = [];
	state.doc.forEach((child, _offset, i) => { if (i !== index) children.push(child); });
	if (!children.length) children.push(emptyLine());
	return state.doc.copy(Fragment.fromArray(children));
}
/** The source of a whole line with one of its line breaks (the following one, else the preceding one). */
function wholeLine(state: PmModeDocumentState, block: BlockMapping): SourceChange {
	return block.to < state.source.length ? { from: block.from, to: block.to + 1, insert: "" } : { from: Math.max(0, block.from - 1), to: block.to, insert: "" };
}
/** The model position of the caret after removing block `index` (the next line's start, else the previous line's end). */
function caretAfterRemoving(state: PmModeDocumentState, index: number): number {
	const map = state.sourceMap, start = map.pmFrom[index];
	const next = state.doc.childCount > index + 1 ? state.doc.child(index + 1) : null;
	if (next) return next.type.name === "line" ? start + 1 : start;
	if (index === 0) return 1;
	const previous = state.doc.child(index - 1);
	return previous.type.name === "line" ? start - 1 : start;
}

/** Delete one block (a horizontal rule) and keep the caret where it shows. */
function deleteBlock(ctx: EditContext, index: number, userEvent: EditUserEvent, caretAfter: number): Plan {
	const { state, options } = ctx, block = state.sourceMap.blockAtPm(state.sourceMap.pmFrom[index]);
	return check(state, options, [{ changes: [wholeLine(state, block)], note: "delete-line" }], { doc: withoutBlock(state, index) }, caretAfter, userEvent, block, false);
}

/**
 * Backspace / Delete (M2 design §5.2, D12, D28, D30): one grapheme, one Ruby / TCY / inline math
 * notation, a line's marker, a line break, a horizontal rule, or the selected range. Every plan is
 * checked to display the intended result (§5.4), or blocked.
 */
/**
 * 1.5.0 A2 (D-A2-1): the deletion as every operation asks for it: the earlier way (`planDeletionChecked`), and where it refuses a range with `structure` (a range over a horizontal rule, a fence, a part, inline
 * math, folded lines, a heading's hidden closing `##`; the whole note), the plain replacement of the selection's source range by nothing (`source-raw.ts`, one change, one Undo). A caret, and a refusal
 * that protects what the display does not show (D-A2-4), are the earlier way's.
 */
export function planDeletion(ctx: EditContext, key: DeleteKey): Plan {
	return withRawReplace(ctx, planDeletionChecked(ctx, key), "", key === "Backspace" ? "delete.backward" : "delete.forward", "delete");
}

/** `keepSeams`: a range removed as the first step of its Enter (`firstExact`). The steps of a commit, an Enter or a paste over a range are this one (the plain replacement is the whole operation's). */
export function planDeletionChecked(ctx: EditContext, key: DeleteKey, keepSeams = false): Plan {
	const { state, options } = ctx, backward = key === "Backspace";
	const userEvent: EditUserEvent = backward ? "delete.backward" : "delete.forward";
	const target = resolveEditTarget(ctx);
	if (target.kind === "blocked") return blocked(target.reason);

	if (target.kind === "all") {
		const keep = target.from > 0 ? [state.doc.child(0)] : [emptyLine()];
		const doc = state.doc.copy(Fragment.fromArray(keep));
		const change: SourceChange = target.from > 0 ? { from: Math.max(0, target.srcFrom - 1), to: state.source.length, insert: "" } : { from: 0, to: state.source.length, insert: "" };
		if (change.from >= change.to) return { kind: "noop", reason: "empty" };
		return check(state, options, [{ changes: [change], note: "all" }], { doc }, target.from > 0 ? doc.content.size : 1, userEvent, change, false);
	}
	if (target.kind === "block") return deleteBlock(ctx, target.index, userEvent, caretAfterRemoving(state, target.index));
	// Only the end of a shown line before a horizontal rule or fence: as Delete there (D28; M2-1 review 6
	// S-O). From a hidden line itself (`---` to a fence) it is a range (the two lines join).
	if (target.kind === "range" && boundaryOnly(state, target.from, target.to) && !HIDDEN_LINE_KINDS.has(String(state.doc.resolve(target.from).parent.attrs.kind))) {
		// (1.5.0 A2: the gate lets such a range reach here; the write is the Delete's, and it is labelled by the key that was pressed: a Backspace over it is `delete.backward`.)
		const written = planDeletionChecked(caretContext(ctx, target.from), "Delete");
		return written.kind === "edit" ? { ...written, userEvent } : written;
	}
	if (target.kind === "range") {
		const refused = refusedRange(state, target.from, target.to);
		if (refused) return blocked(refused);
		const $from = state.doc.resolve(target.from), $to = state.doc.resolve(target.to);
		const tr = deleteShown(newTransform(state), target.from, target.to);
		const bases = rangeBases(state, target.from, target.to, "", "range", "delete");
		// A range that ends at block boundaries (whole blocks) takes one line break with it.
		const atBoundary = $from.parent === state.doc || $to.parent === state.doc;
		if (atBoundary) for (const base of [...bases]) {
			if (base.changes.length !== 1) continue;
			const only = base.changes[0];
			if (only.to < state.source.length && state.source[only.to] === "\n") bases.push({ changes: [{ ...only, to: only.to + 1 }], note: `${base.note}+line-break` });
			else if (only.from > 0 && state.source[only.from - 1] === "\n") bases.push({ changes: [{ ...only, from: only.from - 1 }], note: `${base.note}+line-break` });
		}
		return check(state, options, bases, { doc: tr.doc }, target.from, userEvent, shownSpan(state, target.from, target.to), true, keepSeams);
	}

	let position = textPositionAt(state, target.pos);
	if (!position) return blocked("gap");
	const { container } = position;
	let pos = target.pos;

	// Inside a Ruby or TCY (D30, D13; as in Nyoze, decided 2026-10-23): the inner start (Backspace) /
	// end (Delete) is outside; from anywhere else the whole notation goes (a Ruby's base is not
	// deleted one grapheme at a time, a TCY is one unit).
	if (container) {
		if (backward ? pos === container.pmFrom + 1 : pos === container.pmTo - 1) {
			pos = backward ? container.pmFrom : container.pmTo;
			position = { ...position, pos, container: null };
		} else return deleteInline(ctx, position, container.pmFrom, userEvent);
	}
	const $pos = state.doc.resolve(pos);
	const neighbor = backward ? $pos.nodeBefore : $pos.nodeAfter;
	if (neighbor && !neighbor.isText) return deleteInline(ctx, position, backward ? pos - neighbor.nodeSize : pos, userEvent);
	if (neighbor) return deleteGrapheme(ctx, position, pos, backward, userEvent);
	return backward ? deleteAtLineStart(ctx, position, userEvent) : deleteAtLineEnd(ctx, position, userEvent);
}

function deleteGrapheme(ctx: EditContext, position: TextPosition, pos: number, backward: boolean, userEvent: EditUserEvent): Plan {
	const { state, options } = ctx, { block, container } = position;
	const parent = container ? state.doc.resolve(container.pmFrom + 1).parent : position.line;
	const start = container ? container.pmFrom + 1 : contentStart(block);
	const range = graphemeAt(parent, start, pos, backward);
	if (!range) return blocked("structure");
	// A footnote reference shows a number, not its id: it goes whole (M2-1 review B3).
	const reference = footnoteReferenceAt(state, block, range.from);
	if (reference) {
		const tr = newTransform(state).delete(reference.pmFrom, reference.pmTo);
		const whole = { from: reference.from, to: reference.to, insert: "" };
		return check(state, options, [{ changes: [whole], note: "footnote-reference" }, ...unitBases(state, whole, reference.pmFrom, reference.pmTo, "footnote-reference")], { doc: tr.doc }, reference.pmFrom, userEvent, whole);
	}
	const change = { from: sourceStartAt(block, range.from), to: sourceEndAt(block, range.to), insert: "" };
	if (change.from >= change.to) return blocked("structure");
	const tr = newTransform(state).delete(range.from, range.to);
	const plan = check(state, options, unitBases(state, change, range.from, range.to, "grapheme"), { doc: tr.doc }, range.from, userEvent, change);
	// D-A2-7: a character of a code line is removed as it is (a code line has no hidden mark: its source is what it shows)
	return plan.kind === "blocked" && plan.reason === "structure" && String(position.line.attrs.kind) === "code" ? planRawEdit(ctx, change.from, change.to, "", userEvent, "code-grapheme") : plan;
}

function deleteInline(ctx: EditContext, position: TextPosition, at: number, userEvent: EditUserEvent): Plan {
	const { state, options } = ctx, { block } = position;
	const inline = block.inlines.find(item => item.pmFrom === at);
	if (!inline) return blocked("structure");
	const tr = newTransform(state).delete(inline.pmFrom, inline.pmTo);
	const whole = { from: inline.from, to: inline.to, insert: "" };
	return check(state, options, unitBases(state, whole, inline.pmFrom, inline.pmTo, inline.kind), { doc: tr.doc }, inline.pmFrom, userEvent, whole);
}

function lineKind(state: PmModeDocumentState, index: number): string | null {
	const node = state.doc.child(index);
	return node.type.name === "line" ? String(node.attrs.kind) : null;
}

export { fenceRole };

/**
 * D-A2-5: the line break between a line and the block before or after it taken away, so that the two lines are one (a plain edit, as the current writing mode's Backspace and Delete: nothing is compared with the
 * display). `removed` is the line break `[from, to)`, `caret` the source offset the caret goes to (where the lines meet). The joins that put a shown character where the display cannot show it stay refused
 * (`atom-neighbor`), and are decided by the caller (`refusedJoin`).
 */
function joinAcross(ctx: EditContext, removed: { from: number; to: number }, caret: number, userEvent: EditUserEvent): Plan {
	if (removed.from >= removed.to) return blocked("atom-neighbor");
	const { state, options } = ctx, source = state.source.slice(0, removed.from) + state.source.slice(removed.to);
	const checked = applyCandidate(state, options, { changes: [{ ...removed, insert: "" }], note: `${RAW_NOTE}-join` }, source);
	return editAtSource(checked, afterJoinCaret(checked.after, caret), userEvent);
}

/**
 * D-A2-5: the joins that stay refused (the shown character would go into source that is not shown, or the part around it would be broken): (a) the line after the frontmatter (its closing `---` would go); (b) the
 * first line of a code block (its text would be the fence's info string) and the Delete of an opening fence line (the next line's text would be); (c) a folded section on either side (the text would go into it);
 * (d) a line that shows text joined to a table or a math block, either way (Backspace on the line after it, Delete at the end of the line before it): the text would go into the part's own source (a table's extra
 * cell, a math block's source or its closing `$$`), where it is not shown, or would break the block. A fixed rule, not the number of characters that would show after the join: what a part shows of its own
 * source is not in the display model (the text of a table cell, of a math block), so the count cannot be read from it. A line with no text joins either way; a callout and a definition list show what is put on them.
 */
function refusedJoin(state: PmModeDocumentState, from: number, _toward: "before" | "after", textLine: boolean): boolean {
	const map = state.sourceMap, block = map.blockAtPm(map.pmFrom[from]);
	if (block.type === "frontmatter" || block.type === "collapsedGap") return true;
	if (block.type === "widget") return textLine && (block.kind === "table" || block.kind === "math");
	return false;
}

/** The caret is on a line shown without text (a fence): Backspace joins it to the line before, Delete to the line after (D-A2-5). */
function deleteOnFence(ctx: EditContext, position: TextPosition, backward: boolean, userEvent: EditUserEvent): Plan {
	const { state } = ctx, map = state.sourceMap, { block, blockIndex } = position;
	if (backward) {
		if (blockIndex === 0) return { kind: "noop", reason: "document-start" };
		const previousKind = lineKind(state, blockIndex - 1);
		if (previousKind === "hr") return deleteBlock(ctx, blockIndex - 1, userEvent, position.pos - state.doc.child(blockIndex - 1).nodeSize);
		if (refusedJoin(state, blockIndex - 1, "before", false)) return blocked("atom-neighbor");
		const previous = map.blockAtPm(map.pmFrom[blockIndex - 1]);
		return joinAcross(ctx, { from: previous.to, to: block.from }, previous.to, userEvent);
	}
	if (blockIndex === state.doc.childCount - 1) return { kind: "noop", reason: "document-end" };
	// (b): the text of the next line would be the opening fence's info string
	if (fenceRole(state, block.startLine) === "open") return blocked("atom-neighbor");
	const nextKind = lineKind(state, blockIndex + 1);
	if (nextKind === "hr") return deleteBlock(ctx, blockIndex + 1, userEvent, position.pos);
	if (refusedJoin(state, blockIndex + 1, "after", false)) return blocked("atom-neighbor");
	const next = map.blockAtPm(map.pmFrom[blockIndex + 1]);
	return joinAcross(ctx, { from: block.to, to: next.from }, block.to, userEvent);
}

function deleteAtLineStart(ctx: EditContext, position: TextPosition, userEvent: EditUserEvent): Plan {
	const { state, options } = ctx, map = state.sourceMap, { block, blockIndex } = position;
	const kind = String(position.line.attrs.kind);
	if (kind === "hr") return deleteBlock(ctx, blockIndex, userEvent, caretAfterRemoving(state, blockIndex));
	// D-A2-5: on a fence line, the line break before it goes
	if (HIDDEN_LINE_KINDS.has(kind)) return deleteOnFence(ctx, position, true, userEvent);
	if (MARKER_KINDS.has(kind)) {
		// D12: the marker goes; the line becomes a plain line with the same text.
		const end = prefixEnd(block);
		if (end > block.from) {
			const tr = newTransform(state).setNodeMarkup(block.pmFrom, undefined, { kind: "normal", classes: [], dataset: {}, styleVars: {} });
			return check(state, options, [{ changes: [{ from: block.from, to: end, insert: "" }], note: "marker" }], { doc: tr.doc }, position.pos, userEvent, { from: block.from, to: end });
		}
	}
	if (blockIndex === 0) return { kind: "noop", reason: "document-start" };
	const previousKind = lineKind(state, blockIndex - 1);
	if (previousKind === "hr") return deleteBlock(ctx, blockIndex - 1, userEvent, position.pos - state.doc.child(blockIndex - 1).nodeSize);
	if (previousKind === null || HIDDEN_LINE_KINDS.has(previousKind)) {
		// D-A2-5: next to a part or a fence the line break goes (the lines become one), except where a shown character would go into source that is not shown. (b) the first line of a code block (the line
		// before it is the opening fence); (a), (c), (d) by `refusedJoin`.
		if (previousKind === "code-fence" && fenceRole(state, map.blockAtPm(map.pmFrom[blockIndex - 1]).startLine) === "open" && kind === "code") return blocked("atom-neighbor");
		if (refusedJoin(state, blockIndex - 1, "before", contentEnd(block) > contentStart(block))) return blocked("atom-neighbor");
		const previous = map.blockAtPm(map.pmFrom[blockIndex - 1]);
		return joinAcross(ctx, { from: previous.to, to: block.from }, previous.to, userEvent);
	}
	// Join with the previous line (D12: a line without a marker).
	const previous = map.blockAtPm(map.pmFrom[blockIndex - 1]);
	const tr = newTransform(state).join(block.pmFrom);
	const joined = check(state, options, [{ changes: [{ from: previous.to, to: block.from, insert: "" }], note: "join" }], { doc: tr.doc }, contentEnd(previous), userEvent, { from: previous.to, to: block.from });
	// D-A2-7: two lines of code join as they are
	return joined.kind === "blocked" && joined.reason === "structure" && kind === "code" && previousKind === "code" ? joinAcross(ctx, { from: previous.to, to: block.from }, previous.to, userEvent) : joined;
}

function deleteAtLineEnd(ctx: EditContext, position: TextPosition, userEvent: EditUserEvent): Plan {
	const { state, options } = ctx, map = state.sourceMap, { block, blockIndex } = position;
	const kind = String(position.line.attrs.kind);
	if (kind === "hr") return deleteBlock(ctx, blockIndex, userEvent, caretAfterRemoving(state, blockIndex));
	// D-A2-5: on a fence line, the line break after it goes (on an opening fence's line it does not: (b))
	if (HIDDEN_LINE_KINDS.has(kind)) return deleteOnFence(ctx, position, false, userEvent);
	if (blockIndex === state.doc.childCount - 1) return { kind: "noop", reason: "document-end" };
	const nextKind = lineKind(state, blockIndex + 1);
	if (nextKind === "hr") return deleteBlock(ctx, blockIndex + 1, userEvent, position.pos);
	if (nextKind === null || HIDDEN_LINE_KINDS.has(nextKind)) {
		// D-A2-5: next to a part or a fence the line break goes; (c) a folded section stays refused (`refusedJoin`)
		if (refusedJoin(state, blockIndex + 1, "after", contentEnd(block) > contentStart(block))) return blocked("atom-neighbor");
		const next = map.blockAtPm(map.pmFrom[blockIndex + 1]);
		return joinAcross(ctx, { from: block.to, to: next.from }, block.to, userEvent);
	}
	// Join with the next line; its marker goes (§5.2), its text follows.
	const next = map.blockAtPm(map.pmFrom[blockIndex + 1]);
	const to = MARKER_KINDS.has(nextKind) ? prefixEnd(next) : next.from;
	const tr = newTransform(state).join(next.pmFrom);
	const joined = check(state, options, [{ changes: [{ from: block.to, to, insert: "" }], note: "join" }], { doc: tr.doc }, position.pos, userEvent, { from: block.to, to });
	// D-A2-7: two lines of code join as they are
	return joined.kind === "blocked" && joined.reason === "structure" && kind === "code" && nextKind === "code" ? joinAcross(ctx, { from: block.to, to: next.from }, block.to, userEvent) : joined;
}
