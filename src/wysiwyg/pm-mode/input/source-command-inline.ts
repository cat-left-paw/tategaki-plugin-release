import type { Mark, PMNode } from "../pm/prosemirror";
import { pmModeSchema as schema } from "../pm/schema";
import type { BlockMapping } from "../source/source-map";
import { PmModeDocumentState } from "../pm/document-state";
import type { SourceModelOptions } from "../source/source-model";
import { lineChars, sameDisplay, textFollowingTargets, type DisplayExpectation } from "./display-signature";
import { applyCandidate, lineTable, type Candidate, type CheckedEdit } from "./edit-check";
import { blocked, newTransform, type Plan } from "./edit-plan";
import { resolveEditTarget, type BlockedReason, type EditContext } from "./edit-target";
import { edgeMarks, gapEdges, HIDDEN_LINE_KINDS, sourceEndAt, sourceStartAt } from "./model-position";
import { keepsEvenMath, keepsInertRuns, keepsNotation, lineIndexAt, lineNotations, PLAIN_KINDS, type EditIntent, type LineTable } from "./notation-inventory";
import { applySourceChanges, canonicalChanges, lineStartAt, sortChanges, type SourceChange } from "./source-change";

/**
 * 1.5.0 A1b (D-A1-2 to D-A1-5; not in Nyoze): the inline format commands (bold, italic, strikethrough, highlight, inline code) as a pure plan. Like the paste and the deletion it writes the source and
 * lets the display decide: candidates are source edits (marks put, taken away or moved in the hidden run between two shown characters), and the first whose re-read display is exactly the expected one
 * (the selected characters with the format added or taken away, every other character and line as it was) and that keeps every notation is written; where none is, nothing is written (D-A1-3).
 *
 * The rule (D-A1-5, the author's decision): an empty selection does nothing; when every selected character has the format, it is taken away from the selection (the parts of the format's run that are not
 * selected keep it: `**あいう**` without `い` is `**あ**い**う**`); otherwise it is put on all of the selection, joined with the runs of the format that overlap or touch it. One line only. The same
 * characters stay selected.
 */
export type InlineFormat = "strong" | "em" | "strike" | "highlight" | "code";
export const INLINE_FORMATS: readonly InlineFormat[] = ["strong", "em", "strike", "highlight", "code"];

/** Why the commands cannot be used on the selection now (a word for the label); the plan then writes nothing. */
export type InlineUnavailable = "no-selection" | "multi-line" | "not-text" | "has-atom" | "backtick"
	/** Round 2: the plain-text display shows the notation as it is: a format has nothing to be put on. */
	| "plain-text"
	/** Round 2 (D-A1-4): the selection touches an HTML block (CommonMark reads no Markdown in it). */
	| "html"
	/** Round 2: an end of the selection would cut a comment, a wikilink's text, a tag, a bare URL, an HTML tag or a table's cell boundary. */
	| "splits";

/** The mark characters written for a format, and the ones read as the same format (`__` and `_` are bold and italic too). */
const WRITE: Readonly<Record<InlineFormat, string>> = { strong: "**", em: "*", strike: "~~", highlight: "==", code: "`" };
const READ: Readonly<Record<InlineFormat, readonly string[]>> = { strong: ["**", "__"], em: ["*", "_"], strike: ["~~"], highlight: ["=="], code: ["`"] };
/** The most candidates one plan tries (the nearest places come first; the display check is the judge). */
export const MAX_CANDIDATES = 96;

/** The selection resolved in one shown line of the model. */
export interface Located {
	readonly kind: "range";
	readonly block: BlockMapping;
	readonly line: PMNode;
	/** The model position where the line's content starts. */
	readonly lineStart: number;
	readonly from: number;
	readonly to: number;
	/** The index of the line among the blocks of the model. */
	readonly index: number;
}
export type Locate =
	| Located
	| { readonly kind: "unavailable"; readonly reason: InlineUnavailable }
	| { readonly kind: "blocked"; readonly reason: BlockedReason };

/**
 * CommonMark's HTML blocks (start conditions 1 to 7): the lines of the source from the one that starts a block to the end of its text. This model reads such lines as plain text, but CommonMark (and Obsidian's own
 * reading of the note) reads no Markdown in them, so a mark put in one shows as itself there. Only plain lines (kind `normal`) are looked at: a start in a list or a quote is left as the model reads it.
 */
const HTML_BLOCK_NAMES = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h1|h2|h3|h4|h5|h6|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
const HTML_STARTS: readonly { readonly start: RegExp; readonly end: RegExp | null }[] = [
	{ start: /^ {0,3}<(?:script|pre|style|textarea)(?:[\s>]|$)/i, end: /<\/(?:script|pre|style|textarea)>/i },
	{ start: /^ {0,3}<!--/, end: /-->/ },
	{ start: /^ {0,3}<\?/, end: /\?>/ },
	{ start: /^ {0,3}<![A-Za-z]/, end: />/ },
	{ start: /^ {0,3}<!\[CDATA\[/, end: /\]\]>/ },
	{ start: new RegExp(`^ {0,3}</?(?:${HTML_BLOCK_NAMES})(?:[\\s/>]|$)`, "i"), end: null },
];
const HTML_COMPLETE_TAG = /^ {0,3}(?:<[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][A-Za-z0-9_.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?>|<\/[A-Za-z][A-Za-z0-9-]*\s*>)\s*$/;
/** What a scan of a note's lines for HTML blocks has found so far (the scan goes on from where it stopped: a block's start depends on the lines before it). */
interface HtmlScan {
	readonly found: Set<number>;
	next: number;
	end: { readonly end: RegExp | null } | null;
	previousBlank: boolean;
	/** The note has no `<`: no HTML block starts in it. */
	readonly none: boolean;
}
/** One scan for each state of the note: the toolbar's readings (the block commands' and the notation commands') and the plans ask for it at every key and share it (R11). */
const htmlScans = new WeakMap<PmModeDocumentState, HtmlScan>();
const NO_LINES: ReadonlySet<number> = new Set<number>();
/**
 * Which source lines are lines of an HTML block, found from the start of the note up to line `to` (a block's start depends on the lines before it; `from` is the first line that is asked for: the
 * set has the lines before it too, which nobody asks about). The scan is kept for the state and goes on where it stopped when a later line is asked (1.5.0 A1c: the block commands ask it for the lines they touch;
 * R11: the readings of both kinds of command share one scan, and a note with no `<` costs one search for the character).
 */
export function htmlBlockLines(state: PmModeDocumentState, from: number, to: number): ReadonlySet<number> {
	void from;
	let scan = htmlScans.get(state);
	if (!scan) { scan = { found: new Set<number>(), next: 0, end: null, previousBlank: true, none: !state.source.includes("<") }; htmlScans.set(state, scan); }
	if (scan.none) return NO_LINES;
	const kinds = state.lineModel.lineBlockKinds, ranges = state.lineRanges, source = state.source;
	const stop = Math.min(to, ranges.length - 1);
	for (let i = scan.next; i <= stop; i++) {
		const text = source.slice(ranges[i].from, ranges[i].to), blank = text.trim() === "", kind = kinds[i] ?? "normal";
		let inside = false;
		if (PLAIN_KINDS.has(kind) || HIDDEN_LINE_KINDS.has(kind) || kind === "frontmatter") { scan.end = null; scan.previousBlank = blank; }
		else if (scan.end) {
			// Conditions 6 and 7 end at a blank line (which is not in the block); the others at the line that has the end marker (which is).
			if (scan.end.end === null) { if (blank) { scan.end = null; scan.previousBlank = true; } else inside = true; }
			else { inside = true; if (scan.end.end.test(text)) scan.end = null; scan.previousBlank = false; }
		} else {
			const candidate = kind === "normal" ? HTML_STARTS.find(start => start.start.test(text)) ?? (scan.previousBlank && HTML_COMPLETE_TAG.test(text) ? { start: HTML_COMPLETE_TAG, end: null } : null) : null;
			if (candidate) {
				inside = true;
				const after = text.replace(candidate.start, "");
				scan.end = candidate.end && candidate.end.test(after) ? null : { end: candidate.end };
				scan.previousBlank = false;
			} else scan.previousBlank = blank;
		}
		if (inside) scan.found.add(i);
	}
	if (stop + 1 > scan.next) scan.next = stop + 1;
	return scan.found;
}
/** Whether source line `target` is a line of an HTML block. */
function inHtmlBlock(state: PmModeDocumentState, target: number): boolean {
	return htmlBlockLines(state, target, target).has(target);
}

/** The shown characters at the start of a line that are the marker of a block (a nested list, quote or heading marker the model shows as text, the checkbox after a list marker): they are not what a format goes on. */
const BLOCK_MARKER_ZONE = /^(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|>[ \t]?|#{1,6}[ \t]+)+/;

/**
 * Where an end of the selection would cut something whose text is read as a whole: a `%%` comment, a wikilink's shown text, a tag, a bare URL, an HTML tag (each is shown as the characters it is), or a table's cell
 * boundary (a `|` in the selection of a table's row). A selection of the whole of one is fine (its ends are at its edges); only an end strictly inside one is the cut. `start` and `end` are source offsets.
 */
function splitsNotation(source: string, block: BlockMapping, start: number, end: number, startAtEdge = false, endAtEdge = false): boolean {
	const lineFrom = block.from, line = source.slice(block.from, block.to), spans: [number, number][] = [];
	for (let p = line.indexOf("%%"); p >= 0;) {
		const close = line.indexOf("%%", p + 2);
		if (close < 0) break;
		spans.push([lineFrom + p, lineFrom + close + 2]); p = line.indexOf("%%", close + 2);
	}
	for (const element of lineNotations(line, lineFrom)) if ((element.kind === "wiki" || element.kind === "embed") && element.textTo > element.textFrom) spans.push([element.textFrom, element.textTo]);
	for (const pattern of [/(?<=^|\s)#[^\s#]+/g, /https?:\/\/[^\s<>]+/g, /<\/?[A-Za-z][^<>]*>|<!--[\s\S]*?-->/g]) for (const match of line.matchAll(pattern)) spans.push([lineFrom + (match.index ?? 0), lineFrom + (match.index ?? 0) + match[0].length]);
	const strictlyInside = (pos: number) => spans.some(([a, b]) => a < pos && pos < b);
	// an end at the edge of the line's text is the notation's own edge or the end of hidden marks after it (a bare URL's pattern runs over a Markdown link's closing marks): it cuts nothing (A1d)
	if ((!startAtEdge && strictlyInside(start)) || (!endAtEdge && strictlyInside(end))) return true;
	return (/^\s*\|/.test(line) || /\|\s*$/.test(line)) && source.slice(start, end).includes("|");
}

export function locate(ctx: EditContext): Locate {
	const { state } = ctx, doc = state.doc;
	if (ctx.selection.anchor === ctx.selection.head) return { kind: "unavailable", reason: "no-selection" };
	// The plain-text display shows every mark as the characters it is: there is nothing to put a format on (round 2).
	if (ctx.options.settings.plainTextView === true) return { kind: "unavailable", reason: "plain-text" };
	const target = resolveEditTarget(ctx);
	// A range that ends inside an atom (the frontmatter, a math block, folded lines) or by one is not text a format goes on; the other refusals of the target are the plan's own (an end inside a Ruby).
	if (target.kind === "blocked") return target.reason === "partial-atom" || target.reason === "atom-neighbor" || target.reason === "gap" ? { kind: "unavailable", reason: "not-text" } : { kind: "blocked", reason: target.reason };
	if (target.kind === "caret") return { kind: "unavailable", reason: "no-selection" };
	if (target.kind === "block") return { kind: "unavailable", reason: "not-text" };
	let from: number, to: number;
	if (target.kind === "all") {
		// A note of one line with no line break at its end: choosing everything is choosing that line's text (round 2); anything else is more than one line.
		const first = doc.child(0).type.name === "frontmatter" ? 1 : 0;
		if (doc.childCount - first !== 1 || doc.child(first).type.name !== "line") return { kind: "unavailable", reason: "multi-line" };
		from = state.sourceMap.pmFrom[first] + 1; to = from + doc.child(first).content.size;
		if (from >= to) return { kind: "unavailable", reason: "no-selection" };
	} else { from = target.from; to = target.to; }
	const $from = doc.resolve(from), $to = doc.resolve(to);
	// An end between blocks, or the two ends in different lines: more than one line.
	if ($from.parent === doc || $to.parent === doc) return { kind: "unavailable", reason: "multi-line" };
	// An end inside a Ruby's base or a TCY (the selection of the part it shows, D14 (b)): a format's marks there would break the notation.
	if ($from.parent.type.name !== "line" || $to.parent.type.name !== "line") return { kind: "blocked", reason: "inside-inline" };
	// The same line is told by where the two ends are, not by the node: lines of the same text (empty ones too) share one node object, so a comparison of nodes takes two different lines for one.
	if (!$from.sameParent($to)) return { kind: "unavailable", reason: "multi-line" };
	const kind = String($from.parent.attrs.kind);
	if (PLAIN_KINDS.has(kind) || HIDDEN_LINE_KINDS.has(kind)) return { kind: "unavailable", reason: "not-text" };
	const index = state.sourceMap.blockIndexAtPm(from), block = state.sourceMap.blockAtPm(state.sourceMap.pmFrom[index]);
	if (block.type !== "line") return { kind: "unavailable", reason: "not-text" };
	if (inHtmlBlock(state, lineIndexAt(lineTable(state), block.from))) return { kind: "unavailable", reason: "html" };
	// The marker of a block shown as text at the line's start (a list inside a quote, a checkbox, ...) is not formatted: the selection starts after it (round 2).
	const lineStart = block.pmFrom + 1, first = $from.parent.firstChild;
	if (first?.isText) {
		const zone = BLOCK_MARKER_ZONE.exec(first.text ?? "");
		if (zone && from < lineStart + zone[0].length) from = Math.min(lineStart + zone[0].length, to);
		if (from >= to) return { kind: "unavailable", reason: "not-text" };
	}
	const zoneLength = first?.isText ? (BLOCK_MARKER_ZONE.exec(first.text ?? "")?.[0].length ?? 0) : 0;
	if (splitsNotation(state.source, block, sourceStartAt(block, from), sourceEndAt(block, to), from <= lineStart + zoneLength, to >= block.pmTo - 1)) return { kind: "unavailable", reason: "splits" };
	return { kind: "range", block, line: $from.parent, lineStart, from, to, index };
}

/** A shown unit of the line: a text node, a Ruby or TCY (whole), or another inline node (math). */
export interface Unit {
	readonly from: number;
	readonly to: number;
	readonly kind: "text" | "box" | "other";
	/** Every character of it has the format. */
	readonly marked: boolean;
}
export function lineUnits(at: Located, format: InlineFormat): Unit[] {
	const units: Unit[] = [], has = (marks: readonly Mark[]) => marks.some(mark => mark.type.name === format);
	at.line.forEach((child, offset) => {
		const from = at.lineStart + offset, to = from + child.nodeSize;
		if (child.isText) units.push({ from, to, kind: "text", marked: has(child.marks) });
		else if (child.type.name === "ruby" || child.type.name === "tcy") {
			let all = child.childCount > 0;
			child.forEach(inner => { if (!inner.isText || !has(inner.marks)) all = false; });
			units.push({ from, to, kind: "box", marked: all });
		} else units.push({ from, to, kind: "other", marked: false });
	});
	return units;
}
/** The units the selection touches (it covers part of a text unit; a box is inside or outside it: its edges were kept outside, `locate`). */
export const selectedUnits = (units: readonly Unit[], from: number, to: number): Unit[] => units.filter(unit => unit.to > from && unit.from < to);

/** The characters the selection holds (the text of its text units, clipped). */
export function selectedText(at: Located, from: number, to: number): string {
	return at.line.textBetween(from - at.lineStart, to - at.lineStart, "", "\u0000");
}

/** What the commands may do with the selection: unavailable (and why), or the format's state on it. */
export interface InlineFormatReading {
	readonly unavailable: InlineUnavailable | null;
	/** The selection is wholly in the format (a range), or the caret is inside it (both neighbours have it): the command takes it away (a range). */
	readonly active: boolean;
}

/** The format's state for the toolbar and the menu: nothing is written. A caret has no command (D-A1-5) but shows whether text typed there would have the format. */
export function readInlineFormat(ctx: EditContext, format: InlineFormat): InlineFormatReading {
	const located = locate(ctx);
	if (located.kind === "blocked") return { unavailable: null, active: false };
	if (located.kind === "unavailable") return { unavailable: located.reason, active: located.reason === "no-selection" && caretInside(ctx, format) };
	const units = lineUnits(located, format), selected = selectedUnits(units, located.from, located.to);
	if (selected.some(unit => unit.kind === "other")) return { unavailable: "has-atom", active: false };
	if (!selected.length) return { unavailable: "not-text", active: false };
	const active = selected.every(unit => unit.marked);
	if (format === "code" && !active && selectedText(located, located.from, located.to).includes("`")) return { unavailable: "backtick", active };
	return { unavailable: null, active };
}

/** Whether the caret is inside the format: the text on both sides has it (typed text there takes it, `typedTextAt`). */
function caretInside(ctx: EditContext, format: InlineFormat): boolean {
	if (ctx.selection.anchor !== ctx.selection.head) return false;
	const target = resolveEditTarget(ctx);
	if (target.kind !== "caret") return false;
	const $pos = ctx.state.doc.resolve(target.pos);
	if ($pos.parent.type.name !== "line" || PLAIN_KINDS.has(String($pos.parent.attrs.kind))) return false;
	const has = (marks: readonly Mark[]) => marks.some(mark => mark.type.name === format);
	const before = edgeMarks($pos.nodeBefore, true), after = edgeMarks($pos.nodeAfter, false);
	return !!$pos.nodeBefore && !!$pos.nodeAfter && has(before) && has(after);
}

/** A mark of a run of the format in the source: where it is and how long. */
interface Placed { readonly at: number; readonly length: number }

/** The runs of the format in the line (model positions): maximal stretches of marked units. */
function formatRuns(units: readonly Unit[]): { from: number; to: number }[] {
	const runs: { from: number; to: number }[] = [];
	for (const unit of units) {
		if (!unit.marked) continue;
		const last = runs[runs.length - 1];
		if (last && last.to === unit.from) last.to = unit.to; else runs.push({ from: unit.from, to: unit.to });
	}
	return runs;
}

/** Each way a format's mark can be read in the hidden source between the shown characters around model position `pos`, nearest to the text first (`open`: the run starts at `pos`, so nearest is the last). */
function markPlaces(source: string, block: BlockMapping, pos: number, format: InlineFormat, open: boolean): Placed[] {
	const from = sourceEndAt(block, pos), to = sourceStartAt(block, pos);
	if (from >= to) return [];
	const found: Placed[] = [];
	for (const mark of READ[format]) for (let i = from; i + mark.length <= to; i++) if (source.startsWith(mark, i)) found.push({ at: i, length: mark.length });
	return found.sort((a, b) => open ? b.at + b.length - (a.at + a.length) || b.length - a.length : a.at - b.at || b.length - a.length);
}
/** The places a new mark can be put at model position `pos`: the cut places of the hidden run there, nearest to the text first (`open`: the text starts after it, so nearest is the last). */
export function cutPlaces(source: string, block: BlockMapping, pos: number, open: boolean): number[] {
	const places = gapEdges(source, block, pos);
	return open ? [...places].reverse() : places;
}

/** A change to the source, with where it goes (for the ordering and the overlap check). */
export type Piece = { readonly kind: "put"; readonly at: number; readonly text: string } | { readonly kind: "drop"; readonly place: Placed };
/** What a plan needs from the source for one end or one old mark: the places to choose from. */
export type Choice = readonly Piece[];

/** Every combination of one choice from each list (the first of each list is the nearest), at most `MAX_CANDIDATES`, the nearest combinations first. */
export function combinations(lists: readonly Choice[]): Piece[][] {
	const out: Piece[][] = [];
	const walk = (index: number, picked: Piece[]): void => {
		if (out.length >= MAX_CANDIDATES) return;
		if (index === lists.length) { out.push(picked); return; }
		for (const option of lists[index]) walk(index + 1, [...picked, option]);
	};
	walk(0, []);
	return out;
}

export function toChanges(source: string, pieces: readonly Piece[]): SourceChange[] | null {
	// Puts come before drops at the same place (a change list is applied in this order at one offset).
	const changes: SourceChange[] = [
		...pieces.filter(piece => piece.kind === "put").map(piece => ({ from: (piece as { at: number }).at, to: (piece as { at: number }).at, insert: (piece as { text: string }).text })),
		...pieces.filter(piece => piece.kind === "drop").map(piece => { const place = (piece as { place: Placed }).place; return { from: place.at, to: place.at + place.length, insert: "" }; }),
	];
	try { return sortChanges(changes, source.length); } catch { return null; }
}

/**
 * 1.5.0 A1c (D-A1c-9): the link (a wikilink or a Markdown link) whose shown text is the whole selection: its marks are `from` and `to` (source offsets). A format put on all of such a text goes outside the link
 * (`**[[ノート|表示名]]**`, `**[字](url)**`), where Obsidian and this display both read it as a bold link; whether Obsidian reads a mark inside a wikilink's alias is not known (A1b report §11, 4).
 */
function wholeLinkOf(at: Located, source: string, table: LineTable): { readonly from: number; readonly to: number } | null {
	const first = sourceStartAt(at.block, at.from), last = sourceEndAt(at.block, at.to);
	const line = source.slice(at.block.from, at.block.to);
	for (const element of lineNotations(line, at.block.from, table.defined)) {
		if ((element.kind === "wiki" || element.kind === "link") && element.textFrom === first && element.textTo === last && element.textTo > element.textFrom) return { from: element.from, to: element.to };
	}
	return null;
}

/** The candidates for `format` over the selection (`adding`: put it on all of it, else take it away from it). `outer`: the selection is a link's whole shown text (D-A1c-9). */
function candidatesFor(at: Located, source: string, units: readonly Unit[], format: InlineFormat, adding: boolean, outer: { readonly from: number; readonly to: number } | null = null): Candidate[] {
	const { block, from, to } = at, mark = WRITE[format];
	const runs = formatRuns(units);
	const lists: Choice[] = [];
	/** The same edit with every old mark of the runs joined taken away and a new pair put: the kept end may be another kind of mark than the one put (`**` and `__`). */
	let rewrite: Choice[] | null = null;
	const put = (pos: number, open: boolean): Choice => {
		let places = cutPlaces(source, block, pos, open);
		// D-A1c-9: at an end of a link's whole text the places outside the link come first (the nearest to the link first), then the ones inside it.
		if (outer && adding && ((open && pos === from) || (!open && pos === to))) {
			places = open
				? [...places.filter(place => place <= outer.from).sort((a, b) => b - a), ...places.filter(place => place > outer.from)]
				: [...places.filter(place => place >= outer.to).sort((a, b) => a - b), ...places.filter(place => place < outer.to)];
		}
		return places.map(place => ({ kind: "put" as const, at: place, text: mark }));
	};
	const drop = (pos: number, open: boolean): Choice => markPlaces(source, block, pos, format, open).map(place => ({ kind: "drop" as const, place }));
	if (adding) {
		// The runs that overlap or touch the selection become one with it: their marks inside the new run go, the outer ends are kept (or moved to the selection's end).
		const near = runs.filter(run => run.to >= from && run.from <= to);
		const start = Math.min(from, ...near.map(run => run.from)), end = Math.max(to, ...near.map(run => run.to));
		const startRun = near.find(run => run.from === start), endRun = near.find(run => run.to === end);
		if (!startRun) lists.push(put(start, true));
		if (!endRun) lists.push(put(end, false));
		for (const run of near) {
			if (run !== startRun) lists.push(drop(run.from, true));
			if (run !== endRun) lists.push(drop(run.to, false));
		}
		if (near.length && (startRun || endRun)) {
			rewrite = [];
			if (startRun) rewrite.push(put(start, true));
			if (endRun) rewrite.push(put(end, false));
			for (const run of near) { rewrite.push(drop(run.from, true)); rewrite.push(drop(run.to, false)); }
			if (!startRun) rewrite.unshift(put(start, true));
			if (!endRun) rewrite.unshift(put(end, false));
		}
	} else {
		const hit = runs.filter(run => run.to > from && run.from < to);
		for (const run of hit) {
			const s = Math.max(run.from, from), e = Math.min(run.to, to);
			if (s === run.from) lists.push(drop(run.from, true)); else lists.push(put(s, false));
			if (e === run.to) lists.push(drop(run.to, false)); else lists.push(put(e, true));
		}
		// The same with the old marks taken away and a new pair put round what is left: the old kind of mark (`__`) may not hold next to the letters that are now beside it.
		if (hit.length && hit.some(run => run.from < from || run.to > to)) {
			rewrite = [];
			for (const run of hit) {
				const s = Math.max(run.from, from), e = Math.min(run.to, to);
				rewrite.push(drop(run.from, true), drop(run.to, false));
				if (s > run.from) rewrite.push(put(run.from, true), put(s, false));
				if (e < run.to) rewrite.push(put(e, true), put(run.to, false));
			}
		}
	}
	const candidates: Candidate[] = [], seen = new Set<string>(), note = `inline:${format}:${adding ? "add" : "remove"}`;
	const add = (pieces: readonly Piece[], suffix = ""): void => {
		const changes = toChanges(source, pieces);
		if (!changes || !changes.length) return;
		const key = JSON.stringify(changes);
		if (!seen.has(key)) { seen.add(key); candidates.push({ changes, note: note + suffix }); }
	};
	for (const pieces of combinations(lists)) add(pieces);
	if (rewrite) for (const pieces of combinations(rewrite)) add(pieces, "+rewrite");
	// A format that cannot go round the whole selection (it would cross another format's marks, or a flanking rule refuses a mark next to another one's) goes on each stretch of the selection that has the same
	// other formats, one by one: `**あいう**~~**え**~~お` for `あいう~~え~~お`. Inline code needs this whenever the selection has another format (a code span holds no marks of any).
	if (adding) {
		const groups = formatGroups(at, units, format).filter(group => !group.marked);
		if (groups.length > 1 || (groups.length === 1 && format === "code")) {
			const per: Choice[] = [];
			for (const group of groups) { per.push(put(group.from, true)); per.push(put(group.to, false)); }
			for (const pieces of combinations(per)) add(pieces, "+groups");
		}
	}
	return candidates;
}

/**
 * The selected stretches (model positions) whose characters have the same marks apart from `format` and the class every run has, and are alike in having the format or not: the pieces a format goes on
 * one by one when it cannot go round the whole selection.
 */
function formatGroups(at: Located, units: readonly Unit[], format: InlineFormat): { from: number; to: number; marked: boolean }[] {
	const selected = selectedUnits(units, at.from, at.to);
	const key = (unit: Unit): string => {
		const names = new Set<string>();
		at.line.forEach((child, offset) => {
			const start = at.lineStart + offset;
			if (start >= unit.to || start + child.nodeSize <= unit.from) return;
			const visit = (node: PMNode): void => { node.marks.forEach(mark => { if (mark.type.name !== "mdClass" && mark.type.name !== format) names.add(mark.type.name + JSON.stringify(mark.attrs)); }); if (!node.isText) node.forEach(visit); };
			visit(child);
		});
		return [...names].sort().join("|");
	};
	const groups: { from: number; to: number; marked: boolean; key: string }[] = [];
	for (const unit of selected) {
		const from = Math.max(unit.from, at.from), to = Math.min(unit.to, at.to), k = key(unit), last = groups[groups.length - 1];
		if (last && last.key === k && last.marked === unit.marked && last.to === from) last.to = to; else groups.push({ from, to, key: k, marked: unit.marked });
	}
	return groups;
}

/** The longest run each mark character has in `text`. */
function longestRuns(text: string): Map<string, number> {
	const longest = new Map<string, number>();
	for (let i = 0; i < text.length;) {
		let j = i + 1;
		while (j < text.length && text[j] === text[i]) j++;
		if (j - i > (longest.get(text[i]) ?? 0)) longest.set(text[i], j - i);
		i = j;
	}
	return longest;
}
/** How long a run of each mark character may become when the edit makes one longer than the line had (a run of 3 `~` or `` ` `` opens a code fence; 4 or more `*` and 3 or more `=` are not a format's marks side by side). */
const RUN_LIMITS: readonly (readonly [string, number])[] = [["*", 4], ["~", 3], ["=", 3], ["`", 3]];
/**
 * Whether the edited line has no run of marks that is longer than any it had and long enough to be read another way (round 2; P2-3, P3-3). `firstExact`'s `keepsHiddenRuns` refuses every growth of a run, which a
 * format put on text always makes; this keeps its guard against the runs that matter: a run of `~` or `` ` `` that opens a fence in a list or a quote (CommonMark reads the line's text as the fence's info string), and a
 * run of marks of one kind that no format writes side by side.
 */
function keepsMarkRuns(old: string, changes: readonly SourceChange[], now: string): boolean {
	const canonical = canonicalChanges(changes, old.length);
	if (!canonical.length) return true;
	const from = lineStartAt(old, canonical[0].from), oldBreak = old.indexOf("\n", canonical[canonical.length - 1].to), oldEnd = oldBreak < 0 ? old.length : oldBreak;
	const before = longestRuns(old.slice(from, oldEnd)), after = longestRuns(now.slice(from, oldEnd + now.length - old.length));
	return RUN_LIMITS.every(([mark, limit]) => (after.get(mark) ?? 0) < limit || (after.get(mark) ?? 0) <= (before.get(mark) ?? 0));
}

/** The reading that does not depend on the display's settings: Ruby shown, plain-text display off (the way the note is read when those are on, which is the default). */
const canonicalOptions = (options: SourceModelOptions): SourceModelOptions => ({ ...options, settings: { ...options.settings, enableRuby: true, plainTextView: false } });
/** The characters of a line with the Ruby or TCY each is in (the formats left out): what a notation edit must keep. */
const boxesOf = (state: PmModeDocumentState, index: number, ignoreTcy = false): string => lineChars(state.doc.child(index)).map(c => `${c.ch}\u0005${ignoreTcy && c.container.startsWith("tcy:") ? "" : c.container}`).join("\u0006");

/**
 * The first candidate whose display is the expected one and that keeps every notation, the hidden marks that delimit nothing and the math beside them: `firstExact` (`edit-check.ts`) without its
 * `keepsHiddenRuns` and `hasSeam` (replaced by `keepsMarkRuns`), which refuse an edit that makes a hidden run of marks longer than any the lines had. A format put on text makes exactly that (`**あ**` with an
 * italic on it is `***あ***`), so those two cannot judge a command; what they guard against (a seam: `**あ****い**`) shows as text in this display and is refused by the display check.
 * With the Ruby display off the display does not show a Ruby's notation (`漢字《かんじ》` is text): a candidate is also read again as the note is read with it on, and the Ruby and TCY boxes of the line must be the
 * ones it had (round 2, P1-1: `漢字` made bold in `漢字《かんじ》` would cut the Ruby).
 */
export function firstFormatted(state: PmModeDocumentState, options: SourceModelOptions, candidates: readonly Candidate[], expected: DisplayExpectation, intent: EditIntent, lineIndex: number, ignoreTcy = false): CheckedEdit | null {
	const following = textFollowingTargets(state.doc, expected.doc), table = lineTable(state), rubyOff = options.settings.enableRuby !== true;
	let boxesBefore: string | null = null;
	for (const candidate of candidates) {
		const source = applySourceChanges(state.source, candidate.changes);
		if (!keepsNotation(state.source, candidate.changes, source, intent, table) || !keepsMarkRuns(state.source, candidate.changes, source)) continue;
		const edit = applyCandidate(state, options, candidate, source);
		if (!sameDisplay(expected, edit.after.doc, following) || !keepsInertRuns(state.source, table, candidate.changes, source, lineTable(edit.after)) || !keepsEvenMath(state.source, table, candidate.changes, source, lineTable(edit.after))) continue;
		if (rubyOff) {
			boxesBefore ??= boxesOf(PmModeDocumentState.build(state.source, canonicalOptions(options)), lineIndex, ignoreTcy);
			if (boxesOf(PmModeDocumentState.build(source, canonicalOptions(options)), lineIndex, ignoreTcy) !== boxesBefore) continue;
		}
		return edit;
	}
	return null;
}

/**
 * The plan for an inline format command (nothing is written here). `noop`: an empty selection. `blocked`: the selection cannot take it here (more than one line, not text, an end inside a Ruby, no candidate
 * that displays as intended). `edit`: one change set, the display it gives (checked), the same characters selected afterwards.
 */
export function planInlineFormat(ctx: EditContext, format: InlineFormat, mode: "toggle" | "remove" = "toggle"): Plan {
	const located = locate(ctx);
	if (located.kind === "blocked") return blocked(located.reason);
	if (located.kind === "unavailable") return located.reason === "no-selection" ? { kind: "noop", reason: "no-selection" } : blocked("structure");
	const { state, options } = ctx, units = lineUnits(located, format), selected = selectedUnits(units, located.from, located.to);
	// A1d (clear formatting): "remove" takes the format off every part of the selection that has it (a selection with parts that have none is fine), and leaves what holds no marks (math) as it is
	if (!selected.length || (mode === "toggle" && selected.some(unit => unit.kind === "other"))) return blocked("structure");
	if (mode === "remove" && !selected.some(unit => unit.marked)) return { kind: "noop", reason: "nothing-to-remove" };
	const adding = mode === "remove" ? false : !selected.every(unit => unit.marked);
	if (format === "code" && adding && selectedText(located, located.from, located.to).includes("`")) return blocked("structure");
	// The display expected: the same document, the format put on (or taken from) the shown characters of the selection (a Ruby's or a TCY's base text has its marks, not the box).
	const tr = newTransform(state), mark = schema.marks[format].create();
	if (adding) tr.addMark(located.from, located.to, mark); else tr.removeMark(located.from, located.to, mark);
	const expected: DisplayExpectation = { doc: tr.doc };
	const first = sourceStartAt(located.block, located.from);
	const candidates = candidatesFor(located, state.source, units, format, adding, adding ? wholeLinkOf(located, state.source, lineTable(state)) : null);
	const checked = firstFormatted(state, options, candidates, expected, { from: first, to: first, insert: false }, located.index);
	if (!checked) return blocked("structure");
	// The same shown characters stay selected, in the direction they were: the model positions do not change (only marks do), the source offsets come from the new display.
	const forward = ctx.selection.anchor <= ctx.selection.head;
	const start = checked.after.sourceMap.point(located.from), end = checked.after.sourceMap.point(located.to);
	const anchor = forward ? start : end, head = forward ? end : start;
	return { kind: "edit", changes: checked.changes, selection: { anchor: anchor.offset, head: head.offset }, hint: null, hints: { anchor, head }, userEvent: "input.format", note: checked.note, checked };
}
