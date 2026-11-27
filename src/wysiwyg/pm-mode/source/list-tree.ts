// SPDX-License-Identifier: Apache-2.0
// Origin: this repo, `input/source-list-outline.ts` (1.5.0 A3a): the tree core of a note's lists (the items of a line, the reading of a line for the outline, the tree of the items, the depth of an item), moved here for 1.5.0 A3d F4 so that the
//   display model (`pm/document-state.ts`, `line-decoration.ts`) counts an item's depth the way the outline operations do (CommonMark's: an item belongs to the item above it when it is indented to that item's text), and not by its own blanks.
// Local changes: the code is the same as it was in `source-list-outline.ts` (exported); `computeListDepths` is new. No `this`, no DOM.
import type { SoTLineModelState } from "../../sot/sot-line-model";
import { definitionLine } from "./line-decoration";

const ITEM = /^([ \t]*)(?:([-+*])|(\d{1,9})([.)]))([ \t]+)(.*)$/;

/** The columns of blanks (a tab goes to the next multiple of 4). */
export function columns(blanks: string): number {
	let at = 0;
	for (const ch of blanks) at += ch === "\t" ? 4 - (at % 4) : 1;
	return at;
}

/** A list item of a line (the quote's marks `qp` are not part of it). */
export interface OutlineItem {
	readonly line: number;
	readonly depth: number;
	readonly qp: string;
	readonly indent: string;
	readonly indentCols: number;
	readonly marker: string;
	readonly ordered: boolean;
	readonly number: number;
	readonly delimiter: string;
	readonly bullet: string;
	readonly gap: string;
	readonly text: string;
	/** The column where the item's text starts (what a deeper item must be indented to). */
	readonly textCol: number;
}
export type Info =
	| { readonly t: "item"; readonly item: OutlineItem }
	| { readonly t: "blank"; readonly depth: number; readonly qp: string }
	| { readonly t: "text"; readonly depth: number; readonly qp: string; readonly indentCols: number }
	/** A line that is no text line of a list: a quote's line inside the lines read (`part` false: a quote that is only text), a part, code, html, a folded line, a heading (`part` true). It can only belong to an item by its indent. */
	| { readonly t: "other"; readonly depth: number; readonly qp: string; readonly indentCols: number; readonly part: boolean; /** A quote's line that has text: a plain line under it goes on with its paragraph (lazily). */ readonly lazy?: boolean }
	| { readonly t: "stop" };
/** What the display says a line is, for reading it again after a change (a kind that cannot become another by an indent): `stop` is a heading, `part` a line that is no text line (a part, code, html, a folded line, the frontmatter). */
export type Base = "stop" | "list" | "quote" | "normal" | "part";

export function parseItem(rest: string): Omit<OutlineItem, "line" | "depth" | "qp"> | null {
	const m = ITEM.exec(rest);
	if (!m) return null;
	const [, indent, bullet, digits, delimiter, gap, text] = m;
	// (A3d round 1, D-A3d-39: the blanks after the marker are counted from the column where the marker ends, as CommonMark does: a tab there reaches the next multiple of 4 from the marker's end, not from the line's start)
	const marker = bullet ?? `${digits}${delimiter}`, indentCols = columns(indent), gapCols = columns(indent + marker + gap) - indentCols - marker.length;
	return {
		indent, indentCols, marker, ordered: digits !== undefined, number: digits !== undefined ? Number(digits) : 0, delimiter: delimiter ?? "", bullet: bullet ?? "", gap, text,
		textCol: indentCols + marker.length + (text === "" ? 1 : gapCols >= 5 ? 1 : gapCols),
	};
}

const marksCache = new Map<number, RegExp>();
/** The first `depth` marks of a quote line (up to 3 blanks before the first, one blank after each mark). */
export const marksOf = (depth: number): RegExp => { let re = marksCache.get(depth); if (!re) { re = new RegExp(`^[ \\t]{0,3}(?:>[ \\t]?){${depth}}`); marksCache.set(depth, re); } return re; };

/**
 * A line read for the outline in the lines of a quote of `depth` marks (0: not in a quote), from its text and the kind the display gave it. A line of the quote that has more marks than `depth` is a quote of its own inside
 * what is read (`other`); a line that has fewer is outside (`stop`).
 */
export function read(base: Base, text: string, line: number, depth: number): Info {
	let qp = "", rest = text;
	if (depth > 0) {
		if (base === "list" || base === "normal") return { t: "stop" };
		const m = marksOf(depth).exec(text);
		if (!m) return { t: "stop" };
		qp = m[0]; rest = text.slice(qp.length);
	}
	const indentCols = columns(/^[ \t]*/.exec(rest)?.[0] ?? "");
	if (base === "part" || base === "stop") return { t: "other", depth, qp, indentCols, part: true };
	if (rest.trim() === "") return { t: "blank", depth, qp };
	if (base === "quote" && (depth === 0 || /^[ \t]*>/.test(rest))) return { t: "other", depth, qp, indentCols, part: false, lazy: rest.replace(/^[ \t]*(?:>[ \t]?)*/, "").trim() !== "" };
	if (base !== "normal") {
		const item = parseItem(rest);
		if (item) return { t: "item", item: { ...item, line, depth, qp } };
		if (base === "list") return { t: "stop" };
	}
	return { t: "text", depth, qp, indentCols };
}


export interface Node {
	readonly item: OutlineItem;
	parent: Node | null;
	readonly children: Node[];
	/** The last line that is not empty of what belongs to the item. */
	end: number;
	/** A line of what belongs to the item is a part, code, html, a folded line or a heading: it cannot be moved or re-indented (the gate of A1c's block commands: nothing is done where one is touched). */
	hasPart: boolean;
}
export interface Tree { readonly from: number; readonly infos: readonly Info[]; readonly nodes: readonly Node[]; readonly roots: readonly Node[] }

/**
 * The items of the lines `from..` as a tree (an item is under the nearest item above it whose text it is indented to; lines with no empty line before them go on the paragraph above). A line that CommonMark does not read
 * as an item is a plain line here too: four blanks or more past the text of the item above (or past the left edge); a numbered item of a number other than 1, and an item with no text, that would start a list on a line that
 * goes on a paragraph (they cannot interrupt one; an item with no text inside another item is the exception, as the editor reads it). `mode` `"free"`: the numbers are still to be set (the number of a list's first item does
 * not count); `"display"`: every line the display shows as a list line is an item (the note as it is: where Markdown reads it otherwise the line that is written is read again and must read as the operation means). A line
 * that is not text (a quote of its own, a part, code, a heading) belongs to the items it is indented into, and ends the lists where it is not.
 */
export function buildTree(from: number, source: readonly Info[], mode: "commonmark" | "free" | "display" = "commonmark"): Tree {
	const infos: Info[] = source.slice(), nodes: Node[] = [], roots: Node[] = [], stack: Node[] = [];
	let previousBlank = true;
	const own = (k: number): void => { for (const node of stack) node.end = Math.max(node.end, from + k); };
	for (let k = 0; k < infos.length; k++) {
		const info = infos[k];
		if (info.t === "blank") { previousBlank = true; continue; }
		if (info.t === "stop") { stack.length = 0; previousBlank = true; continue; }
		if (info.t === "other") {
			while (stack.length && stack[stack.length - 1].item.textCol > info.indentCols) stack.pop();
			if (stack.length) { own(k); if (info.part) for (const node of stack) node.hasPart = true; }
			previousBlank = !info.lazy; continue;
		}
		if (info.t === "text") {
			if (previousBlank) while (stack.length && stack[stack.length - 1].item.textCol > info.indentCols) stack.pop();
			own(k); previousBlank = false; continue;
		}
		const item = info.item, open = stack.length;
		while (stack.length && stack[stack.length - 1].item.textCol > item.indentCols) stack.pop();
		// (the paragraph above is in the container the item would start a list in only when no deeper item was open: else the item ends that item and the paragraph with it)
		const interrupts = !previousBlank && stack.length === open;
		const parent = stack[stack.length - 1] ?? null, siblings = parent ? parent.children : roots, last = siblings[siblings.length - 1];
		let continuing = !!last && sameList(last.item, item);
		for (let l = last ? last.end + 1 : 0; continuing && l < from + k; l++) if (infos[l - from].t !== "blank") continuing = false;
		// (an item with no text inside another item is an item, as the editor reads it, whatever the kind of the two: the Enter and Tab of a new item go through exactly that line; CommonMark would read it as the paragraph's text)
		const emptyInside = item.text.trim() === "" && !!parent;
		const asText = mode !== "display" && (item.indentCols - (stack.length ? stack[stack.length - 1].item.textCol : 0) >= 4 || (!continuing && interrupts && ((item.ordered && item.number !== 1 && mode !== "free") || (item.text.trim() === "" && !emptyInside))));
		if (asText) { infos[k] = { t: "text", depth: item.depth, qp: item.qp, indentCols: item.indentCols }; own(k); previousBlank = false; continue; }
		const node: Node = { item, parent, children: [], end: from + k, hasPart: false };
		// (an item with no text has no paragraph: the line after it does not go on with one)
		siblings.push(node); nodes.push(node); stack.push(node); own(k); previousBlank = item.text.trim() === "";
	}
	return { from, infos, nodes, roots };
}

export const sameList = (a: OutlineItem, b: OutlineItem): boolean => a.ordered === b.ordered && (a.ordered ? a.delimiter === b.delimiter : a.bullet === b.bullet);
export function depthIn(node: Node): number { let d = 0; for (let n = node.parent; n; n = n.parent) d++; return d; }

// ------------------------------------------------------------------------------------------------------------------------------ the depth the display gives a list line (A3d F4)

/** The characters a line that is not plain text starts with, after its blanks. */
const LEADS = "!#>[-+*_0123456789";

/**
 * What a line is for the display's depth: `list` (a bullet, a number or a task line: the display draws a marker and a depth for it), `quote`, `stop` (a heading), `part` (what is no text line: a part, code, a rule's own widget line,
 * a folded section, the frontmatter, a single-line image or embed) or `normal`. It is the kind `computeLineDecoration` gives the line (the units compare the two over a corpus), told from the text and the line model alone, without
 * making a decoration, so that the whole note can be read at each update.
 */
export function listBaseOf(text: string, index: number, model: SoTLineModelState): Base {
	if (model.lineHeadingHiddenBy[index] !== null) return "part";
	const kind = model.lineBlockKinds[index] ?? "normal";
	if (kind === "math" || kind === "math-fence" || kind === "code" || kind === "code-fence" || kind === "frontmatter" || kind === "frontmatter-fence") return "part";
	if ((kind === "callout-title" || kind === "callout") && model.lineCalloutBlockStart[index] !== null && model.lineCalloutBlockEnd[index] !== null) return "part";
	if ((kind === "table-row" || kind === "table-sep") && model.lineTableBlockStart[index] !== null && model.lineTableBlockEnd[index] !== null) return "part";
	if (kind === "deflist" && model.lineDeflistBlockStart[index] !== null && model.lineDeflistBlockEnd[index] !== null) return "part";
	if (text.length === 0) return "normal";
	// (a line whose first character after the blanks is none of those a heading, a quote, an image, a definition, a list or a rule starts with is plain text: most lines of a note, told without a pattern)
	let at = 0;
	while (at < text.length && (text.charCodeAt(at) === 32 || text.charCodeAt(at) === 9)) at++;
	if (at === text.length || !LEADS.includes(text[at])) return "normal";
	if (/^[ \t]*!\[[^\]]*\]\([^)]+\)[ \t]*$/.test(text) || /^[ \t]*!\[\[[^\]]+\]\][ \t]*$/.test(text)) return "part";
	if (/^(#{1,6})([ \t]+)(.*)$/.test(text)) return "stop";
	if (/^[ \t]{0,3}((?:> ?)+)(.*)$/.test(text)) return "quote";
	if (definitionLine(text)) return "part";
	if (/^[ \t]*[-+*][ \t]+/.test(text) || /^[ \t]*\d{1,9}[.)][ \t]+/.test(text)) return "list";
	// (a rule: the display's own line, as the outline operations read it: a line that is no text line of a list)
	if (/^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(text)) return "part";
	return "normal";
}

/**
 * The depth the display gives each line of a note (A3d F4, D-A3d-25 and D-A3d-26): for a list item, the count of the items it belongs to (an item belongs to the item above it that it is indented to the text of; the tree the
 * outline operations read, "display" form: every line the display shows as a list line is an item); 0 for every other line. A list in a quote has no depth, as it never had. One pass over the note.
 */
export function computeListDepths(lines: readonly string[], model: SoTLineModelState): number[] {
	const depths = new Array<number>(lines.length).fill(0), bases: Base[] = [];
	let any = false;
	for (let i = 0; i < lines.length; i++) { const base = listBaseOf(lines[i], i, model); bases.push(base); if (base === "list") any = true; }
	// (a note with no list line, most prose, has nothing to count)
	if (!any) return depths;
	const infos: Info[] = [];
	for (let i = 0; i < lines.length; i++) infos.push(read(bases[i], lines[i], i, 0));
	for (const node of buildTree(0, infos, "display").nodes) depths[node.item.line] = depthIn(node);
	return depths;
}
