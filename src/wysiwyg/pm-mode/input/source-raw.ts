import type { PmModeDocumentState } from "../pm/document-state";
import { applyCandidate } from "./edit-check";
import { editAtSource, refusedRange, type EditUserEvent, type Plan, type PlannedEdit } from "./edit-plan";
import { resolveEditTarget, type EditContext } from "./edit-target";
import { HIDDEN_LINE_KINDS, prefixEnd, textPositionAt } from "./model-position";
import { lineNotations } from "./notation-inventory";
import type { SourceChange } from "./source-change";

/**
 * 1.5.0 A2 (D-A2-1, D-A2-2). New. The plain replacement: what a range edit writes when the way of the earlier stages refuses it (`structure`), as the current writing mode writes a replaced selection: the source range of
 * the selection `[srcFrom, srcTo)` is replaced by the text in ONE change (one CodeMirror transaction, one Undo), and nothing is read of the display. The structure it makes (a fence taken away and the lines after it
 * become code, a `**` left with no partner) is accepted; Undo takes it back.
 *
 * Used where the earlier way refuses a range with `structure` (never where it writes: `a**b**c`, `b` removed, is `ac`, as before), for the deletion (Backspace, Delete, the cut), the typed or confirmed text,
 * the Enter and the paste. It is not used for a refusal that protects what the display does not show (D-A2-4): a range put from outside that ends inside an atom, a Ruby's base or one grapheme (the target's
 * own `blocked`), or inside a TCY (`refusedRange` "kept"), nor for a caret (D-A2-7 and D-A2-9 have their own entries below).
 *
 * What is checked of a plain replacement is three things (D-A2-2): the change is the selection's range and the text; nothing outside the range changed; Undo (CodeMirror's) takes it back in one step (the tests).
 * The first two hold by construction (`rawReplaceHolds` states them for the tests).
 */

/** The notes of the plans written here all start with this (the tests tell the plain replacements by it). */
export const RAW_NOTE = "raw";

/**
 * D-A2-5 (b): whether the fence line at line `lineIndex` opens its code block (the first fence of the block, or every second after it: two blocks may follow each other) or closes it. An unclosed block has only its
 * opening fence.
 */
export function fenceRole(state: PmModeDocumentState, lineIndex: number): "open" | "close" {
	const kinds = state.lineModel.lineBlockKinds as readonly string[];
	let fences = 0;
	for (let j = lineIndex - 1; j >= 0 && (kinds[j] === "code" || kinds[j] === "code-fence"); j--) if (kinds[j] === "code-fence") fences++;
	return fences % 2 === 0 ? "open" : "close";
}

/**
 * The source range a plain replacement takes for the selection, or null where it is none (a caret, a block chosen whole, a refusal that stays: D-A2-4). `insert` is what the range is replaced by (it matters for D-A2-11).
 *
 * Two more places where there is none (round 1; the one refusal each, `structure`, as the earlier way's):
 *  - D-A2-11: a range that starts on an opening fence's line (the display shows it as an empty line, and puts a position in it at the end of the fence's source). The text after the range, and the text put in, would join
 *    the fence line and become its info string (not shown), so the code after it would be lost to the eye. A range from the start of the fence line takes the whole fence and is written; one from a closing fence's or a
 *    horizontal rule's line has its text shown, as before.
 *  - D-A2-13: a range put from outside that starts exactly at the end of a part, the frontmatter or a folded section's source (before its line break). The display puts its own selection at the next line's start, so it
 *    never starts there; the replacement would take the line break, and the text after it would join the closing `---` or `$$`. Decided here, not in the gate: the earlier way's own writes of such a range stay as they were.
 */
export function rawRangeOf(ctx: EditContext, insert = ""): { readonly from: number; readonly to: number } | null {
	const target = resolveEditTarget(ctx);
	if (target.kind === "range") {
		if (refusedRange(ctx.state, target.from, target.to, "kept")) return null;
		const state = ctx.state, block = state.sourceMap.blockAtSource(target.srcFrom);
		if (block.type !== "line" && target.srcFrom === block.to) return null;
		if (block.type === "line" && block.kind === "code-fence" && target.srcFrom > block.from && fenceRole(state, block.startLine) === "open") {
			const lineEnd = state.source.indexOf("\n", target.srcTo), rest = state.source.slice(target.srcTo, lineEnd < 0 ? state.source.length : lineEnd);
			if (insert !== "" || rest !== "") return null;
		}
		return { from: target.srcFrom, to: target.srcTo };
	}
	// The whole note: the text after the frontmatter (D15)
	if (target.kind === "all") return target.srcFrom < ctx.state.source.length ? { from: target.srcFrom, to: ctx.state.source.length } : null;
	return null;
}

/**
 * D-A2-7: the source offset of the caret when it is in a code line (a line of a code block, not a fence), else null. Typing, a paste and an Enter there that the earlier way refuses are written as they are.
 */
export function codeLineCaret(ctx: EditContext): number | null {
	const target = resolveEditTarget(ctx);
	if (target.kind !== "caret") return null;
	const position = textPositionAt(ctx.state, target.pos);
	return position && String(position.line.attrs.kind) === "code" ? ctx.state.sourceMap.pmToSource(target.pos) : null;
}

/**
 * D-A2-16: the caret of a join (the plain edit that takes a line break away), `caret` being the source offset where the lines meet. When the lines met in a part (a callout, a table, a math block: the text joined
 * the part's source, or an empty line before it became its first line), that offset is in the part's source, which the display does not place a caret in: the next typed character would be refused (the gate) and
 * a Backspace would be `gap`. The caret goes to a place where the display puts one and where typing and a Backspace work, a line that shows text next to the part: when the join was at the part's start (the empty
 * line before it went) the end of the nearest one before it, else the one after; when it was inside or at the end of it (a line was joined to its end) the start of the next one, else the end of the nearest one
 * before it. A note of parts only has none: the end of the part's source. (The gap after a part takes no typing: the gate refuses a caret that is not in a line.)
 */
export function afterJoinCaret(after: PmModeDocumentState, caret: number): number {
	const map = after.sourceMap, block = map.blockAtSource(caret);
	if (block.type !== "widget") return caret;
	const index = map.blockIndexAtSource(caret), shown = (i: number) => { const b = i >= 0 && i < after.blocks.length ? map.blockAtSource(map.srcFrom[i]) : null; return b && b.type === "line" && !HIDDEN_LINE_KINDS.has(b.kind) ? b : null; };
	const next = (): number | null => shown(index + 1)?.from ?? null;
	const before = (): number | null => { for (let i = index - 1; i >= 0; i--) { const b = shown(i); if (b) return b.to; } return null; };
	return (caret <= block.from ? before() ?? next() : next() ?? before()) ?? block.to;
}

/** `[from, to)` of the note replaced by `insert`, the caret after it. The display state is read again from the new source only (no comparison with what it shows). */
export function planRawEdit(ctx: EditContext, from: number, to: number, insert: string, userEvent: EditUserEvent, note: string): PlannedEdit {
	const change: SourceChange = { from, to, insert };
	const source = ctx.state.source.slice(0, from) + insert + ctx.state.source.slice(to);
	const checked = applyCandidate(ctx.state, ctx.options, { changes: [change], note: `${RAW_NOTE}-${note}` }, source);
	return editAtSource(checked, from + insert.length, userEvent);
}

/**
 * The plain replacement of the selection's range by `insert`, or null where the selection has none (`rawRangeOf`).
 */
export function planRawReplace(ctx: EditContext, insert: string, userEvent: EditUserEvent, note: string): PlannedEdit | null {
	const range = rawRangeOf(ctx, insert);
	return range ? planRawEdit(ctx, range.from, range.to, insert, userEvent, note) : null;
}

/**
 * D-A2-1: the plan the earlier way gave, or, when that is `structure` and the selection is a range (or all of the note) that a plain replacement may take, the plain replacement of it by `insert`.
 * Any other plan (a write, a noop, another refusal) stays as it is.
 */
export function withRawReplace(ctx: EditContext, plan: Plan, insert: string, userEvent: EditUserEvent, note: string): Plan {
	if (plan.kind !== "blocked" || plan.reason !== "structure") return plan;
	return planRawReplace(ctx, insert, userEvent, note) ?? plan;
}

/**
 * D-A2-2 for the tests: the plan writes one change, which is the range and the text; the source outside the range is the old one. (Undo's one step is CodeMirror's: the browser tests.)
 */
export function rawReplaceHolds(state: PmModeDocumentState, plan: PlannedEdit, from: number, to: number, insert: string): boolean {
	const [change, ...rest] = plan.changes;
	if (!change || rest.length || change.from !== from || change.to !== to || change.insert !== insert) return false;
	const source = plan.checked.source;
	return source.slice(0, from) === state.source.slice(0, from) && source.slice(from + insert.length) === state.source.slice(to);
}

/** What a deletion took away that the display did not show as text (D-A2-6): the lines of the folded sections, and the notations that show nothing. */
export interface DeletedDisplay { readonly foldedLines: number; readonly silentNotations: number }

/**
 * J26: the notations of a line that show nothing (an image without alt text `![](u)`, a link without text `[](u)`, a wikilink or embed with an empty alias `[[t|]]`, a reference link without text `[][r]`) lying
 * wholly in source `[from, to]`, as their source: no character of one is in the display, so a range painted over it shows nothing of it. An embed can leave only its literal `!` marker; that does not paint its alias.
 */
export function silentNotationSources(state: PmModeDocumentState, from: number, to: number): string[] {
	const map = state.sourceMap, source = state.source, out: string[] = [];
	if (from >= to) return out;
	for (let index = map.blockIndexAtSource(from); index <= map.blockIndexAtSource(Math.min(to, source.length)); index++) {
		const block = map.blockAtSource(map.srcFrom[index]);
		if (block.type !== "line") continue;
		// A reference link's label is taken as defined: with no text it shows nothing either way.
		// (the line's marker is no notation: a task's `[ ]` reads as a link with no text, and is removed as the marker, D12)
		const marker = prefixEnd(block);
		for (const element of lineNotations(source.slice(block.from, block.to), block.from, () => true)) {
			if (element.from < from || element.to > to || element.from < marker) continue;
			const textStart = element.kind === "embed" ? element.from + 1 : element.from;
			if (!block.runs.some(run => run.to > run.from && run.from < element.to && run.to > textStart)) out.push(source.slice(element.from, element.to));
		}
	}
	return out;
}
export function silentNotationsIn(state: PmModeDocumentState, from: number, to: number): number { return silentNotationSources(state, from, to).length; }

/**
 * D-A2-6: what the changes of a write take away that was not shown: the folded sections whose whole source lies in a replaced range (their lines, summed), and the notations that show nothing in a replaced
 * range. Read from the state the write was planned on and the changes, so it is the same for a write of the earlier way and a plain replacement. What the replacement puts back is not counted (a plan of two
 * steps makes one change from the first difference to the last, which may hold a notation or a folded section again: the text of it is found in the inserted text and is taken away from it). Nothing for a write
 * that removes neither.
 */
export function deletedDisplay(state: PmModeDocumentState, changes: readonly SourceChange[]): DeletedDisplay {
	let foldedLines = 0, silentNotations = 0;
	for (const change of changes) {
		if (change.from >= change.to) continue;
		let put = change.insert;
		// An embed's literal `!` is a shown character (it is cut as one); what stays of the notation is its destination, kept: `![[t|]]` and `[[t|]]` are the same notation here.
		const gone = (text: string): boolean => {
			for (const form of text.startsWith("![[") ? [text, text.slice(1)] : [text]) {
				const at = put.indexOf(form);
				if (at < 0) continue;
				put = put.slice(0, at) + put.slice(at + form.length);
				return false;
			}
			return true;
		};
		for (const block of blocksBetween(state, change.from, change.to)) {
			if (block.type === "collapsedGap" && block.from >= change.from && block.to <= change.to && gone(block.markdown)) foldedLines += block.endLine - block.startLine + 1;
		}
		for (const text of silentNotationSources(state, change.from, change.to)) if (gone(text)) silentNotations++;
	}
	return { foldedLines, silentNotations };
}

/** The blocks whose source starts inside `[from, to)`. */
function blocksBetween(state: PmModeDocumentState, from: number, to: number) {
	const map = state.sourceMap, out = [];
	for (let index = map.blockIndexAtSource(from); index < state.blocks.length && map.srcFrom[index] < to; index++) out.push(map.blockAtSource(map.srcFrom[index]));
	return out;
}
