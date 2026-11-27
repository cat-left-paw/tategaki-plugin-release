import { Fragment, type PMNode } from "../pm/prosemirror";
import { PmModeDocumentState } from "../pm/document-state";
import { pmModeSchema as schema } from "../pm/schema";
import { recomputeLineModel } from "../source/line-model";
import { normalizeLinkLabel } from "../source/inline-links";
import { displayAfterRereads } from "./display-rereads";
import { sameDisplay, textFollowingTargets } from "./display-signature";
import { applyCandidate, lineTable, type CheckedEdit } from "./edit-check";
import { blocked, emptyLine, type Plan } from "./edit-plan";
import { shownAt, type EditContext } from "./edit-target";
import { keepsEvenMath, keepsInertRuns, keepsNotation } from "./notation-inventory";
import { renumberOrderedList } from "./ordered-list";
import { htmlBlockLines } from "./source-command-inline";
import { fenceSeparators, joinRefusal, lazySeparators, shapeOf, type Shape } from "./source-command-joins";
import { applySourceChanges, mapSourcePosition, sortChanges, type SourceChange } from "./source-change";
import { planUnlist } from "./source-list-outline";

/**
 * 1.5.0 A1c (D-A1c-1 to D-A1c-8; not in Nyoze): the block commands of the toolbar and the menu (a heading of level 1 to 6 and taking it off, a bulleted, a check and a numbered list, a quote, a code block, a
 * horizontal rule) as a pure plan, the way the inline formats are (`source-command-inline.ts`): the plan decides the display it will give first (each line of the selection with its new kind, level, depth and
 * the text it shows, every other line as it was), writes the source that should read so, and writes it only if the display of the new source is exactly that and keeps every notation (D-A1-3).
 *
 * It works on whole lines of the source. The lines are the ones the selection touches (D-A1c-2: from the line of the start to the line of the end; a range that ends at a line's start does not count that
 * line). A line a block command does not go on (the frontmatter, a part, a rule, a folded section's hidden line, a definition, an HTML block, a code line for the commands that are not the code block's) makes the
 * commands unavailable (D-A1c-3); so does a quote and a list on one line (the display keeps one kind for a line: `> - あ` is a quote that holds the text `- あ`, which the author decided not to write).
 *
 * This is not the plain replacement of A2 (`source-raw.ts`): the commands' gate stays closed (D-A2-10); the lines are rewritten by rules and the result is checked.
 */

/** The block commands (the heading command has a level, 1 to 6). */
export type BlockCommand =
	| { readonly kind: "heading"; readonly level: number }
	| { readonly kind: "clearHeading" | "bullet" | "task" | "ordered" | "quote" | "code" | "rule" };

/** The toolbar's ids of the block commands (the menu's items have the same ids; a heading's six levels and "clear" are one id). */
export type BlockCommandId = "heading" | "bulletList" | "taskList" | "orderedList" | "blockquote" | "codeBlock" | "horizontalRule";
export const BLOCK_COMMAND_IDS: readonly BlockCommandId[] = ["heading", "bulletList", "taskList", "orderedList", "blockquote", "codeBlock", "horizontalRule"];

/** Why a block command cannot be used on the selection now (a word for the label); the plan then writes nothing. */
export type BlockUnavailable = "frontmatter" | "part" | "folded" | "rule" | "definition" | "html" | "code" | "quote-list" | "code-partial" | "plain-text";

export interface BlockReading { readonly unavailable: BlockUnavailable | null; readonly active: boolean }
export interface BlockReadings {
	readonly commands: Readonly<Record<BlockCommandId, BlockReading>>;
	/** The heading level of the line the caret (the selection's head) is in, 0 for a line that is no heading. */
	readonly headingLevel: number;
}

/** What a line of the selection is for the block commands. */
export type LineTag = "text" | "code" | "fence" | "frontmatter" | "part" | "folded" | "rule" | "definition" | "html";
/** The kinds of line a block command goes on (the model's `mdKind` of a line, `normal` for none). */
const TEXT_KINDS: ReadonlySet<string> = new Set(["normal", "heading", "list", "task", "olist", "blockquote"]);
const LIST_KINDS: ReadonlySet<string> = new Set(["list", "task", "olist"]);

export interface Scanned {
	readonly index: number;
	readonly tag: LineTag;
	/** The line's kind as the display model has it (`normal`, `heading`, `list`, `task`, `olist`, `blockquote`, `code`, `code-fence`, ...). */
	readonly kind: string;
}
interface Scan {
	readonly first: number;
	readonly last: number;
	readonly lines: readonly Scanned[];
}

export function lineAtOffset(state: PmModeDocumentState, offset: number): number {
	const ranges = state.lineRanges;
	let lo = 0, hi = ranges.length - 1;
	while (lo < hi) {
		const mid = Math.ceil((lo + hi) / 2);
		if (ranges[mid].from <= offset) lo = mid; else hi = mid - 1;
	}
	return lo;
}

/**
 * The source offset where the display starts to show line `line`: the line's start for a plain line, the end of its hidden marker for a list, a heading or a quote (and of a leading `**`), the end of a rule's or a
 * fence's line (the whole line is hidden). For a block that is not a line (the frontmatter, a part, folded lines) its start. A selection that ends at or before it shows none of the line's characters (R1).
 */
function shownFrom(state: PmModeDocumentState, line: number): number {
	const from = state.lineRanges[line].from, block = state.sourceMap.blockAtSource(from);
	if (block.type !== "line") return from;
	return Math.max(from, state.sourceMap.point(block.pmFrom + 1).offset);
}

/**
 * The lines the selection touches (D-A1c-2): the line of its start to the line of its end, a range whose end shows no character of the last line not counting that line (the end at the line's start, or inside or
 * just after the marker the display hides there: a list's `- `, a heading's `# `, a quote's `> `, a rule's or a fence's whole line); the whole note starts after the frontmatter (D15).
 */
export function selectedLines(ctx: EditContext): { first: number; last: number } {
	const { state, selection } = ctx;
	let lo = Math.min(selection.anchor, selection.head);
	const hi = Math.max(selection.anchor, selection.head);
	if (lo === 0 && hi === state.source.length && state.blocks[0]?.node.type.name === "frontmatter") lo = state.sourceMap.srcFrom[1] ?? state.source.length;
	const first = lineAtOffset(state, Math.min(lo, hi));
	let last = lineAtOffset(state, hi);
	if (hi > lo && last > first && hi <= shownFrom(state, last)) last--;
	return { first, last };
}

export function describeLine(state: PmModeDocumentState, index: number, html: ReadonlySet<number>): Scanned {
	const block = state.sourceMap.blockAtSource(state.lineRanges[index].from);
	if (block.type === "frontmatter") return { index, tag: "frontmatter", kind: "frontmatter" };
	if (block.type === "collapsedGap") return { index, tag: "folded", kind: "folded" };
	if (block.type === "widget") return { index, tag: "part", kind: block.kind };
	const kind = block.kind;
	if (kind === "hr") return { index, tag: "rule", kind };
	if (kind === "code") return { index, tag: "code", kind };
	if (kind === "code-fence") return { index, tag: "fence", kind };
	if (block.decoration.dataset.definitionLabel !== undefined) return { index, tag: "definition", kind };
	if (html.has(index)) return { index, tag: "html", kind };
	return { index, tag: TEXT_KINDS.has(kind) ? "text" : "part", kind };
}

function scan(ctx: EditContext): Scan {
	const { first, last } = selectedLines(ctx);
	const html = htmlBlockLines(ctx.state, first, last), lines: Scanned[] = [];
	for (let i = first; i <= last; i++) lines.push(describeLine(ctx.state, i, html));
	return { first, last, lines };
}

const BASE_REASON: Readonly<Partial<Record<LineTag, BlockUnavailable>>> = { frontmatter: "frontmatter", part: "part", folded: "folded", rule: "rule", definition: "definition", html: "html" };

/**
 * The code block command's blocks: the pair of fence lines (the opening one and the closing one, absent for a block that is not closed) that holds line `index`, as source line indices, or null where the line is
 * in none (or `index` is not a code line or a fence).
 */
function codeBlockOf(state: PmModeDocumentState, index: number): { readonly open: number; readonly close: number | null } | null {
	const kinds = state.lineModel.lineBlockKinds as readonly string[];
	const isCode = (i: number) => kinds[i] === "code" || kinds[i] === "code-fence";
	if (!isCode(index)) return null;
	let start = index;
	while (start > 0 && isCode(start - 1)) start--;
	// The fences of the run in order: they pair (the 1st with the 2nd, the 3rd with the 4th, ...), the last one alone when it is not closed.
	let open: number | null = null;
	for (let i = start; i < kinds.length && isCode(i); i++) {
		if (kinds[i] !== "code-fence") continue;
		if (open === null) { open = i; if (index === i) { return { open, close: closeOf(kinds, i) }; } continue; }
		if (index <= i) return { open, close: i };
		open = null;
	}
	return open !== null && index >= open ? { open, close: null } : null;
}
/** The closing fence of the block that opens at `open` (the next fence line of the run), or null. */
function closeOf(kinds: readonly string[], open: number): number | null {
	for (let i = open + 1; i < kinds.length && (kinds[i] === "code" || kinds[i] === "code-fence"); i++) if (kinds[i] === "code-fence") return i;
	return null;
}

/** Whether the selection's lines are all inside one code block, and which one (the code command takes its fences off). */
function selectedCodeBlock(state: PmModeDocumentState, scanned: Scan): { readonly open: number; readonly close: number | null } | "partial" | null {
	const withCode = scanned.lines.filter(line => line.tag === "code" || line.tag === "fence");
	if (!withCode.length) return null;
	if (withCode.length !== scanned.lines.length) return "partial";
	const block = codeBlockOf(state, scanned.first);
	if (!block) return "partial";
	const end = block.close ?? Infinity;
	for (const line of scanned.lines) {
		const found = codeBlockOf(state, line.index);
		if (!found || found.open !== block.open || line.index < block.open || line.index > end) return "partial";
	}
	return block;
}

/** Why `id` cannot be used on the scanned lines (null: it can). */
function unavailableFor(state: PmModeDocumentState, id: BlockCommandId, scanned: Scan): BlockUnavailable | null {
	for (const line of scanned.lines) {
		const reason = BASE_REASON[line.tag];
		if (reason) return reason;
	}
	if (id === "codeBlock") return selectedCodeBlock(state, scanned) === "partial" ? "code-partial" : null;
	if (scanned.lines.some(line => line.tag === "code" || line.tag === "fence")) return "code";
	if (id === "bulletList" || id === "taskList" || id === "orderedList") return scanned.lines.some(line => line.kind === "blockquote") ? "quote-list" : null;
	if (id === "blockquote") return scanned.lines.some(line => LIST_KINDS.has(line.kind)) ? "quote-list" : null;
	return null;
}

/**
 * What the toolbar and the menu show of the commands for the selection now (D-A1c-2, D-A1c-3): whether each can be used (and why not), and whether it is on at the line the caret is in (the heading's level, a
 * list's, a quote's or a code block's kind: the current writing mode reads the caret's line only). Nothing is written.
 */
export function readBlockCommands(ctx: EditContext): BlockReadings {
	const none: BlockReading = { unavailable: null, active: false };
	if (ctx.options.settings.plainTextView === true) {
		const off: BlockReading = { unavailable: "plain-text", active: false };
		return { commands: { heading: off, bulletList: off, taskList: off, orderedList: off, blockquote: off, codeBlock: off, horizontalRule: off }, headingLevel: 0 };
	}
	const { state } = ctx, scanned = scan(ctx);
	const head = describeLine(state, lineAtOffset(state, ctx.selection.head), new Set());
	let headingLevel = 0;
	if (head.kind === "heading") {
		const block = state.sourceMap.blockAtSource(state.lineRanges[head.index].from);
		headingLevel = Number(block.decoration.dataset.mdLevel ?? 0) || 0;
	}
	const reading = (id: BlockCommandId, active: boolean): BlockReading => ({ unavailable: unavailableFor(state, id, scanned), active });
	return {
		commands: {
			heading: reading("heading", headingLevel > 0),
			bulletList: reading("bulletList", head.kind === "list"),
			taskList: reading("taskList", head.kind === "task"),
			orderedList: reading("orderedList", head.kind === "olist"),
			blockquote: reading("blockquote", head.kind === "blockquote"),
			codeBlock: reading("codeBlock", head.tag === "code" || head.tag === "fence"),
			horizontalRule: { ...none, unavailable: unavailableFor(state, "horizontalRule", scanned) },
		},
		headingLevel,
	};
}

// ------------------------------------------------------------------------------------------------------------------------------ the lines' parts

/** A text line of the selection read as the display model reads it (`line-decoration.ts`): where its marker ends and where its text ends. */
interface Parsed {
	readonly index: number;
	readonly from: number;
	readonly text: string;
	readonly kind: string;
	/** The leading blanks (shown for a plain line and a quote; hidden in a list's marker). */
	readonly indent: string;
	/** Where the line's own text starts (after the marker and the blanks that follow it; for a plain line, after its indent). */
	readonly markerEnd: number;
	/** Where the line's own text ends (before a heading's closing `##`). */
	readonly bodyEnd: number;
	/** A heading's level, a quote's depth. */
	readonly level: number;
	/** A quote's marker (`> > `), an ordered list's `1.`. */
	readonly marker: string;
}

function parseLine(state: PmModeDocumentState, index: number, kind: string): Parsed | null {
	const text = state.lines[index] ?? "", from = state.lineRanges[index].from;
	const base = { index, from, text, kind, indent: "", markerEnd: 0, bodyEnd: text.length, level: 0, marker: "" };
	if (kind === "heading") {
		const m = /^(#{1,6})([ \t]+)/.exec(text);
		if (!m) return null;
		const closing = /[ \t]+#+[ \t]*$/.exec(text);
		return { ...base, markerEnd: m[0].length, bodyEnd: closing ? Math.max(m[0].length, closing.index) : text.length, level: m[1].length };
	}
	if (kind === "blockquote") {
		const m = /^([ \t]{0,3})((?:> ?)+)/.exec(text);
		if (!m) return null;
		return { ...base, indent: m[1], markerEnd: m[0].length, level: (m[2].match(/>/g) ?? []).length, marker: m[2] };
	}
	if (kind === "task") {
		const m = /^([ \t]*)([-+*])[ \t]+\[([ xX])\][ \t]+/.exec(text);
		return m ? { ...base, indent: m[1], markerEnd: m[0].length } : null;
	}
	if (kind === "list") {
		const m = /^([ \t]*)([-+*])[ \t]+/.exec(text);
		return m ? { ...base, indent: m[1], markerEnd: m[0].length } : null;
	}
	if (kind === "olist") {
		const m = /^([ \t]*)(\d{1,9})([.)])[ \t]+/.exec(text);
		return m ? { ...base, indent: m[1], markerEnd: m[0].length, marker: `${m[2]}${m[3]}` } : null;
	}
	const indent = /^[ \t]*/.exec(text)?.[0] ?? "";
	return { ...base, indent, markerEnd: indent.length };
}

/** The nesting depth the display model gives a list line's blanks (`line-decoration.ts`: 4 columns a level, 2 or 3 columns one level, a tab 4 columns). */
function indentDepth(indent: string): number {
	let columns = 0;
	for (const ch of indent) columns += ch === "\t" ? 4 : 1;
	return columns >= 2 && columns < 4 ? 1 : Math.max(0, Math.floor(columns / 4));
}

/** The attributes a line has in the display for a kind (only what `lineShape` compares: the kind and the levels, depths, markers and task state). */
interface Attrs { readonly kind: string; readonly dataset: Readonly<Record<string, string>> }
const NORMAL: Attrs = { kind: "normal", dataset: {} };
const headingAttrs = (level: number): Attrs => ({ kind: "heading", dataset: { mdKind: "heading", mdLevel: String(level) } });
const quoteAttrs = (depth: number): Attrs => ({ kind: "blockquote", dataset: { mdKind: "blockquote", mdDepth: String(depth) } });
const listAttrs = (indent: string): Attrs => { const depth = indentDepth(indent); return { kind: "list", dataset: { mdKind: "list", listMarker: "", listDepth: String(depth), listBullet: String(depth % 2) } }; };
const taskAttrs = (indent: string): Attrs => ({ kind: "task", dataset: { mdKind: "task", taskChecked: "0", listMarker: "", listDepth: String(indentDepth(indent)) } });
const orderedAttrs = (indent: string, marker: string): Attrs => ({ kind: "olist", dataset: { mdKind: "olist", listMarker: marker, listDepth: String(indentDepth(indent)) } });

/**
 * A line of the selection rewritten: what it starts with now (`prefix`, in place of the line's first `keepFrom` characters), where its text ends (a heading's closing `##` goes), the attributes the display must give it,
 * and the text it must show (the shown blanks `lead`, then what the old display showed from source offset `keepFrom` of the line on).
 */
interface Rewrite {
	readonly index: number;
	readonly prefix: string;
	readonly keepFrom: number;
	readonly bodyEnd: number;
	readonly attrs: Attrs;
	readonly lead: string;
}

const BLANKS_AT_START = /^[ \t]*/;
const blanksAfter = (text: string, at: number): number => (BLANKS_AT_START.exec(text.slice(at))?.[0] ?? "").length;

/** The target of a line-by-line command. */
type Target =
	| { readonly kind: "heading"; readonly level: number }
	/** A heading taken off (the line is a plain line with the heading's text). */
	| { readonly kind: "plain" }
	| { readonly kind: "list" | "task" | "olist" }
	/** A list's marker taken off (the line keeps its blanks and its text). */
	| { readonly kind: "unlist" }
	| { readonly kind: "quote" }
	/** One level of a quote taken off. */
	| { readonly kind: "unquote" };

/** The rewrite of one line for a target; null where the line is already what it should be. */
function rewriteLine(p: Parsed, target: Target): Rewrite | null {
	const done = (prefix: string, keepFrom: number, lead: string, attrs: Attrs): Rewrite => ({ index: p.index, prefix, keepFrom: Math.min(keepFrom, p.bodyEnd), bodyEnd: p.bodyEnd, attrs, lead });
	switch (target.kind) {
		case "heading":
			if (p.kind === "heading" && p.level === target.level) return null;
			return done("#".repeat(target.level) + " ", p.markerEnd + blanksAfter(p.text, p.markerEnd), "", headingAttrs(target.level));
		case "plain":
			return p.kind === "heading" ? done("", p.markerEnd, "", NORMAL) : null;
		case "list": case "task": case "olist": {
			if (p.kind === target.kind) return null;
			const indent = p.kind === "heading" ? "" : p.indent, keepFrom = p.markerEnd + blanksAfter(p.text, p.markerEnd);
			if (target.kind === "list") return done(indent + "- ", keepFrom, "", listAttrs(indent));
			if (target.kind === "task") return done(indent + "- [ ] ", keepFrom, "", taskAttrs(indent));
			return done(indent + "1. ", keepFrom, "", orderedAttrs(indent, "1."));
		}
		case "unlist":
			return done(p.indent, p.markerEnd, p.indent, NORMAL);
		case "quote": {
			if (p.kind === "blockquote") return done(p.indent + p.marker + "> ", p.markerEnd, p.indent, quoteAttrs(p.level + 1));
			if (p.kind === "heading") return done("> ", p.markerEnd, "", quoteAttrs(1));
			// A plain line: the quote's marker goes after up to 3 blanks (the display shows them); with more it goes first, and the blanks are the text.
			const keep = p.indent.length <= 3 ? p.indent.length : 0;
			return done(p.indent.slice(0, keep) + "> ", keep, p.indent.slice(0, keep), quoteAttrs(1));
		}
		case "unquote": {
			const remaining = p.marker.replace(/> ?$/, "");
			return done(p.indent + remaining, p.markerEnd, p.indent, remaining ? quoteAttrs(p.level - 1) : NORMAL);
		}
	}
}

/** The one change that makes `oldText` into `newText` at `from` (the middle that differs), or null where they are the same. */
function lineChange(from: number, oldText: string, newText: string): SourceChange | null {
	if (oldText === newText) return null;
	const most = Math.min(oldText.length, newText.length);
	let head = 0;
	while (head < most && oldText[head] === newText[head]) head++;
	let tail = 0;
	while (tail < most - head && oldText[oldText.length - 1 - tail] === newText[newText.length - 1 - tail]) tail++;
	return { from: from + head, to: from + oldText.length - tail, insert: newText.slice(head, newText.length - tail) };
}

/** The new selection (the same shown characters, in the direction they were): the start goes after what is put at it, the end before. */
function mapSelection(ctx: EditContext, changes: readonly SourceChange[]): { anchor: number; head: number } {
	const { anchor, head } = ctx.selection, length = ctx.state.source.length, forward = anchor <= head;
	const lo = Math.min(anchor, head), hi = Math.max(anchor, head);
	const start = mapSourcePosition(changes, lo, 1, length);
	const end = lo === hi ? start : mapSourcePosition(changes, hi, -1, length);
	return forward ? { anchor: start, head: end } : { anchor: end, head: start };
}

// ------------------------------------------------------------------------------------------------------------------------------ the check

/** The display expected for the new source: `children` are the model document's blocks (the old ones the plan leaves, the new ones it makes). */
function expectedDoc(state: PmModeDocumentState, children: readonly PMNode[]): PMNode {
	return state.doc.copy(Fragment.fromArray([...children]));
}

/**
 * 1.5.0 A3d F4 (D-A3d-27): the depth of a list line is the display's count of the items it belongs to (`source/list-tree.ts`), which depends on the lines around it: a command that makes a line an item, or takes it off, can change the depth
 * of a line it does not touch (the items indented under it). What the command means to give a line is its kind, its marker and its text; its depth is read from the display of the new note, as it is for the lines the command leaves
 * alone. Where the expected line is a list line of the kind the display shows there, it takes the display's depth; every other difference still refuses.
 */
function withDisplayDepths(expected: PMNode, actual: PMNode): PMNode {
	if (expected.childCount !== actual.childCount) return expected;
	const children: PMNode[] = [];
	let changed = false;
	for (let i = 0; i < expected.childCount; i++) {
		const a = expected.child(i), b = actual.child(i);
		const da = a.type.name === "line" ? a.attrs.dataset as Record<string, string> : null, db = b.type.name === "line" ? b.attrs.dataset as Record<string, string> : null;
		if (a !== b && da && db && a.attrs.kind === b.attrs.kind && da.listDepth !== undefined && (da.listDepth !== db.listDepth || da.listBullet !== db.listBullet)) {
			const dataset = { ...da, listDepth: db.listDepth, ...(db.listBullet !== undefined ? { listBullet: db.listBullet } : {}) };
			if (db.listBullet === undefined) delete (dataset as Record<string, string | undefined>).listBullet;
			children.push(a.type.create({ ...a.attrs, dataset }, a.content, a.marks));
			changed = true;
		} else children.push(a);
	}
	return changed ? expected.copy(Fragment.fromArray(children)) : expected;
}

/**
 * The edit when the display of the new source is the expected one (`children`), and (unless `notations` is false: a code block's lines show their source as it is) every notation is kept; null where it is not.
 * `options` carries the folds the plan keeps (a folded heading the plan changes loses its fold, D-A1c-4).
 */
function checkedEdit(ctx: EditContext, options: EditContext["options"], changes: readonly SourceChange[], children: readonly PMNode[], note: string, notations: boolean): CheckedEdit | null {
	const { state } = ctx;
	let sorted: SourceChange[];
	try { sorted = sortChanges(changes, state.source.length); } catch { return null; }
	if (!sorted.length) return null;
	const source = applySourceChanges(state.source, sorted), table = lineTable(state);
	const intent = { from: sorted[0].from, to: sorted[sorted.length - 1].to, insert: false };
	if (notations && !keepsNotation(state.source, sorted, source, intent, table)) return null;
	const edit = applyCandidate(state, options, { changes: sorted, note }, source);
	// (A3d round 1: a table below the lines the command wrote that reads as plain lines now, or the other way, and the depth of a line below it, are the notation's own: `displayAfterRereads`)
	const shown = displayAfterRereads(state, edit.after, sorted);
	const expected = { doc: withDisplayDepths(expectedDoc(state, children), shown) };
	if (!sameDisplay(expected, shown, textFollowingTargets(state.doc, expected.doc))) return null;
	if (notations && (!keepsInertRuns(state.source, table, sorted, source, lineTable(edit.after)) || !keepsEvenMath(state.source, table, sorted, source, lineTable(edit.after)))) return null;
	return edit;
}

function lineNode(attrs: Attrs, content: Fragment | null): PMNode {
	return schema.nodes.line.create({ kind: attrs.kind, classes: [], dataset: { ...attrs.dataset }, styleVars: {} }, content);
}

/**
 * The folded headings a plan unfolds (their lines in the old note): the ones it changes (`changed`, D-A1c-4: a folded heading whose level changes, that is taken off, or that is replaced by another kind), and the
 * ones whose section it makes longer or shorter (a line put under it or taken from it, a heading that ended it no longer one): a fold never hides a line nobody chose. `lineOf` is a line of the old note in
 * the new one (-1: it is gone); `newSource` is the note after the plan.
 */
function foldsToDrop(ctx: EditContext, newSource: string, changed: Iterable<number>, lineOf: (line: number) => number): Set<number> {
	const { state, options } = ctx, drop = new Set<number>();
	for (const line of changed) if (options.collapsedHeadingLines.has(line)) drop.add(line);
	const rest = [...options.collapsedHeadingLines].filter(line => !drop.has(line));
	if (!rest.length) return drop;
	const model = recomputeLineModel({ lines: newSource.split("\n"), collapsedHeadingLines: new Set<number>(), normalizeLinkLabel });
	for (const line of rest) {
		const now = lineOf(line);
		if (now < 0 || (state.lineModel.lineHeadingSectionEnd[line] ?? line) - line !== (model.lineHeadingSectionEnd[now] ?? now) - now) drop.add(line);
	}
	return drop;
}
/** The note as it is shown with the folds in `drop` off (the plans build what they expect from it), and the options without those folds. */
function withoutFolds(ctx: EditContext, drop: ReadonlySet<number>): { base: PmModeDocumentState; options: EditContext["options"] } {
	if (!drop.size) return { base: ctx.state, options: ctx.options };
	const options = { ...ctx.options, collapsedHeadingLines: new Set([...ctx.options.collapsedHeadingLines].filter(line => !drop.has(line))) };
	return { base: PmModeDocumentState.build(ctx.state.source, options), options };
}

function planEdit(ctx: EditContext, checked: CheckedEdit, selection: { anchor: number; head: number }): Plan {
	// the model does not read what Markdown does of the line below (a setext heading, an HTML block, a quote joined with a callout): nothing is written that makes one the note had not (R2, R6)
	const join = joinRefusal(ctx.state, checked.after);
	if (join) return blocked(join);
	return { kind: "edit", changes: checked.changes, selection, hint: null, userEvent: "input.block", note: checked.note, checked };
}

// ------------------------------------------------------------------------------------------------------------------------------ the plans

/**
 * The plan for a block command (nothing is written here). `noop`: nothing to do (taking off a heading from lines that have none). `blocked`: the lines cannot take it (`unavailable`) or the new source would not
 * display as intended. `edit`: one change set (one change for each line it rewrites, or the lines it adds and takes away), the display it gives (checked), and where the selection goes (the same characters
 * selected; the rule's caret goes to the line after it).
 */
export function planBlockCommand(ctx: EditContext, command: BlockCommand): Plan {
	if (ctx.options.settings.plainTextView === true) return blocked("structure");
	const { state } = ctx, scanned = scan(ctx);
	const id: BlockCommandId = command.kind === "heading" || command.kind === "clearHeading" ? "heading" : command.kind === "bullet" ? "bulletList" : command.kind === "task" ? "taskList" : command.kind === "ordered" ? "orderedList" : command.kind === "quote" ? "blockquote" : command.kind === "code" ? "codeBlock" : "horizontalRule";
	if (unavailableFor(state, id, scanned) !== null) return blocked("structure");
	if (command.kind === "code") return planCode(ctx, scanned);
	if (command.kind === "rule") return planRule(ctx, scanned);
	return planLines(ctx, scanned, command);
}

function planLines(ctx: EditContext, scanned: Scan, command: BlockCommand): Plan {
	const { state } = ctx;
	const parsed: Parsed[] = [];
	for (const line of scanned.lines) {
		const p = parseLine(state, line.index, line.kind);
		if (!p) return blocked("structure");
		parsed.push(p);
	}
	// What each command does to the lines: every one of them is already the kind (taken off), or none or some (put on all).
	let rewrites: Rewrite[] = [], note: string, renumber = false;
	const each = (target: Target): Rewrite[] => parsed.flatMap(p => { const rewrite = rewriteLine(p, target); return rewrite ? [rewrite] : []; });
	switch (command.kind) {
		case "heading": {
			const off = parsed.every(p => p.kind === "heading" && p.level === command.level);
			rewrites = each(off ? { kind: "plain" } : { kind: "heading", level: command.level });
			note = `block:heading:${off ? "off" : command.level}`;
			break;
		}
		case "clearHeading":
			rewrites = each({ kind: "plain" });
			note = "block:heading:clear";
			break;
		case "bullet": case "task": case "ordered": {
			const kind = command.kind === "bullet" ? "list" : command.kind === "task" ? "task" : "olist";
			const off = parsed.every(p => p.kind === kind);
			// 1.5.0 A3a round 1 (R11): taking the list off is the one function the outline's shallowest Shift+Tab uses (what is under an item that is indented by a tab or four columns is not lost into the paragraph)
			if (off) return planUnlist(ctx, `block:${command.kind}:off`);
			rewrites = each({ kind });
			renumber = !off && kind === "olist";
			note = `block:${command.kind}:${off ? "off" : "on"}`;
			break;
		}
		case "quote": {
			const off = parsed.every(p => p.kind === "blockquote");
			rewrites = each(off ? { kind: "unquote" } : { kind: "quote" });
			note = `block:quote:${off ? "off" : "on"}`;
			break;
		}
		default: return blocked("structure");
	}
	const parsedAt = new Map(parsed.map(p => [p.index, p] as const));
	if (renumber) {
		// An ordered list is numbered from the first number each of its indents has (a line put on a list takes the number its place gives: 1 at the head of a list, the next one under another's last).
		const lines = state.lines.slice();
		for (const rewrite of rewrites) lines[rewrite.index] = rewrite.prefix + (parsedAt.get(rewrite.index)?.text ?? "").slice(rewrite.keepFrom, rewrite.bodyEnd);
		// A quote's text that reads like an item (`> 1. い`) is no item of the list: the numbering sees an empty line there (the list ends, and the line keeps its text).
		const seen = lines.map(line => /^[ \t]{0,3}>/.test(line) ? "" : line);
		const starts: number[] = [];
		let at = 0;
		for (const line of seen) { starts.push(at); at += line.length + 1; }
		const byStart = new Map<number, number>(starts.map((start, i) => [start, i]));
		const numbered = new Map<number, Rewrite>(rewrites.map(rewrite => [rewrite.index, rewrite] as const));
		for (const change of renumberOrderedList(seen.join("\n"), state.lineModel.lineBlockKinds, scanned.first, scanned.last)) {
			const index = byStart.get(change.from);
			if (index === undefined) return blocked("structure");
			const marker = /^[ \t]*(\d{1,9}[.)])/.exec(change.insert)?.[1] ?? "1.", indent = /^[ \t]*/.exec(change.insert)?.[0] ?? "";
			const known = numbered.get(index);
			if (known) {
				// A line the plan put: its prefix is the new line's text up to its own text (the number is the only thing the numbering changed).
				const p = parsedAt.get(index);
				if (!p) continue;
				numbered.set(index, { ...known, prefix: change.insert.slice(0, change.insert.length - (known.bodyEnd - known.keepFrom)), attrs: orderedAttrs(indent, marker) });
			} else {
				// A line of the list the plan did not put: only an ordered line of the display (not a quote's text that reads like one) is numbered again.
				const was = describeLine(state, index, new Set());
				const p = was.tag === "text" && was.kind === "olist" ? parseLine(state, index, "olist") : null;
				if (!p) continue;
				parsedAt.set(index, p);
				numbered.set(index, { index, prefix: change.insert.slice(0, change.insert.length - (p.text.length - p.markerEnd)), keepFrom: p.markerEnd, bodyEnd: p.text.length, attrs: orderedAttrs(indent, marker), lead: "" });
			}
		}
		rewrites = [...numbered.values()].sort((x, y) => x.index - y.index);
	}
	const changes: SourceChange[] = [];
	for (const rewrite of rewrites) {
		const p = parsedAt.get(rewrite.index);
		if (!p) return blocked("structure");
		const change = lineChange(p.from, p.text.slice(0, rewrite.keepFrom), rewrite.prefix);
		if (change) changes.push(change);
		if (rewrite.bodyEnd < p.text.length) changes.push({ from: p.from + rewrite.bodyEnd, to: p.from + p.text.length, insert: "" });
	}
	if (!changes.length) return { kind: "noop", reason: "nothing-to-change" };
	// R15: where what the command wrote and the line above or below it would be read by Markdown as one paragraph, and the note did not read so before, a line goes between them (the quote's `>` marks, or an empty line)
	const shapes = new Map<number, Shape>();
	for (const rewrite of rewrites) { const p = parsedAt.get(rewrite.index); if (p) shapes.set(rewrite.index, shapeOf(rewrite.attrs.kind, rewrite.prefix + p.text.slice(rewrite.keepFrom, rewrite.bodyEnd))); }
	const between = lazySeparators(state, shapes, scanned.first, scanned.last);
	if (between.above !== null) changes.push({ from: state.lineRanges[scanned.first - 1].to, to: state.lineRanges[scanned.first - 1].to, insert: "\n" + between.above });
	if (between.below !== null) changes.push({ from: state.lineRanges[between.belowAt].to, to: state.lineRanges[between.belowAt].to, insert: "\n" + between.below });
	const lineAfter = (line: number): number => line + (between.above !== null && line >= scanned.first ? 1 : 0) + (between.below !== null && line > between.belowAt ? 1 : 0);
	// A folded heading the plan changes loses its fold (D-A1c-4), and so does another whose section the change makes longer or shorter.
	const kindAt = new Map(scanned.lines.map(line => [line.index, line.kind] as const));
	const drop = foldsToDrop(ctx, applySourceChanges(state.source, changes), rewrites.filter(rewrite => kindAt.get(rewrite.index) === "heading").map(rewrite => rewrite.index), lineAfter);
	const { base, options: withFolds } = withoutFolds(ctx, drop);
	const children = base.blocks.map(block => block.node), cuts = new Map<number, number>();
	for (const rewrite of rewrites) {
		const index = base.sourceMap.blockIndexAtSource(base.lineRanges[rewrite.index].from), block = base.blocks[index];
		const start = base.sourceMap.pmFrom[index] + 1, content = block.node.content;
		const at = Math.max(0, Math.min(content.size, base.sourceMap.sourceToPm(base.lineRanges[rewrite.index].from + rewrite.keepFrom, 1) - start));
		cuts.set(rewrite.index, at);
		const kept = content.cut(at);
		children[index] = lineNode(rewrite.attrs, rewrite.lead ? Fragment.from(schema.text(rewrite.lead)).append(kept) : kept);
	}
	// the lines put between: the display shows them as a quote's empty line (or an empty line) of their own
	const separatorNode = (text: string): PMNode => text === "" ? emptyLine() : lineNode(quoteAttrs(text.split(">").length - 1), null);
	if (between.below !== null) children.splice(base.sourceMap.blockIndexAtSource(base.lineRanges[between.belowAt].from) + 1, 0, separatorNode(between.below));
	if (between.above !== null) children.splice(base.sourceMap.blockIndexAtSource(base.lineRanges[scanned.first].from), 0, separatorNode(between.above));
	const checked = checkedEdit(ctx, withFolds, changes, children, note, true);
	if (!checked) return blocked("structure");
	// The same shown characters stay selected: an end in a line the plan rewrote goes where the display puts that character in the new line (the blanks the line shows, then what it showed from `cut` on); the other ends move with the text.
	const rewriteAt = new Map(rewrites.map(rewrite => [rewrite.index, rewrite] as const)), length = state.source.length;
	const place = (offset: number, assoc: 1 | -1): number => {
		const line = lineAtOffset(state, offset), rewrite = rewriteAt.get(line), p = parsedAt.get(line);
		if (!rewrite || !p) return mapSourcePosition(changes, offset, assoc, length);
		const index = state.sourceMap.blockIndexAtSource(state.lineRanges[line].from);
		const start = state.sourceMap.pmFrom[index] + 1, k = Math.max(0, Math.min(state.doc.child(index).content.size, shownAt(state, offset, assoc) - start)), cut = cuts.get(line) ?? 0;
		// the shown blanks the line keeps (a plain line's or a quote's indent) stay where they are; the others (a list's indent, hidden) go before the text
		const keeps = rewrite.lead.length > 0 && (p.kind === "normal" || p.kind === "blockquote") && rewrite.lead === p.indent;
		const inside = k < cut ? (keeps ? Math.min(k, rewrite.lead.length) : rewrite.lead.length) : rewrite.lead.length + (k - cut);
		const newStart = mapSourcePosition(changes, state.lineRanges[line].from, -1, length), newIndex = checked.after.sourceMap.blockIndexAtSource(newStart);
		const size = checked.after.doc.child(newIndex).content.size;
		return checked.after.sourceMap.point(checked.after.sourceMap.pmFrom[newIndex] + 1 + Math.min(size, inside)).offset;
	};
	const { anchor, head } = ctx.selection, lo = Math.min(anchor, head), hi = Math.max(anchor, head), startAt = place(lo, 1);
	let endAt = lo === hi ? startAt : place(hi, -1);
	// R15: a range that ends at the start of the line after the run (which does not count that line) ends before the line put between, not after it: that line is outside the selection
	const next = state.lineRanges[between.belowAt + 1];
	if (between.below !== null && lo !== hi && next && hi === next.from) endAt = checked.after.lineRanges[between.belowAt + (between.above !== null ? 1 : 0)].to + 1;
	return planEdit(ctx, checked, anchor <= head ? { anchor: startAt, head: endAt } : { anchor: endAt, head: startAt });
}

/** The code block command: the lines get a fence line before and after them, or (inside a block) the block's fence lines go. */
function planCode(ctx: EditContext, scanned: Scan): Plan {
	const { state } = ctx;
	const inside = selectedCodeBlock(state, scanned);
	if (inside === "partial") return blocked("structure");
	const lineAt = (i: number) => state.lineRanges[i];
	if (inside === null) {
		// The lines go into a block: a fence before the first and one after the last, the lines as they are (their marks are text in a code block).
		const first = lineAt(scanned.first), last = lineAt(scanned.last);
		const changes: SourceChange[] = [{ from: first.from, to: first.from, insert: "```\n" }, { from: last.to, to: last.to, insert: "\n```" }];
		const drop = foldsToDrop(ctx, applySourceChanges(state.source, changes), [], line => line < scanned.first ? line : line <= scanned.last ? line + 1 : line + 2);
		// a folded heading among the lines is a code line now: its fold goes (the check of what the lines became, `foldsToDrop`, sees it as a line that is no heading)
		for (const line of scanned.lines) if (ctx.options.collapsedHeadingLines.has(line.index)) drop.add(line.index);
		const { base, options } = withoutFolds(ctx, drop);
		const fence = (): PMNode => lineNode({ kind: "code-fence", dataset: { mdKind: "code-fence" } }, null);
		const children = base.blocks.map(block => block.node), at = base.sourceMap.blockIndexAtSource(first.from), count = scanned.last - scanned.first + 1;
		const codeLines = scanned.lines.map(line => { const text = state.lines[line.index] ?? ""; return lineNode({ kind: "code", dataset: { mdKind: "code" } }, text ? Fragment.from(schema.text(text)) : null); });
		children.splice(at, count, fence(), ...codeLines, fence());
		const checked = checkedEdit(ctx, options, changes, children, "block:code:on", false);
		// The selection stays on the same text: everything in the lines is after the opening fence (4 characters) and, up to the end of the last line, before the closing one.
		const shift = (offset: number): number => offset < first.from ? offset : offset <= last.to ? offset + 4 : offset + 8;
		return checked ? planEdit(ctx, checked, { anchor: shift(ctx.selection.anchor), head: shift(ctx.selection.head) }) : blocked("structure");
	}
	// Inside a block: its fence lines go with their line breaks (a block that is not closed has its opening one only); the lines between stay and are read as the note's text. Where a line inside is then read by Markdown as
	// going on with the line above or below the block (R15), the fence's line is not taken but becomes the line put between (an empty line, or the quote's `>` marks).
	const between = fenceSeparators(state, inside.open, inside.close);
	const fences: [number, string | null][] = [[inside.open, between.above], ...(inside.close === null ? [] : [[inside.close, between.below] as [number, string | null]])];
	const gone = fences.filter(([, text]) => text === null).map(([line]) => line);
	const changes: SourceChange[] = fences.flatMap(([line, text]) => text === null ? [] : [{ from: lineAt(line).from, to: lineAt(line).to, insert: text }]);
	for (let i = 0; i < gone.length;) {
		let j = i;
		while (j + 1 < gone.length && gone[j + 1] === gone[j] + 1) j++;
		const a = gone[i], b = gone[j];
		if (b < state.lines.length - 1) changes.push({ from: lineAt(a).from, to: lineAt(b + 1).from, insert: "" });
		else if (a > 0) changes.push({ from: lineAt(a - 1).to, to: lineAt(b).to, insert: "" });
		else changes.push({ from: 0, to: lineAt(b).to, insert: "" });
		i = j + 1;
	}
	let sorted: SourceChange[];
	try { sorted = sortChanges(changes, state.source.length); } catch { return blocked("structure"); }
	const source = applySourceChanges(state.source, sorted);
	const drop = foldsToDrop(ctx, source, [], line => gone.includes(line) ? -1 : line - gone.filter(g => g < line).length);
	const { base, options } = withoutFolds(ctx, drop);
	const checked = applyCandidate(state, options, { changes: sorted, note: "block:code:off" }, source);
	// The lines between are read again (a `# あ` in the block is a heading now, three lines of a table are one block); what must be the same is every block before and after them. The blocks of the lines between are
	// the new blocks from where they start to where the line after the closing fence is now, not as many as there were lines (R5).
	const openAt = base.sourceMap.blockIndexAtSource(lineAt(inside.open).from), closeAt = inside.close === null ? base.blocks.length : base.sourceMap.blockIndexAtSource(lineAt(inside.close).from);
	let afterAt = checked.after.doc.childCount;
	if (inside.close !== null && inside.close + 1 < state.lines.length) afterAt = checked.after.sourceMap.blockIndexAtSource(mapSourcePosition(sorted, lineAt(inside.close + 1).from, 1, state.source.length));
	const innerCount = afterAt - openAt;
	if (closeAt - openAt - 1 < 0 || innerCount < 0 || afterAt > checked.after.doc.childCount) return blocked("structure");
	const innerNodes = Array.from({ length: innerCount }, (_, k) => checked.after.doc.child(openAt + k));
	const children = [...base.blocks.slice(0, openAt).map(block => block.node), ...innerNodes, ...(inside.close === null ? [] : base.blocks.slice(closeAt + 1).map(block => block.node))];
	const expected = { doc: expectedDoc(base, children) };
	if (!sameDisplay(expected, displayAfterRereads(base, checked.after, sorted), textFollowingTargets(base.doc, expected.doc))) return blocked("structure");
	return planEdit(ctx, checked, mapSelection(ctx, sorted));
}

/** The horizontal rule: a `---` line after the selection's last line (the selection's text stays, the line is not split), and the caret goes to the line after the rule. */
function planRule(ctx: EditContext, scanned: Scan): Plan {
	const { state } = ctx;
	const lines = state.lines, ranges = state.lineRanges, index = scanned.last, end = ranges[index];
	const blank = (text: string): boolean => text.trim() === "";
	// A line with text is a line of the note's text (a plain line, a heading, an item, a quote): under it a `---` would be a heading's underline. A fence, a rule, a part (a callout, a table, math, ...) has none.
	const hasText = (i: number): boolean => {
		if (i < 0 || blank(lines[i] ?? "")) return false;
		const block = state.sourceMap.blockAtSource(ranges[i].from);
		return block.type === "line" && TEXT_KINDS.has(block.kind);
	};
	const isLast = index === lines.length - 1;
	const hr = lineNode({ kind: "hr", dataset: { mdKind: "hr" } }, null);
	// what is put where: `insert` lines after the line `index` (`replaced`: the empty line itself becomes the rule)
	let change: SourceChange, caret: number, added: PMNode[], replaced = false, lineOf: (line: number) => number;
	if (!blank(lines[index] ?? "")) {
		// A line with text: a blank line, then the rule (a rule right under text is a heading's underline).
		change = { from: end.to, to: end.to, insert: isLast ? "\n\n---\n" : "\n\n---" };
		caret = end.to + 6;
		added = [emptyLine(), hr, ...(isLast ? [emptyLine()] : [])];
		lineOf = line => line <= index ? line : line + 2;
	} else if (index > 0 && !hasText(index - 1)) {
		// An empty line after no text (blank, or a line with no text): that line becomes the rule. (Not the note's first line: a `---` there is the frontmatter's opening: the rule goes under the empty line.)
		change = { from: end.from, to: end.to, insert: isLast ? "---\n" : "---" };
		caret = end.from + 4;
		added = [hr, ...(isLast ? [emptyLine()] : [])];
		replaced = true;
		lineOf = line => line;
	} else {
		// An empty line after a line with text: the rule goes under the empty line.
		change = { from: end.to, to: end.to, insert: isLast ? "\n---\n" : "\n---" };
		caret = end.to + 5;
		added = [hr, ...(isLast ? [emptyLine()] : [])];
		lineOf = line => line <= index ? line : line + 1;
	}
	const drop = foldsToDrop(ctx, applySourceChanges(state.source, [change]), [], lineOf);
	const { base, options } = withoutFolds(ctx, drop);
	const children = base.blocks.map(block => block.node), at = base.sourceMap.blockIndexAtSource(end.from);
	if (replaced) children.splice(at, 1, ...added); else children.splice(at + 1, 0, ...added);
	const checked = checkedEdit(ctx, options, [change], children, "block:rule", true);
	return checked ? planEdit(ctx, checked, { anchor: caret, head: caret }) : blocked("structure");
}
