import { PmModeDocumentState } from "../pm/document-state";
import { isBlockquoteOnlyLine, isMarkerOnlyListLine } from "./list-enter";
import { applyCandidate, lineTable, type CheckedEdit } from "./edit-check";
import { blocked, type Plan } from "./edit-plan";
import type { EditContext } from "./edit-target";
import { keepsEvenMath, keepsInertRuns, keepsNotation } from "./notation-inventory";
import { applySourceChanges, mapSourcePosition, sortChanges, type SourceChange } from "./source-change";
import { describeLine, lineAtOffset, selectedLines } from "./source-command-block";
import { htmlBlockLines } from "./source-command-inline";
import { joinRefusal, lazySeparators, shapeAt, shapeOf, type Shape } from "./source-command-joins";
import { buildTree, columns, depthIn, parseItem, read, sameList, type Base, type Info, type Node, type OutlineItem, type Tree } from "../source/list-tree";
export type { OutlineItem } from "../source/list-tree";

/**
 * 1.5.0 A3a (D-A3-1 to D-A3-3; not in Nyoze's source form, which works on ProseMirror's list nodes): the list outline operations of the keys and the commands as pure plans over the note's lines, the way the block commands
 * are (`source-command-block.ts`): Tab and Shift+Tab (one level deeper or shallower), the move of an item (with what belongs to it) up or down among its siblings, and the Enter of an empty item or an empty quote line.
 *
 * The note's lists are read the way CommonMark reads them (the oracle is markdown-it, `a3a-rules.ts`): an item belongs to the item above it when it is indented to the text of that item; an item "block" is the item's line,
 * its deeper items and the lines indented to its text (and the lines that go on its paragraph with no empty line before them). A line shown as a list item (or, in a quote, a quote line that holds one) is an item; a quote's
 * depth is the count of its marks, and the indent is counted after them. Before anything is written the new lines are read the same way and must have exactly the structure the operation means (every item at the depth
 * it should have), and the display they give must have the same kinds and texts (D-A1-3); where either is not so, nothing is done.
 *
 * 1.6.0 X1 (D-X-1 to D-X-6): a plain line on an item's paragraph whose indent does not reach the item's text (a "lazy" line) is in the item's block as CommonMark reads it, but the display shows it as a paragraph of its own
 * (`listBaseOf`: `normal`), so the operations go by what is shown: Tab and Shift+Tab leave it where it is, a move takes the block only up to before it (the "move block") and never goes over it.
 */
export type OutlineOp = "indent" | "outdent" | "move-up" | "move-down";

const QUOTE = /^([ \t]{0,3}(?:>[ \t]?)+)/;

/** The base kind of each line the display gives. */
function baseOf(state: PmModeDocumentState, line: number, html: ReadonlySet<number>): Base {
	const scanned = describeLine(state, line, html);
	if (scanned.tag !== "text") return "part";
	switch (scanned.kind) {
		case "list": case "olist": case "task": return "list";
		case "blockquote": return "quote";
		case "normal": return "normal";
		default: return "stop"; // a heading
	}
}


const siblingsOf = (tree: Tree, node: Node): readonly Node[] => node.parent ? node.parent.children : tree.roots;
function emptyBetween(tree: Tree, from: number, to: number): boolean {
	for (let l = from; l < to; l++) if (tree.infos[l - tree.from].t !== "blank") return false;
	return true;
}
/** The sibling right before (or after) `node` in the same list, with nothing but empty lines between them (Tab's: the sibling an item goes under). */
function neighbor(tree: Tree, node: Node, step: -1 | 1): Node | null {
	const siblings = siblingsOf(tree, node), at = siblings.indexOf(node), other = siblings[at + step];
	if (!other) return null;
	const [a, b] = step < 0 ? [other, node] : [node, other];
	return emptyBetween(tree, a.end + 1, b.item.line) && sameList(other.item, node.item) ? other : null;
}

/**
 * 1.6.0 X1 (D-X-1): a "lazy" line of an item: a plain line of its block whose indent (after the quote's marks) does not reach the item's text. `buildTree` closes the item at such a line after an empty line, so what is left
 * in the block goes on the item's paragraph with no empty line before it (CommonMark's lazy continuation); the display shows it as a paragraph of its own. It is the item's own: a line that reaches the text of the item's
 * parent and not the item's is the item's lazy line, not the parent's (it goes with the parent).
 */
const isLazy = (tree: Tree, node: Node, line: number): boolean => { const info = tree.infos[line - tree.from]; return info.t === "text" && info.indentCols < node.item.textCol; };
/** The first lazy line of an item's block, or null. */
function lazyStart(tree: Tree, node: Node): number | null {
	for (let line = node.item.line + 1; line <= node.end; line++) if (isLazy(tree, node, line)) return line;
	return null;
}
/** D-X-5: whether a line from `first` to `last` is a lazy line of the item. */
function holdsLazy(tree: Tree, node: Node, first: number, last: number): boolean {
	for (let line = Math.max(first, node.item.line + 1); line <= Math.min(last, node.end); line++) if (isLazy(tree, node, line)) return true;
	return false;
}
/** D-X-3: the last line of the item's move block: the line before its first lazy line (the line before a lazy line is never empty: it goes on a paragraph), else the end of its block. */
function moveEnd(tree: Tree, node: Node): number {
	const lazy = lazyStart(tree, node);
	return lazy === null ? node.end : lazy - 1;
}
/** D-X-3: the item can move without its lazy lines: every line of its block after the first lazy line is empty or a lazy line (where a line of its own comes after one, the lazy line is in the middle of the block). */
function movable(tree: Tree, node: Node): boolean {
	const lazy = lazyStart(tree, node);
	if (lazy === null) return true;
	for (let line = lazy + 1; line <= node.end; line++) if (tree.infos[line - tree.from].t !== "blank" && !isLazy(tree, node, line)) return false;
	return true;
}
/** D-X-5: a selection from line `first` to `last` takes in a lazy line of the item. */
function takesLazy(tree: Tree, node: Node, first: number, last: number): boolean {
	const lazy = lazyStart(tree, node);
	return lazy !== null && first <= node.end && last >= lazy;
}
/** D-X-4: the sibling a move changes places with: right before (or after) `node` in the same list, with nothing but empty lines between their move blocks (a lazy line between them shows as a paragraph between two lists). */
function moveNeighbor(tree: Tree, node: Node, step: -1 | 1): Node | null {
	const siblings = siblingsOf(tree, node), at = siblings.indexOf(node), other = siblings[at + step];
	if (!other) return null;
	const [a, b] = step < 0 ? [other, node] : [node, other];
	return emptyBetween(tree, moveEnd(tree, a) + 1, b.item.line) && sameList(other.item, node.item) ? other : null;
}

// ------------------------------------------------------------------------------------------------------------------------------ reading the note

interface Region { readonly tree: Tree; readonly first: number; readonly last: number; readonly base: readonly Base[]; /** The depth of the quote the lines are read in (0: none). */ readonly depth: number }

/** The depth (the count of a quote's marks) of the item a line holds, or null where it holds none. */
function itemDepthAt(state: PmModeDocumentState, line: number, base: Base): number | null {
	const text = state.lines[line] ?? "";
	if (base === "list") return parseItem(text) ? 0 : null;
	if (base !== "quote") return null;
	const m = QUOTE.exec(text);
	return m && parseItem(text.slice(m[0].length)) ? (m[0].match(/>/g) ?? []).length : null;
}

/**
 * The lines around the selection that can be read as one list's lines (read in the quote the first item is in), as a tree; null where the selection holds no item (`inside`: and no item whose lines hold it) or touches
 * what outline cannot go on. A line that is not text (a quote of its own, a part, code, a heading) does not end the lines: it belongs to the items it is indented into (R1), or ends the lists where it is not. The lines
 * stop at a line that leaves the quote, and after a line that ends every list above or below (one with no indent that is no item: a paragraph after an empty line, a quote, a part, a heading).
 */
function readRegion(ctx: EditContext, inside = false): Region | null {
	const { state } = ctx;
	if (ctx.options.settings.plainTextView === true) return null;
	const { first, last } = selectedLines(ctx), count = state.lines.length, cap = 5000;
	const html = htmlBlockLines(state, 0, Math.min(count - 1, last + cap));
	const baseCache = new Map<number, Base>(), baseAt = (line: number): Base => { let base = baseCache.get(line); if (base === undefined) { base = baseOf(state, line, html); baseCache.set(line, base); } return base; };
	// the lines the selection touches are text lines (a part, a code line, a folded line, the frontmatter: nothing is done)
	for (let line = first; line <= last; line++) if (baseAt(line) === "part") return null;
	let depth: number | null = null;
	for (let line = first; line <= last && depth === null; line++) depth = itemDepthAt(state, line, baseAt(line));
	if (depth === null && inside) {
		// no item is touched: the item that the lines belong to is the nearest one above (before a line that ends every list)
		for (let line = first - 1, step = 0; line >= 0 && step < cap && depth === null; line--, step++) {
			depth = itemDepthAt(state, line, baseAt(line));
			if (depth === null && /^[^>\s]/.test(state.lines[line] ?? "") && (line === 0 || (state.lines[line - 1] ?? "").trim() === "")) break;
		}
	}
	if (depth === null) return null;
	const D = depth;
	const infoAt = (line: number): Info => read(baseAt(line), state.lines[line] ?? "", line, D);
	// a line with no indent that is no item (and is not a paragraph's lazy line) ends every list above it
	const ends = (info: Info, before: Info | null): boolean => (info.t === "text" && info.indentCols === 0 && (before === null || before.t === "blank")) || (info.t === "other" && info.indentCols === 0);
	let lo = first, hi = last;
	for (let step = 0; lo > 0 && step < cap; step++) {
		const info = infoAt(lo - 1);
		if (info.t === "stop") break;
		lo--;
		if (ends(info, lo === 0 ? null : infoAt(lo - 1))) break;
	}
	for (let step = 0; hi < count - 1 && step < cap; step++) {
		const info = infoAt(hi + 1);
		if (info.t === "stop") break;
		hi++;
		if (ends(info, infoAt(hi - 1))) break;
	}
	const infos: Info[] = [], base: Base[] = [];
	for (let line = lo; line <= hi; line++) { infos.push(infoAt(line)); base.push(baseAt(line)); }
	return { tree: buildTree(lo, infos, "display"), first, last, base, depth: D };
}

/** The items of the selected lines that are not inside the block of another selected item. */
function selectedNodes(tree: Tree, first: number, last: number): Node[] {
	const chosen = tree.nodes.filter(node => node.item.line >= first && node.item.line <= last);
	return chosen.filter(node => !chosen.some(other => other !== node && other.item.line < node.item.line && other.end >= node.item.line));
}

// ------------------------------------------------------------------------------------------------------------------------------ writing the lines

interface Draft {
	/** The lines of the tree's range after the operation. */
	readonly lines: string[];
	/** The first number of each ordered list the operation makes new (an item that starts a list is 1), by the line of its first item. */
	readonly starts: Map<number, number>;
}
const newDraft = (tree: Tree, state: PmModeDocumentState): Draft => ({ lines: tree.infos.map((_, k) => state.lines[tree.from + k] ?? ""), starts: new Map() });

/** Replaces the indent `from` at the start of the lines of the block (after the quote's marks) by `to`; false where a line does not start with it. */
function reindent(draft: Draft, tree: Tree, node: Node, from: string, to: string): boolean {
	const next = draft.lines.slice();
	for (let line = node.item.line; line <= node.end; line++) {
		const info = tree.infos[line - tree.from];
		if (info.t === "blank" || info.t === "stop") continue;
		// (a plain line that goes on the item's paragraph with less indent than its text is the paragraph's own, whatever the indent: it stays; also where it starts with the item's indent, as every line does under the
		// shallowest item: the display shows it as a paragraph of its own, X1 D-X-2)
		if (isLazy(tree, node, line)) continue;
		const text = next[line - tree.from], qp = info.t === "item" ? info.item.qp : info.qp, rest = text.slice(qp.length);
		if (!rest.startsWith(from)) {
			// (a line that is indented to the item in other blanks (a tab where the item's indent is blanks) stays where it is when the item goes shallower: it is still inside it, and the new lines are read again)
			if (columns(to) <= columns(from) && (info.t === "item" ? info.item.indentCols : info.indentCols) >= node.item.textCol) continue;
			return false;
		}
		next[line - tree.from] = qp + to + rest.slice(from.length);
	}
	draft.lines.splice(0, draft.lines.length, ...next);
	return true;
}
const markerGap = (item: OutlineItem): number => item.textCol - item.indentCols;
/**
 * The indent an item gets under `parent` (D-A3-1): that of the parent's last child when it has some (the list it goes on: R8), else, where the lists that are read are nested by tabs, a tab more than the parent's (R7: the
 * note's way of writing is kept), else the blanks that reach the parent's text: under a bullet, as many as its text is in; under a numbered parent four (round 3, §11.1 of the brief: a level of the editor's own numbering is a tab or four blanks,
 * so a child of three blanks would be numbered as a sibling of its parent), or more where the parent's text is in further, so that the item stays inside the parent.
 */
function childIndent(tree: Tree, parent: Node, at: number): string {
	const last = parent.children[parent.children.length - 1];
	if (last) return last.item.indent;
	return nestedIndent(tree, parent.item.indent, parent.item, at);
}
/**
 * 1.5.0 A3c (§7, A3a's carry-over 12.4 no. 2): the indent of an item that goes under an item written with `indent` and the marker of `item`: the rule of `childIndent` for an item with no child of its own. Shift+Tab's
 * "the items after it go under it" (`planOutdent`) takes it too, so that a numbered item the outdent made their parent has them four blanks in (or a tab where the note nests by tabs), not the three that reach its text.
 */
function nestedIndent(tree: Tree, indent: string, item: OutlineItem, at: number): string {
	const gap = markerGap(item), spaces = indent + " ".repeat(item.ordered ? Math.max(4, gap) : gap);
	// A3d (D-A3d-31): in a quote the indent is counted from the quote's marks and a tab after them by the columns of the whole line: it stays blanks
	if (item.qp !== "") return spaces;
	const way = nestingWay(tree, at), tab = indent + "\t";
	// (D-A3d-30: a tab goes to the next column that is a multiple of four; where that does not reach the text of the parent (`100. x`, `1.   x`, `-    x`) the child would be the parent's sibling: blanks)
	// (the text of the parent is where the parent is written now: `indent` and the width of its marker, which Shift+Tab's items after it (under an item that moved) are asked for)
	return way === "spaces" || columns(tab) < columns(indent) + gap ? spaces : tab;
}
/**
 * 1.5.0 A3d (D-A3d-29): how the other items of the lists that are read are nested: by a tab or by blanks (the characters of a nested item's indent past its parent's: a tab in them is a tab). Where they are mixed, the nearest nested item
 * before line `at` decides, else the nearest after it. Null where no item is nested at all (a tab is the new way then).
 */
function nestingWay(tree: Tree, at: number): "tab" | "spaces" | null {
	const nested = tree.nodes.filter(node => node.parent && node.item.line !== at);
	if (!nested.length) return null;
	const before = nested.filter(node => node.item.line < at), pool = before.length ? before : nested;
	const nearest = pool.reduce((best, node) => (before.length ? node.item.line > best.item.line : node.item.line < best.item.line) ? node : best);
	const parentIndent = nearest.parent?.item.indent ?? "", own = nearest.item.indent;
	return (own.startsWith(parentIndent) ? own.slice(parentIndent.length) : own).includes("\t") ? "tab" : "spaces";
}

/** Reads the lines of a draft again with the kind each line had (`bases`: by position; `unlisted`: the lines that were taken out of their list, by line). */
function reread(from: number, bases: readonly Base[], lines: readonly string[], unlisted: ReadonlyMap<number, Base>, depth: number, mode: "commonmark" | "free" = "commonmark"): Tree {
	return buildTree(from, lines.map((text, k) => read(unlisted.get(from + k) ?? bases[k], text, from + k, depth)), mode);
}
/** The lists of a tree: runs of siblings of one kind with nothing but empty lines between them. */
function listsOf(tree: Tree): Node[][] {
	const groups: Node[][] = [];
	const collect = (siblings: readonly Node[]): void => {
		let group: Node[] = [];
		const close = (): void => { if (group.length) groups.push(group); group = []; };
		for (const node of siblings) {
			const previous = group[group.length - 1];
			if (previous && !(sameList(previous.item, node.item) && emptyBetween(tree, previous.end + 1, node.item.line))) close();
			group.push(node);
			collect(node.children);
		}
		close();
	};
	collect(tree.roots);
	return groups;
}
/** The numbers of the ordered lists of `tree` that hold a line of `touched` (or are not a list the note had: `known`) are set again: the first keeps its number (or the one in `starts`), the others follow. */
function renumber(lines: string[], tree: Tree, starts: ReadonlyMap<number, number>, touched: ReadonlySet<number>, known: ReadonlySet<string>, unchanged: ReadonlySet<number>): void {
	for (const group of listsOf(tree)) {
		// (a list whose items are all exactly where and as the note had them, and whose numbers were not in a row before (3, then 1: the note's own, which the operation did not touch): they stay)
		if (group.every(node => unchanged.has(node.item.line))) continue;
		// (a list that is not one of the note's lists as it was, made of other items than any list had, is numbered as well: two lists that the removal of what was between them made one)
		if (!group[0].item.ordered || !(group.some(node => touched.has(node.item.line)) || !known.has(group.map(node => node.item.line).join(",")))) continue;
		let next = starts.get(group[0].item.line) ?? group[0].item.number;
		for (const node of group) {
			const item = node.item, k = item.line - tree.from, at = item.qp.length + item.indent.length;
			lines[k] = lines[k].slice(0, at) + String(next) + lines[k].slice(at + item.marker.length - 1);
			next++;
		}
	}
}

// ------------------------------------------------------------------------------------------------------------------------------ the plan

interface Outcome {
	readonly lines: readonly string[];
	/** The lines that are no longer items (the kind they have now). */
	readonly unlisted: ReadonlyMap<number, Base>;
	/** The depth each item line must have after the operation (the items that stay), by the line it is on after it. */
	readonly depths: ReadonlyMap<number, number>;
	/** Where each old line is in the new note (before the lines R15 puts between): the move's. */
	readonly lineOf?: (line: number) => number;
	readonly starts: ReadonlyMap<number, number>;
	readonly note: string;
	/** For the move: the lines of the block that moved. */
	readonly moved?: { readonly from: number; readonly to: number };
	/** The lines taken out of their list are read as text by R15, which may put a line between them and the line above or below. */
	readonly separate?: boolean;
	/** Where the caret goes: the end of this line (the Enter of an empty line). */
	readonly caretAtEndOf?: number;
}

function lineChange(from: number, oldText: string, newText: string): SourceChange | null {
	if (oldText === newText) return null;
	const most = Math.min(oldText.length, newText.length);
	let head = 0;
	while (head < most && oldText[head] === newText[head]) head++;
	let tail = 0;
	while (tail < most - head && oldText[oldText.length - 1 - tail] === newText[newText.length - 1 - tail]) tail++;
	return { from: from + head, to: from + oldText.length - tail, insert: newText.slice(head, newText.length - tail) };
}

/**
 * The write of an outcome, or `noop`: the lists whose numbers are touched are numbered again; the new lines are read again and must have exactly the structure the operation means (every item at its depth); R15's line
 * between; the display of the new note must give the same kinds and texts, line by line (D-A1-3), and keep every notation. The selection: the same characters stay selected, in the direction they were.
 */
function finish(ctx: EditContext, region: Region, outcome: Outcome): Plan {
	const { state } = ctx, { tree, depth: D } = region, lineOf0 = outcome.lineOf ?? ((line: number): number => line);
	let lines = outcome.lines.slice();
	// the kind each position has now (the lines of a move went to other places)
	const bases: Base[] = [...region.base];
	for (let k = 0; k < region.base.length; k++) bases[lineOf0(tree.from + k) - tree.from] = region.base[k];
	// the lists that hold an item whose line changed, and the lists those items were in, are numbered again
	const changedOld = new Set(tree.nodes.filter(node => lines[lineOf0(node.item.line) - tree.from] !== (state.lines[node.item.line] ?? "") || outcome.unlisted.has(node.item.line)).map(node => node.item.line));
	const touched = new Set<number>();
	for (const group of listsOf(tree)) if (group.some(node => changedOld.has(node.item.line))) for (const node of group) touched.add(lineOf0(node.item.line));
	// (a list that starts at the number the operation says is numbered again from it, whether or not its items changed)
	for (const line of outcome.starts.keys()) touched.add(line);
	const oldLists = listsOf(tree).map(group => group.map(node => lineOf0(node.item.line)));
	// R15: a line that was taken out of its list is read as text; where it goes on the line above or below (and the note did not read so before) a line goes between (one for a gap, whoever asks for it)
	const gapsFor = (text: readonly string[]): Map<number, string> => {
		const gaps = new Map<number, string>();
		if (!outcome.separate) return gaps;
		const shapes = new Map<number, Shape>();
		// (the lines of items that are written again, a number set again among them, are read as they are written now)
		for (let k = 0; k < text.length; k++) {
			const line = tree.from + k;
			if (outcome.unlisted.has(line) || text[k] === (state.lines[line] ?? "") || region.base[k] === "stop" || region.base[k] === "part") continue;
			const body = region.base[k] === "quote" ? text[k].replace(/^[ \t]{0,3}(?:>[ \t]?)+/, "") : text[k];
			shapes.set(line, shapeOf(region.base[k] === "quote" ? "blockquote" : /^[ \t]*\d{1,9}[.)]/.test(body) ? "olist" : /^[ \t]*[-+*][ \t]+\[[ xX]\]/.test(body) ? "task" : "list", text[k]));
		}
		const typed = new Set<number>();
		for (const [line, base] of outcome.unlisted) {
			const own = text[line - tree.from], empty = /^[ \t]*(?:>[ \t]*)*$/.test(own);
			// (an emptied line is read as it will be read once it has text: the Enter of an empty item is for the text that comes)
			if (empty) typed.add(line);
			shapes.set(line, shapeOf(base === "quote" ? "blockquote" : "normal", empty ? own + "x" : own));
		}
		// (a line put between ends the paragraph above it: for the lines that come after, the line it follows is empty)
		const put = (after: number, gap: string): void => { if (gaps.has(after)) return; gaps.set(after, gap); shapes.set(after, { role: "blank", depth: gap.length ? gap.split(">").length - 1 : 0, indent: 0, col: -1, olistN: false }); };
		for (const line of [...outcome.unlisted.keys()].sort((x, y) => x - y)) {
			// (the line right under the one that was taken out, and the line under all that the item had under its line (the lines that go on its paragraph, its other paragraphs, its items): either may be read as going on with it)
			const last = tree.nodes.find(node => node.item.line === line)?.end ?? line;
			for (const to of last > line ? [line, last] : [line]) {
				// (a line emptied for the text that comes: a plain line below it joins the text that is typed there)
				const between = lazySeparators(state, shapes, line, to);
				if (to === line && between.above !== null) put(line - 1, between.above);
				if (between.below !== null) put(between.belowAt, between.below);
				else if (typed.has(line) && to + 1 < state.lines.length) {
					const here = shapes.get(line), below = shapeAt(state, to + 1);
					if (here && below.role === "text" && below.depth === here.depth && !outcome.unlisted.has(to + 1)) put(to, here.depth > 0 ? Array.from({ length: here.depth }, () => ">").join(" ") : "");
				}
			}
		}
		return gaps;
	};
	// the numbers are set on the lines as they will stand, the lines between among them (they decide which lists there are); the lines between depend on the numbers (a 2 cannot interrupt a paragraph): until nothing changes
	let gaps = gapsFor(lines), final: { lines: string[]; bases: Base[]; unlisted: Map<number, Base> } = { lines: [], bases: [], unlisted: new Map() };
	const layout = (text: readonly string[], between: ReadonlyMap<number, string>): typeof final => {
		const out: typeof final = { lines: [], bases: [], unlisted: new Map() };
		for (let k = 0; k < text.length; k++) {
			const line = tree.from + k;
			const taken = outcome.unlisted.get(line);
			if (taken !== undefined) out.unlisted.set(tree.from + out.lines.length, taken);
			out.lines.push(text[k]); out.bases.push(bases[k]);
			const gap = between.get(line);
			if (gap !== undefined) { out.lines.push(gap); out.bases.push(gap === "" ? "normal" : "quote"); }
		}
		return out;
	};
	// (a line emptied for the text that comes is read as it will be once the text is typed: the lists around it are those of that note)
	const readable = (f: typeof final): string[] => f.lines.map((text, k) => f.unlisted.has(tree.from + k) && /^[ \t]*(?:>[ \t]*)*$/.test(text) ? text + "x" : text);
	for (let pass = 0; ; pass++) {
		final = layout(lines, gaps);
		const place = (line: number): number => { let n = 0; for (const g of gaps.keys()) if (g < line) n++; return line + n; };
		const known = new Set(oldLists.map(group => group.map(place).join(",")));
		// (the items of the lists that were not numbered in a row, which are where they were and as they were: the operation has nothing to do with their numbers)
		const unchanged = new Set<number>(), itemAt = new Map(tree.nodes.map(node => [lineOf0(node.item.line), node.item] as const));
		for (const group of oldLists) {
			const items = group.flatMap(line => { const item = itemAt.get(line); return item ? [item] : []; });
			if (!items.length || !items[0].ordered || items.every((item, k) => item.number === items[0].number + k)) continue;
			for (const item of items) if (lineOf0(item.line) === item.line && lines[item.line - tree.from] === (state.lines[item.line] ?? "")) unchanged.add(place(item.line));
		}
		renumber(final.lines, reread(tree.from, final.bases, readable(final), final.unlisted, D, "free"), new Map([...outcome.starts].map(([line, number]) => [place(line), number])), new Set([...touched].map(place)), known, unchanged);
		// (the lines between are not the note's text: they are taken out again)
		const next: string[] = [];
		for (let k = 0, at = 0; k < lines.length; k++, at++) { next.push(final.lines[at]); if (gaps.has(tree.from + k)) at++; }
		const again = gapsFor(next), same = next.every((text, k) => text === lines[k]) && again.size === gaps.size && [...again].every(([line, text]) => gaps.get(line) === text);
		lines = next; gaps = again;
		if (same) break;
		if (pass >= 3) return { kind: "noop", reason: "numbers" };
	}
	final = layout(lines, gaps);
	// (a line put between is written at the start of the line after it, before that line's own change: a caret at the end of the line above, and a range's end at the start of the line below, stay where they were)
	const changes: SourceChange[] = [];
	for (const [after, text] of gaps) changes.push({ from: state.lineRanges[after + 1].from, to: state.lineRanges[after + 1].from, insert: text + "\n" });
	const gapCount = changes.length;
	for (let k = 0; k < lines.length; k++) {
		const change = lineChange(state.lineRanges[tree.from + k].from, state.lines[tree.from + k] ?? "", lines[k]);
		if (change) changes.push(change);
	}
	if (changes.length === gapCount && !outcome.moved) return { kind: "noop", reason: "nothing-to-change" };
	const shift = (line: number): number => { let n = 0; for (const g of gaps.keys()) if (g < line) n++; return line + n; };
	const lineOf = (line: number): number => shift(lineOf0(line));
	// the structure: the new lines (with the lines between) are read again and every item must be at the depth the operation means. An item that the display shows and Markdown does not read as one in the note as it is
	// (a number other than 1 under a paragraph: it is swallowed by it) need not be an item after; where it is one it must be at its depth.
	const finalUnlisted = final.unlisted;
	const again = reread(tree.from, final.bases, readable(final), finalUnlisted, D);
	const markdownItems = new Set(reread(tree.from, region.base, tree.infos.map((_, k) => state.lines[tree.from + k] ?? ""), new Map(), D).nodes.map(node => node.item.line));
	const displayOnly = new Set(tree.nodes.filter(node => !markdownItems.has(node.item.line)).map(node => shift(lineOf0(node.item.line))));
	const got = new Map(again.nodes.filter(node => !finalUnlisted.has(node.item.line)).map(node => [node.item.line, depthIn(node)] as const));
	const want = new Map([...outcome.depths.entries()].map(([line, depth]) => [shift(line), depth] as const));
	for (const [line, depth] of want) { const seen = got.get(line); if (seen === undefined ? !displayOnly.has(line) : seen !== depth) return { kind: "noop", reason: "structure" }; }
	for (const line of got.keys()) if (!want.has(line)) return { kind: "noop", reason: "structure" };
	let sorted: SourceChange[];
	try { sorted = sortChanges(changes, state.source.length); } catch { return blocked("structure"); }
	const source = applySourceChanges(state.source, sorted), table = lineTable(state);
	if (!keepsNotation(state.source, sorted, source, { from: sorted[0].from, to: sorted[sorted.length - 1].to, insert: false }, table)) return blocked("structure");
	const edit: CheckedEdit = applyCandidate(state, ctx.options, { changes: sorted, note: outcome.note }, source);
	if (!keepsInertRuns(state.source, table, sorted, source, lineTable(edit.after)) || !keepsEvenMath(state.source, table, sorted, source, lineTable(edit.after))) return blocked("structure");
	// the display: the same kinds and texts, line by line (the lines taken out of their list show as a plain line or a quote's)
	const was = (line: number) => state.blocks[state.sourceMap.blockIndexAtSource(state.lineRanges[line].from)].node;
	const now = (line: number) => edit.after.blocks[edit.after.sourceMap.blockIndexAtSource(edit.after.lineRanges[line].from)].node;
	for (let line = tree.from; line < tree.from + lines.length; line++) {
		const a = was(line), b = now(lineOf(line)), gone = outcome.unlisted.has(line);
		const kindNow = gone ? (outcome.unlisted.get(line) === "quote" ? "blockquote" : "normal") : String(a.attrs.kind);
		if (String(b.attrs.kind) !== kindNow) return blocked("structure");
		if (gone) continue;
		// (a quote line that holds an item shows the item's marker as text: its number may be set again; the indent shows too: neither is a change of the text)
		const kind = String(a.attrs.kind), plain = (node: typeof a): string => kind === "blockquote" ? node.textContent.replace(/^[ \t]*(?:(?:[-+*]|\d+[.)])[ \t]+)?/, "") : node.textContent.trimStart();
		if (["list", "olist", "task"].includes(kind) ? a.textContent !== b.textContent : plain(a) !== plain(b)) return blocked("structure");
	}
	const join = joinRefusal(state, edit.after);
	if (join) return blocked(join);
	// the selection
	const { anchor, head } = ctx.selection, lo = Math.min(anchor, head), hi = Math.max(anchor, head), length = state.source.length;
	const newEnd = (line: number): number => edit.after.lineRanges[lineOf(line)].to;
	// (a caret or the start of a range in the hidden start of a line that is no item now (its indent and marker are not shown as they were) goes where the text starts: the same shown characters stay selected)
	const textStarts = new Map<number, number>();
	for (const node of tree.nodes) if (outcome.unlisted.has(node.item.line)) { const item = node.item, from = state.lineRanges[item.line].from; textStarts.set(item.line, from + item.qp.length + item.indent.length + item.marker.length + item.gap.length); }
	const mapOld = (p: number, assoc: 1 | -1): number => {
		const line = lineAtOffset(state, p), start = textStarts.get(line);
		// (the start of such a line, as the end of a range, is the end of the line before: the line is not counted)
		if (start !== undefined && p < start && (assoc > 0 ? p >= state.lineRanges[line].from : p > state.lineRanges[line].from)) return mapSourcePosition(sorted, start, 1, length);
		return mapSourcePosition(sorted, p, assoc, length);
	};
	let at: (p: number, assoc: 1 | -1) => number = mapOld;
	if (outcome.moved) {
		const { from, to } = outcome.moved;
		at = (p, assoc) => {
			const line = lineAtOffset(state, p);
			if (line >= from && line <= to) return Math.max(edit.after.lineRanges[lineOf(line)].from, newEnd(line) - (state.lineRanges[line].to - p));
			// the end of a range that stops at the start of the line after the block (the line is not counted) stops after the block where it is now
			if (assoc < 0 && line === to + 1 && p === state.lineRanges[line].from && p > lo) return newEnd(to) + 1;
			return mapSourcePosition(sorted, p, assoc, length);
		};
	}
	let selection: { anchor: number; head: number };
	if (outcome.caretAtEndOf !== undefined) { const p = newEnd(outcome.caretAtEndOf); selection = { anchor: p, head: p }; }
	else {
		const start = at(lo, 1), end = lo === hi ? start : at(hi, -1);
		selection = anchor <= head ? { anchor: start, head: end } : { anchor: end, head: start };
	}
	return { kind: "edit", changes: edit.changes, selection, hint: null, userEvent: "input.block", note: outcome.note, checked: edit };
}

// ------------------------------------------------------------------------------------------------------------------------------ Tab, Shift+Tab, the move

function startDepths(tree: Tree): Map<number, number> {
	const map = new Map<number, number>();
	for (const node of tree.nodes) map.set(node.item.line, depthIn(node));
	return map;
}
const inBlock = (tree: Tree, node: Node): Node[] => tree.nodes.filter(inner => inner.item.line >= node.item.line && inner.item.line <= node.end);

function planIndent(ctx: EditContext, region: Region): Plan {
	const { tree } = region, targets = selectedNodes(tree, region.first, region.last), draft = newDraft(tree, ctx.state), depths = startDepths(tree);
	let done = false;
	// runs of consecutive siblings go under the sibling before the first of the run
	const runs: Node[][] = [];
	for (const node of targets) {
		const run = runs[runs.length - 1], previous = run?.[run.length - 1], siblings = siblingsOf(tree, node);
		if (previous && previous.parent === node.parent && siblings.indexOf(previous) + 1 === siblings.indexOf(node) && sameList(previous.item, node.item)) run.push(node); else runs.push([node]);
	}
	for (const run of runs) {
		const parent = neighbor(tree, run[0], -1);
		if (!parent || targets.includes(parent)) continue;
		// (a part, a callout, a math block or a folded line inside what goes: nothing is done, for all of the selection)
		if (run.some(node => node.hasPart)) return { kind: "noop", reason: "part" };
		const indent = childIndent(tree, parent, run[0].item.line), joins = parent.children.length > 0 && sameList(parent.children[parent.children.length - 1].item, run[0].item);
		const saved = draft.lines.slice();
		let ok = true;
		for (const node of run) ok = ok && reindent(draft, tree, node, node.item.indent, indent);
		if (!ok) { draft.lines.splice(0, draft.lines.length, ...saved); continue; }
		if (!joins) draft.starts.set(run[0].item.line, 1);
		for (const node of run) for (const inner of inBlock(tree, node)) depths.set(inner.item.line, (depths.get(inner.item.line) ?? 0) + 1);
		done = true;
	}
	if (!done) return { kind: "noop", reason: "no-previous-sibling" };
	return finish(ctx, region, { lines: draft.lines, unlisted: new Map(), depths, starts: draft.starts, note: "outline:indent" });
}

/** Takes the marker of the item's line off (the line keeps its indent and its quote's marks): what the block command of the list's kind does to the line. */
function unlistLine(draft: Draft, tree: Tree, node: Node): void {
	const item = node.item, k = item.line - tree.from, text = draft.lines[k], rest = text.slice(item.qp.length + item.indent.length + item.marker.length + item.gap.length);
	// (a check item's box goes with the marker, as the block command takes it off)
	const box = item.ordered ? null : /^\[[ xX]\][ \t]+/.exec(rest);
	draft.lines[k] = text.slice(0, item.qp.length) + item.indent + rest.slice(box ? box[0].length : 0);
}

/**
 * An item is no item any more (the one function that does it: the shallowest Shift+Tab, the Enter of an empty item and A1c's "take the list off" command, R11): its marker goes; what is under it goes on one level
 * shallower; where the item is the shallowest and what is under it is indented by four columns or more (a tab) CommonMark would read it as the item's own lines (and the items among them would be lost), so its indent
 * goes by that much. `unlisted` holds the lines that are no item now, `depths` what the items that stay must have.
 */
function unlistNode(draft: Draft, tree: Tree, node: Node, depths: Map<number, number>, unlisted: Map<number, Base>): void {
	unlistLine(draft, tree, node); unlisted.set(node.item.line, node.item.depth > 0 ? "quote" : "normal");
	const first = node.children[0];
	if (!node.parent && first && columns(first.item.indent) >= 4) for (let line = node.item.line + 1; line <= node.end; line++) {
		const info = tree.infos[line - tree.from];
		if (info.t === "blank" || info.t === "stop") continue;
		const text = draft.lines[line - tree.from], qp = info.t === "item" ? info.item.qp : info.qp, rest = text.slice(qp.length);
		if (rest.startsWith(first.item.indent)) draft.lines[line - tree.from] = qp + rest.slice(first.item.indent.length);
	}
	depths.delete(node.item.line);
	for (const inner of inBlock(tree, node)) if (inner !== node && !unlisted.has(inner.item.line)) depths.set(inner.item.line, (depths.get(inner.item.line) ?? 1) - 1);
}

/** Shift+Tab (`only`: the line of the one item it is for: the Enter of an empty item; `enter`: and the caret goes to the end of that line). */
function planOutdent(ctx: EditContext, region: Region, only?: number, enter = false): Plan {
	const { tree } = region, targets = selectedNodes(tree, region.first, region.last).filter(node => only === undefined || node.item.line === only), draft = newDraft(tree, ctx.state), depths = startDepths(tree), unlisted = new Map<number, Base>();
	let done = false, caretAtEndOf: number | undefined;
	for (const node of targets) {
		const parent = node.parent;
		// (a part, a callout, a math block or a folded line inside what goes: nothing is done, for all of the selection)
		if (node.hasPart || (parent && parent.children.slice(parent.children.indexOf(node) + 1).some(follower => follower.hasPart))) return { kind: "noop", reason: "part" };
		if (!parent) {
			// the shallowest: the marker goes; what is under it goes on one level shallower (the Enter of an empty item is the same: it is Shift+Tab's result, R10)
			unlistNode(draft, tree, node, depths, unlisted);
			if (enter) caretAtEndOf = node.item.line;
			done = true; continue;
		}
		if (!reindent(draft, tree, node, node.item.indent, parent.item.indent)) continue;
		const followers = parent.children.slice(parent.children.indexOf(node) + 1);
		// the items after it under the same parent go under it: those that are not indented to its text (its marker is wider than the parent's) are indented to it
		const under = nestedIndent(tree, parent.item.indent, node.item, followers.length ? followers[0].item.line : node.item.line);
		// (A3c §7, the design session's review: under a numbered item the level the editor's own numbering counts is four blanks or a tab, so a follower that is in less than that, the three blanks that reach the text of `1. ` too, goes under it
		// to that level; under a bullet, as before, the text of its marker is the level)
		const reach = node.item.ordered ? columns(under) : columns(parent.item.indent) + markerGap(node.item);
		for (const follower of followers) if (follower.item.indentCols < reach) reindent(draft, tree, follower, follower.item.indent, under);
		for (const inner of inBlock(tree, node)) depths.set(inner.item.line, (depths.get(inner.item.line) ?? 1) - 1);
		// the items after it under the same parent go under it: a list of its own (from 1) unless it has a list of that kind
		if (followers.length && !(node.children.length > 0 && sameList(node.children[node.children.length - 1].item, followers[0].item))) draft.starts.set(followers[0].item.line, 1);
		done = true;
	}
	if (!done) return { kind: "noop", reason: "nothing-to-outdent" };
	const gone = [...unlisted.keys()];
	return finish(ctx, region, { lines: draft.lines, unlisted, depths, starts: draft.starts, note: "outline:outdent", separate: gone.length > 0, caretAtEndOf });
}

/**
 * The items a move goes on: the selection inside one item's move block is that item; a selection over a run of sibling items is that run (X1, D-X-5: by the move blocks: a caret on a lazy line is in the move block of no
 * item it is lazy for, a run's items have nothing but empty lines between their move blocks).
 */
function moveRun(tree: Tree, first: number, last: number): Node[] | null {
	// X1 (D-X-5): the item that holds the selection: its block holds it and none of its own lazy lines is in it (a caret or a range on a lazy line is in no item's move block; the lines of the children after an item's
	// lazy line are the item's, so a range of those children moves them). The siblings it touches are seen by their move blocks.
	const covering = tree.nodes.filter(node => node.item.line <= first && node.end >= last && !holdsLazy(tree, node, first, last)).sort((a, b) => b.item.line - a.item.line);
	const deepest = covering[0] ?? null, kids = deepest ? deepest.children : tree.roots;
	const touched = kids.filter(kid => kid.item.line <= last && moveEnd(tree, kid) >= first);
	if (touched.length && (!deepest || first >= kids[0].item.line)) {
		for (let i = 1; i < touched.length; i++) {
			const siblings = siblingsOf(tree, touched[i]);
			if (siblings.indexOf(touched[i]) !== siblings.indexOf(touched[i - 1]) + 1 || !sameList(touched[i - 1].item, touched[i].item) || !emptyBetween(tree, moveEnd(tree, touched[i - 1]) + 1, touched[i].item.line)) return null;
		}
		if (!deepest && (first < touched[0].item.line || last > moveEnd(tree, touched[touched.length - 1]))) return null;
		return touched;
	}
	return deepest ? [deepest] : null;
}

function planMove(ctx: EditContext, region: Region, step: -1 | 1): Plan {
	const { tree } = region, { state } = ctx, run = moveRun(tree, region.first, region.last);
	if (!run) return { kind: "noop", reason: "not-movable" };
	// X1 (D-X-3, D-X-5): an item whose lazy line is in the middle of its block does not move (its lines after the lazy line would go and the lazy line stay), nor a selection that takes in a lazy line of what would move
	if (run.some(node => !movable(tree, node) || takesLazy(tree, node, region.first, region.last))) return { kind: "noop", reason: "lazy-line" };
	const near = moveNeighbor(tree, step < 0 ? run[0] : run[run.length - 1], step);
	if (!near) return { kind: "noop", reason: "no-sibling" };
	if (!movable(tree, near)) return { kind: "noop", reason: "lazy-line" };
	if (near.hasPart || run.some(node => node.hasPart)) return { kind: "noop", reason: "part" };
	// (X1, D-X-6: the move blocks, up to before their lazy lines, which stay where they are)
	const draft = newDraft(tree, state), a = run[0].item.line, b = moveEnd(tree, run[run.length - 1]), nearEnd = moveEnd(tree, near);
	const [x0, x1, y0, y1] = step > 0 ? [a, b, near.item.line, nearEnd] : [near.item.line, nearEnd, a, b];
	// x is the block before, y the block after; they swap, and the empty lines between them stay between
	const text = (from: number, to: number): string[] => draft.lines.slice(from - tree.from, to - tree.from + 1);
	const xs = text(x0, x1), between = text(x1 + 1, y0 - 1), ys = text(y0, y1);
	draft.lines.splice(x0 - tree.from, y1 - x0 + 1, ...ys, ...between, ...xs);
	const lineOf = (line: number): number => line >= x0 && line <= x1 ? line + ys.length + between.length : line > x1 && line < y0 ? line + ys.length - xs.length : line >= y0 && line <= y1 ? line - (y0 - x0) : line;
	const depths = new Map<number, number>();
	for (const node of tree.nodes) depths.set(lineOf(node.item.line), depthIn(node));
	// positions keep their numbers: the list starts at the number its first item had
	const group = listsOf(tree).find(list => list.includes(run[0]));
	if (group && group[0].item.ordered) draft.starts.set(Math.min(...group.map(node => lineOf(node.item.line))), group[0].item.number);
	return finish(ctx, region, { lines: draft.lines, unlisted: new Map(), depths, lineOf, starts: draft.starts, note: step > 0 ? "outline:move-down" : "outline:move-up", moved: { from: a, to: b } });
}

/**
 * The outline operation of the key or the command: one write (the items' lines, the numbers set again, a line between where R15 asks for one), or `noop` where there is nothing to do: the selection holds no item, an item
 * has no sibling before it to go under or no sibling to change places with, a line of a block does not start with the item's indent, or what would be written does not read as the operation means.
 */
export function planListOutline(ctx: EditContext, op: OutlineOp): Plan {
	// (a move is of the item whose lines hold the selection too: the caret in a line that goes on the item's paragraph, or in a paragraph of it)
	const region = readRegion(ctx, op === "move-up" || op === "move-down");
	if (!region) return { kind: "noop", reason: "no-item" };
	switch (op) {
		case "indent": return planIndent(ctx, region);
		case "outdent": return planOutdent(ctx, region);
		case "move-up": return planMove(ctx, region, -1);
		case "move-down": return planMove(ctx, region, 1);
	}
}

/**
 * A1c's "take the list off" (bullet, check or numbered list command that finds every selected line an item of its kind, R11): the items on the lines the selection touches are no items any more, by the same function as the
 * shallowest Shift+Tab, with the lines R15 asks for. `noop` where the lines hold no item or a part is in what they hold (the caller's gate has said so already for what it knows).
 */
export function planUnlist(ctx: EditContext, note: string): Plan {
	const region = readRegion(ctx);
	if (!region) return { kind: "noop", reason: "no-item" };
	const { tree } = region, { first, last } = selectedLines(ctx), nodes = tree.nodes.filter(node => node.item.line >= first && node.item.line <= last);
	if (!nodes.length) return { kind: "noop", reason: "no-item" };
	if (nodes.some(node => node.hasPart)) return { kind: "noop", reason: "part" };
	const draft = newDraft(tree, ctx.state), depths = startDepths(tree), unlisted = new Map<number, Base>();
	// (from the last line to the first: a line's marker is taken off where it was read)
	for (const node of [...nodes].reverse()) unlistNode(draft, tree, node, depths, unlisted);
	return finish(ctx, region, { lines: draft.lines, unlisted, depths, starts: draft.starts, note, separate: true });
}

// ------------------------------------------------------------------------------------------------------------------------------ Enter on an empty item or an empty quote line (D-A3-3)

/**
 * Enter at the caret of an empty list item or an empty quote line (the lines the current mode's continuation takes the marker or the quote off: `isMarkerOnlyListLine`, `isBlockquoteOnlyLine`): an item that has a
 * parent goes one level out (Shift+Tab's result); the shallowest item loses its marker; an empty quote line of more than one level loses one level, of one level the quote. Where the line, with a text, would go on the
 * line above (R15), a line goes between, and the caret is on the line that was emptied. Null where the caret is not on such a line, or nothing can be done (Enter is then what it was).
 */
export function planEmptyLineEnter(ctx: EditContext): Plan | null {
	const { state, selection } = ctx;
	if (selection.anchor !== selection.head || ctx.options.settings.plainTextView === true) return null;
	const line = lineAtOffset(state, selection.head), text = state.lines[line] ?? "";
	const isItem = isMarkerOnlyListLine(text), isQuote = !isItem && isBlockquoteOnlyLine(text);
	if (!isItem && !isQuote) return null;
	// (where the display does not show the line as a list line or a quote's it is no marker line: a code line, a plain line: Enter is what it was)
	const base = baseOf(state, line, htmlBlockLines(state, 0, line));
	if (base !== "list" && base !== "quote") return null;
	const onLine: EditContext = { ...ctx, selection: { anchor: selection.head, head: selection.head } };
	// (it is Enter's write: the event is Enter's, as the other plans of Enter have it; a marker line that cannot be done is refused, as Enter refuses a structure, not written as the earlier way does: it took every marker off, and the text typed there went on with the item above)
	const asEnter = (plan: Plan): Plan => plan.kind === "noop" ? blocked("structure") : plan.kind === "edit" ? { ...plan, userEvent: "input" } : plan;
	if (isItem) {
		const region = readRegion(onLine), node = region?.tree.nodes.find(candidate => candidate.item.line === line);
		if (!region || !node) return blocked("structure");
		return asEnter(planOutdent(onLine, region, line, true));
	}
	const m = /^([ \t]{0,3})((?:>[ \t]?)+)[ \t]*$/.exec(text);
	if (!m || base !== "quote") return null;
	const depth = (m[2].match(/>/g) ?? []).length, remaining = m[2].replace(/>[ \t]?$/, ""), next = m[1] + remaining;
	const tree = buildTree(line, [{ t: "blank", depth, qp: m[0] }], "display");
	const region: Region = { tree, first: line, last: line, base: ["quote"], depth };
	return asEnter(finish(onLine, region, { lines: [next], unlisted: new Map<number, Base>([[line, depth > 1 ? "quote" : "normal"]]), depths: new Map(), starts: new Map(), note: "outline:enter-quote", separate: true, caretAtEndOf: line }));
}
