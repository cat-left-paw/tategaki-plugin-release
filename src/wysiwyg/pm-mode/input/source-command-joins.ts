import type { PmModeDocumentState } from "../pm/document-state";
import { htmlBlockLines } from "./source-command-inline";

/**
 * 1.5.0 A1c, A1d (R2, R6; not in Nyoze): what Markdown reads from a line that the display model does not. The block commands, the ruby, tate-chu-yoko, link and clearing commands write the lines they touch and
 * the display check (D-A1-3) reads the new source with the model; where the model and CommonMark (which Obsidian reads) differ, a command can make the line below it, which it did not touch, read another way:
 *  - `setext`: a plain line of text with a `---` or `===` line right under it is a heading of Markdown (the model reads two lines, a rule under a text, which is what is shown): taking a heading, a list item, a quote or
 *    a code block off the line above a `---` makes that pair
 *  - `html-start`: a line that starts an HTML block makes the lines after it (to a blank line) raw HTML in Markdown (the model shows their marks)
 *  - `callout-join`: a quote line right above `> [!note]` is one quote with it, which no longer starts with `[!`
 * A command writes none of these when it makes one that the note did not have (the pairs and the lines are counted by their text before and after, so a pair the note already had is not new, and the same
 * text where it did not stand is). Pure; it reads two states of one note.
 */
export type JoinRefusal = "setext" | "html-start" | "callout-join";

/**
 * A setext underline: `=`s, or two or more `-`s. A single `-` is one too in CommonMark, but it is also the empty item a list command makes on an empty line (`あ` and the empty line under it, the person types the
 * item next, and with a text it is a list item whatever is above): it is not counted, or the bulleted list could not be started on a line right under a text.
 */
const UNDERLINE = /^ {0,3}(?:=+|-{2,})[ \t]*$/, CALLOUT_OPEN = /^[ \t]{0,3}>[ \t]*\[!/, QUOTE = /^[ \t]{0,3}>/;
/** The kinds a line under a paragraph's line can have and still be a setext underline in Markdown (a `---` is a rule to the model; `-` and `===` are plain lines). */
const UNDERLINE_KINDS: ReadonlySet<string> = new Set(["normal", "hr", "list"]);
/** The kinds of line whose paragraph a plain line under it goes on with. */
const CONTAINER_KINDS: ReadonlySet<string> = new Set(["list", "task", "olist", "blockquote"]);

function count(map: Map<string, number>, key: string): void { map.set(key, (map.get(key) ?? 0) + 1); }
/** Whether `now` has an entry that is more often in it than in `was`. */
function grew(now: ReadonlyMap<string, number>, was: ReadonlyMap<string, number>): boolean {
	for (const [key, n] of now) if (n > (was.get(key) ?? 0)) return true;
	return false;
}

/**
 * The kind the display gives line `i` (a plain line is `normal`; a part and the frontmatter have none: ""). The line model's own kind of a quote or an item is `normal` too, so the display's block is asked; a line in
 * a folded section has no block of its own in the display (a gap), so it is read from the model's kind and its first characters: a fold does not change what Markdown reads (a command that opens one must not find
 * the joins new that were there under it).
 */
function shownKind(state: PmModeDocumentState, i: number): string {
	const block = state.sourceMap.blockAtSource(state.lineRanges[i].from);
	if (block.type === "line") return block.kind;
	if (block.type !== "collapsedGap") return "";
	const kind = state.lineModel.lineBlockKinds[i] ?? "normal";
	if (kind !== "normal") return kind;
	const text = state.lines[i] ?? "";
	if (/^ {0,3}>/.test(text)) return "blockquote";
	if (/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]/.test(text)) return "task";
	if (/^[ \t]*[-*+][ \t]/.test(text)) return "list";
	if (/^[ \t]*\d{1,9}[.)][ \t]/.test(text)) return "olist";
	return /^ {0,3}#{1,6}(?:[ \t]|$)/.test(text) ? "heading" : "normal";
}

/** What Markdown joins in a note: the lines (by index) that are the underline of a setext heading, the lines that are a quote right above a callout's first line, the lines of HTML blocks. */
interface Joins { readonly setext: Set<number>; readonly callout: Set<number>; readonly html: ReadonlySet<number> }
function joinsOf(state: PmModeDocumentState): Joins {
	const lines = state.lines, setext = new Set<number>(), callout = new Set<number>();
	let html: ReadonlySet<number> | null = null;
	for (let i = 0; i + 1 < lines.length; i++) {
		const above = lines[i] ?? "", below = lines[i + 1] ?? "";
		if (CALLOUT_OPEN.test(below) && QUOTE.test(above) && shownKind(state, i) === "blockquote") callout.add(i);
		if (!UNDERLINE.test(below) || above.trim() === "") continue;
		if (shownKind(state, i) !== "normal" || !UNDERLINE_KINDS.has(shownKind(state, i + 1))) continue;
		// a plain line right under an item or a quote is the rest of its paragraph (a lazy continuation), which a `---` cannot underline: it ends the list or the quote
		if (i > 0 && CONTAINER_KINDS.has(shownKind(state, i - 1))) continue;
		html ??= htmlBlockLines(state, 0, lines.length - 1);
		if (html.has(i) || html.has(i + 1)) continue;
		setext.add(i + 1);
	}
	return { setext, callout, html: state.source.includes("<") ? htmlBlockLines(state, 0, lines.length - 1) : new Set<number>() };
}

/** Whether a command that kept the lines in place (it changed their text only) made a join the note had not: one at a line that had none. */
function newByIndex(now: ReadonlySet<number>, was: ReadonlySet<number>): boolean {
	for (const i of now) if (!was.has(i)) return true;
	return false;
}
/** The same where the lines moved (a fence or a rule was put or taken): the joins are counted by their texts, a line and the one above it. */
function textKeys(state: PmModeDocumentState, lines: ReadonlySet<number>, withAbove: boolean): Map<string, number> {
	const out = new Map<string, number>();
	for (const i of lines) count(out, withAbove ? `${state.lines[i - 1] ?? ""}\n${state.lines[i] ?? ""}` : state.lines[i] ?? "");
	return out;
}

/** What the note `after` (a command's new source) reads another way than the note `before`, or null. */
export function joinRefusal(before: PmModeDocumentState, after: PmModeDocumentState): JoinRefusal | null {
	const was = joinsOf(before), now = joinsOf(after);
	if (before.lines.length === after.lines.length) {
		if (newByIndex(now.setext, was.setext)) return "setext";
		if (newByIndex(now.html, was.html)) return "html-start";
		if (newByIndex(now.callout, was.callout)) return "callout-join";
		return null;
	}
	if (grew(textKeys(after, now.setext, true), textKeys(before, was.setext, true))) return "setext";
	if (grew(textKeys(after, now.html, false), textKeys(before, was.html, false))) return "html-start";
	if (grew(textKeys(after, new Set([...now.callout].map(i => i + 1)), true), textKeys(before, new Set([...was.callout].map(i => i + 1)), true))) return "callout-join";
	return null;
}

// ------------------------------------------------------------------------------------------------------------------------------ R15: the line a block command puts between what it wrote and what would go on with it
/**
 * 1.5.0 A1c round 1b (R15; A1CD-REVIEW-1 §4.6): a block command writes whole lines; where the lines it wrote (a run of lines, the "cluster") and the line above or below them would be read by Markdown (CommonMark)
 * as one paragraph — a plain line under an item's or a quote's paragraph (a lazy continuation), a quote line that is shallower than the paragraph above it or deeper than the plain line below it, an item under a
 * paragraph that a number other than 1 cannot interrupt — and the note did not have that join before, one line is put between them: the quote's `>` marks of the shallower of the two lines (`>`, `> >`), or an empty line
 * outside a quote. Nothing is said, and one Undo takes it back. The lines are read by their kind in the display and their first characters, never by reading the note as Markdown whole. What does not count: plain lines
 * under plain lines (the display shows them as lines, and the author writes a paragraph on each), a line indented into the item above it, lines inside the cluster, joins the note had, a table's rows.
 */
export interface Shape {
	/** `text`: a line with text that is no item and no heading; `item`: a list item with text; `blank`: nothing on it (a quote's `>` too); `other`: a heading, a fence, a rule, a part, an empty item. */
	readonly role: "text" | "item" | "blank" | "other";
	/** The quote depth (the `>` marks at its start). */
	readonly depth: number;
	/** The blanks before the text (after the quote's marks). */
	readonly indent: number;
	/** Where an item's text starts (the column a continuation must be indented to); -1 for a line that is no item. */
	readonly col: number;
	/** An ordered item whose number is not 1 (it cannot interrupt a paragraph). */
	readonly olistN: boolean;
}
const OTHER: Shape = { role: "other", depth: 0, indent: 0, col: -1, olistN: false };

/** What a line is, from the kind the display gives it (`shownKind`) and its text. */
export function shapeOf(kind: string, text: string): Shape {
	let depth = 0, rest = text;
	if (kind === "blockquote") {
		const m = /^[ \t]{0,3}((?:>[ \t]?)+)/.exec(text);
		if (m) { depth = (m[1].match(/>/g) ?? []).length; rest = text.slice(m[0].length); }
	} else if (kind !== "normal" && kind !== "list" && kind !== "task" && kind !== "olist") return OTHER;
	const indent = (/^[ \t]*/.exec(rest)?.[0] ?? "").length, body = rest.slice(indent);
	if (body.trim() === "") return { role: "blank", depth, indent, col: -1, olistN: false };
	// (a table's row, math, a fence and a rule are no paragraph's text either: the display makes a block of them, or a table can interrupt a paragraph)
	if (/^#{1,6}(?:[ \t]|$)/.test(body) || /^(?:`{3,}|~{3,}|\$\$)/.test(body) || /^\|/.test(body) || /^(?:([-*_])[ \t]*(?:\1[ \t]*){2,})$/.test(body)) return { ...OTHER, depth };
	const item = /^(?:([-*+])|(\d{1,9})[.)])([ \t]+)(\S.*)?$/.exec(body);
	if (item) {
		if (!item[4]) return { ...OTHER, depth };
		const marker = item[1] ? 1 : item[2].length + 1;
		return { role: "item", depth, indent, col: indent + marker + Math.min(4, item[3].length), olistN: !!item[2] && Number(item[2]) !== 1 };
	}
	return { role: "text", depth, indent, col: -1, olistN: false };
}

/** The shape of the shown line `i` of a note as it is: from the display's kind (a folded section's line is read from its first characters) and its text. */
export function shapeAt(state: PmModeDocumentState, i: number): Shape {
	// a definition (`[^1]: …`) and a line of an HTML block begin blocks of their own: they are no paragraph's text (and an HTML block's start may interrupt one)
	const block = state.sourceMap.blockAtSource(state.lineRanges[i].from);
	if (block.type === "line" && block.decoration.dataset.definitionLabel !== undefined) return OTHER;
	// a callout's lines are the lines of a quote (its paragraph goes on with a plain line under it)
	if (block.type === "widget" && block.kind === "callout") return shapeOf("blockquote", state.lines[i] ?? "");
	if (htmlBlockLines(state, i, i).has(i)) return OTHER;
	return shapeOf(shownKind(state, i), state.lines[i] ?? "");
}

/** The column of the item whose paragraph line `i` belongs to (the line itself an item, or plain lines under one without an empty line between), or -1. */
function itemColumn(at: (i: number) => Shape, i: number): number {
	const depth = at(i).depth;
	// `required`: the least indent of the plain lines that are under an empty line, below the line `i` and up to it (A3a round 1: a second paragraph of an item, after an empty line, is the item's own only when every
	// plain line from the empty line down is indented to the item's text; a line that is not ends the item); `pending`: the least indent since the last empty line
	let required = Infinity, pending = Infinity;
	for (let j = i; j >= 0; j--) {
		const shape = at(j);
		// (a line of a quote that is outside the line's own quote is another container: the chain stops)
		if (shape.depth < depth) return -1;
		if (shape.role === "blank" && j < i) { required = Math.min(required, pending); pending = Infinity; continue; }
		if (shape.role === "item") return required < shape.col ? -1 : shape.col;
		if (shape.role !== "text") return -1;
		pending = Math.min(pending, shape.indent);
	}
	return -1;
}

/** Whether the line `b` is read as going on with the paragraph that the line `a` ends (a is the line above; `item`: the column of the item a belongs to, or -1). */
function goesOn(a: Shape, b: Shape, item: number): boolean {
	if (a.role !== "text" && a.role !== "item") return false;
	if (b.role === "text") {
		if (b.depth > a.depth) return false;
		// a line indented to the item's text is the item's own, not a lazy continuation
		if (item >= 0 && b.depth === a.depth && b.indent >= item) return false;
		return item >= 0 || b.depth < a.depth;
	}
	// a number other than 1 cannot interrupt a paragraph whose container goes on at this line (an item under a paragraph of the same container; an item under an item is a new list). A1e (E4): the paragraph of
	// an item (`item` >= 0: the line is in an item, as its own, as a line indented to it or as a lazy continuation) goes on only for a line indented into the item; a line that is not ends the item (the
	// container does not go on), and an item of any number then starts a new list
	return b.role === "item" && b.olistN && a.role === "text" && a.depth === b.depth && (item < 0 || b.indent >= item);
}
/** Whether the line `b` is indented into the item that the paragraph line `a` is in (`col`: its column): a line of the item's own, not a lazy continuation. */
function ownLine(a: Shape, b: Shape, col: number): boolean {
	return (a.role === "text" || a.role === "item") && b.role === "text" && col >= 0 && b.depth === a.depth && b.indent >= col;
}
const separatorOf = (depth: number): string => depth > 0 ? Array.from({ length: depth }, () => ">").join(" ") : "";

/**
 * The lines to put above the first and below the last of the lines `first..last` that a command rewrote (`changed`: the shape each rewritten line has now, the others are as the note has them): null where nothing
 * goes on with the one next to it that did not before. `above` and `below` are the texts of the lines (`""`: an empty one).
 */
export function lazySeparators(state: PmModeDocumentState, changed: ReadonlyMap<number, Shape>, first: number, last: number): { above: string | null; below: string | null; belowAt: number } {
	const before = (i: number): Shape => shapeAt(state, i), after = (i: number): Shape => changed.get(i) ?? before(i);
	let above: string | null = null, below: string | null = null, belowAt = last;
	if (first > 0 && goesOn(after(first - 1), after(first), itemColumn(after, first - 1)) && !goesOn(before(first - 1), before(first), itemColumn(before, first - 1))) {
		above = separatorOf(Math.min(after(first - 1).depth, after(first).depth));
	}
	// (the line put above ends the paragraph above: what is under it is no part of an item's, for the line below)
	const cut = (i: number): Shape => above !== null && i === first - 1 ? { role: "blank", depth: above.length ? 1 : 0, indent: 0, col: -1, olistN: false } : after(i);
	// the lines under the run that are indented into its item are the item's own; the line after them goes on lazily (the item the run made has more lines than the one it touched)
	let end = last;
	while (end + 1 < state.lines.length && ownLine(after(end), after(end + 1), itemColumn(cut, end))) end++;
	if (end + 1 < state.lines.length && goesOn(after(end), after(end + 1), itemColumn(cut, end)) && !goesOn(before(end), before(end + 1), itemColumn(before, end))) {
		below = separatorOf(Math.min(after(end).depth, after(end + 1).depth));
		belowAt = end;
	}
	return { above, below, belowAt };
}

/** The shape a line has by its first characters alone (the lines of a code block that its fences leave: they are read as they are written). */
function shapeFromText(text: string): Shape {
	const kind = /^[ \t]{0,3}>/.test(text) ? "blockquote" : /^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]/.test(text) ? "task" : /^[ \t]*[-*+][ \t]/.test(text) ? "list" : /^[ \t]*\d{1,9}[.)][ \t]/.test(text) ? "olist" : "normal";
	return shapeOf(kind, text);
}
/** The lines to put in the place of the fences of the code block `open..close` (`close` null: not closed) when they go: where the first line inside is read as going on with the line above the block, or the last with the line below. */
export function fenceSeparators(state: PmModeDocumentState, open: number, close: number | null): { above: string | null; below: string | null } {
	const innerEnd = (close ?? state.lines.length) - 1;
	if (innerEnd <= open) return { above: null, below: null };
	const at = (i: number): Shape => i > open && i <= innerEnd ? shapeFromText(state.lines[i] ?? "") : shapeAt(state, i);
	let above: string | null = null, below: string | null = null;
	if (open > 0 && goesOn(at(open - 1), at(open + 1), itemColumn(at, open - 1))) above = separatorOf(Math.min(at(open - 1).depth, at(open + 1).depth));
	if (close !== null && close + 1 < state.lines.length && goesOn(at(close - 1), at(close + 1), itemColumn(at, close - 1))) below = separatorOf(Math.min(at(close - 1).depth, at(close + 1).depth));
	return { above, below };
}
