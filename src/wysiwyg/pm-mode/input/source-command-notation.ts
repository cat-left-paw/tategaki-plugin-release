import { Fragment, type PMNode } from "../pm/prosemirror";
import type { PmModeDocumentState } from "../pm/document-state";
import { pmModeSchema as schema } from "../pm/schema";
import type { InlineMapping } from "../source/source-map";
import { isValidAozoraTcyBody } from "../../../shared/aozora-tcy";
import { lineTable, type Candidate } from "./edit-check";
import { blockEndingAt, blocked, insertionPlaces, newTransform, typedTextAt, type Plan } from "./edit-plan";
import { resolveEditTarget, type BlockedReason, type EditContext } from "./edit-target";
import { lineNotations } from "./notation-inventory";
import { NOTATION_POLICY } from "./command-policy";
import { describeLine, type LineTag } from "./source-command-block";
import { joinRefusal } from "./source-command-joins";
import { combinations, cutPlaces, firstFormatted, htmlBlockLines, locate, lineUnits, selectedText, selectedUnits, toChanges, type Choice, type Located } from "./source-command-inline";
import { sourceEndAt, sourceStartAt } from "./model-position";
import type { SourceChange } from "./source-change";

/**
 * 1.5.0 A1d (D-A1d-1 to D-A1d-9; not in Nyoze): the ruby (with emphasis dots), tate-chu-yoko (toggle) and link commands of the toolbar and the menu as pure plans, written the way the inline formats and the block
 * commands are (`source-command-inline.ts`, `source-command-block.ts`): the display the new source must give is decided first (the selected characters in a ruby, in a tate-chu-yoko, with a link; or the ruby's reading
 * changed, the notation taken off), candidates are source edits at the places between the shown characters, and the first one whose re-read display is exactly that and that keeps every notation is written;
 * where none is, nothing is. The format clearing is in `source-command-clear.ts`.
 */

/** Why a command cannot be used on the selection now (a word for the label); the plan then writes nothing. */
export type NotationUnavailable = "no-selection" | "multi-line" | "not-text" | "has-atom" | "plain-text" | "html" | "splits"
	/** an end of the selection is inside a ruby's base or a tate-chu-yoko (D14), or between two of them */
	| "partial-box"
	| "ruby-off"
	/** the selection holds a ruby that is not the whole of it */
	| "has-ruby"
	| "in-code"
	| "blank"
	/** the selection holds, or the caret is in, a link, a wikilink, an embed or a footnote */
	| "in-link"
	/** the selection holds a tate-chu-yoko (the ruby command's base cannot) */
	| "has-tcy"
	/** an end of a selection that came from outside cuts a character that is more than one code point (a combining mark, a variation selector) */
	| "split-char"
	/** the lines the block commands do not go on, named as they are (R10): the frontmatter, a part (a table, math, a callout, an image), folded lines, a rule, a definition, a code block */
	| "frontmatter" | "part" | "folded" | "rule" | "definition" | "code";
export type NotationId = "link" | "ruby" | "tcy" | "clearFormatting";
export interface NotationReading { readonly unavailable: NotationUnavailable | null; readonly active: boolean }
export type NotationReadings = Readonly<Record<NotationId, NotationReading>>;
export const NOTATION_IDS: readonly NotationId[] = ["link", "ruby", "tcy", "clearFormatting"];

const NONE: NotationReading = { unavailable: null, active: false };
export const NO_NOTATION_READINGS: NotationReadings = { link: NONE, ruby: NONE, tcy: NONE, clearFormatting: NONE };

/** A ruby or a tate-chu-yoko of the selected line. */
export interface Box { readonly kind: "ruby" | "tcy"; readonly from: number; readonly to: number; readonly node: PMNode; readonly inline: InlineMapping }
/** The ruby and tate-chu-yoko boxes of the line that lie (at least partly) in model range `[from, to)`. */
export function boxesIn(at: Pick<Located, "block" | "line" | "lineStart">, from: number, to: number): Box[] {
	const out: Box[] = [];
	at.line.forEach((child, offset) => {
		const start = at.lineStart + offset, end = start + child.nodeSize, name = child.type.name;
		if (end <= from || start >= to || (name !== "ruby" && name !== "tcy")) return;
		const inline = at.block.inlines.find(item => item.pmFrom === start && item.kind === name);
		if (inline) out.push({ kind: name, from: start, to: end, node: child, inline });
	});
	return out;
}

/**
 * The ruby that follows `removed` in the source with nothing between them and has no `｜` of its own (`東京《とうきょう》都《と》`: the base of the second is the one kanji `都` because the first ruby's `《》` ends the
 * run before it): where the first is taken off, that base would run back over the kanji the first one had, so the second needs the `｜` the first one had no use for (R9). Null where there is none, or the follower
 * is taken off too.
 */
export function rubyFollower(block: Pick<Located["block"], "inlines">, removed: InlineMapping, alsoRemoved: readonly InlineMapping[] = []): InlineMapping | null {
	return block.inlines.find(item => item.kind === "ruby" && item.from === removed.to && item.baseFrom === item.from && !alsoRemoved.includes(item)) ?? null;
}

/** Whether a text of the line's content (also inside a ruby or a tate-chu-yoko) in `[from, to)` has the mark `name`. */
export function anyMark(at: Pick<Located, "line" | "lineStart">, from: number, to: number, name: string): boolean {
	let found = false;
	const visit = (node: PMNode, start: number): void => {
		const end = start + node.nodeSize;
		if (end <= from || start >= to) return;
		if (node.isText) { if (node.marks.some(mark => mark.type.name === name)) found = true; return; }
		node.forEach((child, offset) => visit(child, start + 1 + offset));
	};
	at.line.forEach((child, offset) => visit(child, at.lineStart + offset));
	return found;
}
/** The reason named for what a line is, for a line the commands do not go on (what `describeLine` tags it). */
const LINE_REASON: Readonly<Partial<Record<LineTag, NotationUnavailable>>> = { frontmatter: "frontmatter", part: "part", folded: "folded", rule: "rule", definition: "definition", html: "html", code: "code", fence: "code" };
/** What the line at the start of the selection is, as the reason of a command that does not go on it (generic where it is a line of text, such as a selection of a marker only). */
function lineReason(ctx: EditContext): NotationUnavailable {
	const { state } = ctx, block = state.sourceMap.blockAtSource(Math.min(ctx.selection.anchor, ctx.selection.head));
	return LINE_REASON[describeLine(state, block.startLine, htmlBlockLines(state, block.startLine, block.startLine)).tag] ?? "not-text";
}
/** The reason a target that cannot be edited gives (the same words as `locate`'s: an atom's end is no text, a cut inside a ruby or a tate-chu-yoko, a cut inside a character). */
function blockedReason(ctx: EditContext, reason: BlockedReason): NotationUnavailable {
	if (reason === "partial-atom" || reason === "atom-neighbor" || reason === "gap") return lineReason(ctx);
	return reason === "structure" ? "split-char" : "partial-box";
}
type RangeOf = { readonly at: Located; readonly boxes: readonly Box[]; readonly selected: ReturnType<typeof selectedUnits> } | { readonly reason: NotationUnavailable };

/** The line and the selection in it, for the commands that work on one line of text (D-A1d-3): the reason where they cannot be used. */
function rangeOf(ctx: EditContext): RangeOf {
	const located = locate(ctx);
	if (located.kind === "unavailable") { const reason = located.reason === "backtick" ? "not-text" : located.reason; return { reason: reason === "not-text" ? lineReason(ctx) : reason }; }
	if (located.kind === "blocked") return { reason: located.reason === "structure" ? "split-char" : "partial-box" };
	// the lines a block command does not go on are not the notation commands' either (a definition, a folded line, ...)
	const tag = describeLine(ctx.state, located.block.startLine, new Set()).tag;
	if (tag !== "text") return { reason: LINE_REASON[tag] ?? "not-text" };
	return { at: located, boxes: boxesIn(located, located.from, located.to), selected: selectedUnits(lineUnits(located, "code"), located.from, located.to) };
}

/** Whether the selection (source `[start, end)`) touches a notation that is a link, a wikilink, an embed, an image or a footnote, or has a link mark. */
function touchesLink(ctx: EditContext, at: Located): boolean {
	const { state } = ctx, block = at.block, start = sourceStartAt(block, at.from), end = sourceEndAt(block, at.to);
	if (anyMark(at, at.from, at.to, "link")) return true;
	return lineNotations(state.source.slice(block.from, block.to), block.from, lineTable(state).defined).some(element => element.from < end && start < element.to);
}

/** The commands' readings for the selection now (nothing is written): what each cannot be used for, and whether the tate-chu-yoko button is on (the selection touches one). */
export function readNotationCommands(ctx: EditContext): NotationReadings {
	const plain = ctx.options.settings.plainTextView === true, caret = ctx.selection.anchor === ctx.selection.head;
	const off = (reason: NotationUnavailable): NotationReading => ({ unavailable: reason, active: false });
	const link = caret ? readLinkCaret(ctx, plain) : null;
	if (caret) return { link: link ?? NONE, ruby: off("no-selection"), tcy: off("no-selection"), clearFormatting: off("no-selection") };
	const target = resolveEditTarget(ctx);
	// the format clearing: any selection of text lines (a whole-note one too); an end inside a ruby or a tate-chu-yoko is refused
	const clear: NotationReading = plain ? off("plain-text") : target.kind === "blocked" ? off(blockedReason(ctx, target.reason)) : NONE;
	const range = rangeOf(ctx);
	if ("reason" in range) {
		const reason = range.reason;
		// an end of the selection that cuts a notation is refused for the clearing too, in one line (`splits`) and in the first and the last of many (R3)
		const splits = !plain && clear.unavailable === null && (reason === "splits" || (reason === "multi-line" && clearSplits(ctx)));
		return { link: off(reason), ruby: off(reason), tcy: off(reason), clearFormatting: reason === "no-selection" ? off("no-selection") : splits ? off("splits") : clear };
	}
	const { at, boxes, selected } = range, inCode = selected.some(unit => unit.marked);
	const tcyActive = boxes.some(box => box.kind === "tcy");
	const text = shownText(at);
	let ruby: NotationReading;
	if (NOTATION_POLICY.rubyNeedsRubyDisplay && ctx.options.settings.enableRuby !== true) ruby = off("ruby-off");
	else if (/^\s*$/.test(text)) ruby = off("blank");
	else if (selected.some(unit => unit.kind === "other")) ruby = off("has-atom");
	else if (boxes.some(box => box.kind === "tcy")) ruby = off("has-tcy");
	else if (boxes.length && !exactRuby(at, boxes, selected)) ruby = off("has-ruby");
	else ruby = inCode ? off("in-code") : NONE;
	const tcy: NotationReading = tcyActive ? { unavailable: null, active: true } : inCode ? off("in-code") : NONE;
	let linkReading: NotationReading;
	if (selected.some(unit => unit.kind === "other")) linkReading = off("has-atom");
	else if (/^\s*$/.test(text)) linkReading = off("blank");
	else if (NOTATION_POLICY.linkRefusesWhereALinkIs && touchesLink(ctx, at)) linkReading = off("in-link");
	else linkReading = inCode ? off("in-code") : NONE;
	return { link: linkReading, ruby, tcy, clearFormatting: clear };
}

/**
 * Whether an end of a selection cuts a notation (R3): a selection of one line is read as `locate` reads it; of many lines, the first line from the start to its end and the last from its start to the end are (the lines
 * between are whole). A selection with an end that is not in a line of text has none to cut.
 */
export function clearSplits(ctx: EditContext): boolean {
	const target = resolveEditTarget(ctx);
	if (target.kind !== "range") return false;
	const { state } = ctx, map = state.sourceMap, { from, to } = target;
	const first = map.blockAtPm(map.pmFrom[map.blockIndexAtPm(from)]), last = blockEndingAt(state, to);
	const segments: [number, number][] = [];
	if (first.type === "line") segments.push([from, last === first ? to : first.pmTo - 1]);
	if (last.type === "line" && last !== first) segments.push([last.pmFrom + 1, to]);
	for (const [a, b] of segments) {
		if (a >= b) continue;
		const pa = map.point(a), pb = map.point(b);
		const found = locate({ state, options: ctx.options, selection: { anchor: pa.offset, head: pb.offset }, anchorHint: pa, headHint: pb });
		if (found.kind === "unavailable" && found.reason === "splits") return true;
	}
	return false;
}

/** The shown characters of the selection (an atom is one `\u0000`). */
function shownText(at: Located): string { return selectedText(at, at.from, at.to); }

/** The selection is exactly one ruby (its outer edges, which is also the base chosen whole: D14 moves the inner edges out). */
function exactRuby(at: Located, boxes: readonly Box[], selected: ReturnType<typeof selectedUnits>): boolean {
	return boxes.length === 1 && boxes[0].kind === "ruby" && selected.length === 1 && boxes[0].from === at.from && boxes[0].to === at.to;
}

/** The link's reading at a caret: the caret may not be inside a link's text or in code, nor in a line the commands do not go on. */
function readLinkCaret(ctx: EditContext, plain: boolean): NotationReading | null {
	const off = (reason: NotationUnavailable): NotationReading => ({ unavailable: reason, active: false });
	if (plain) return off("plain-text");
	const target = resolveEditTarget(ctx);
	if (target.kind !== "caret") return off("not-text");
	const { state } = ctx, $pos = state.doc.resolve(target.pos);
	if ($pos.parent.type.name !== "line") return off("not-text");
	const block = state.sourceMap.blockAtPm(state.sourceMap.pmFrom[state.sourceMap.blockIndexAtPm(target.pos)]);
	if (block.type !== "line") return off("not-text");
	const tag = describeLine(state, block.startLine, htmlBlockLines(state, block.startLine, block.startLine)).tag;
	if (tag !== "text") return off(LINE_REASON[tag] ?? "not-text");
	const before = $pos.nodeBefore, after = $pos.nodeAfter;
	const has = (node: PMNode | null | undefined, name: string): boolean => !!node?.isText && node.marks.some(mark => mark.type.name === name);
	if (NOTATION_POLICY.linkRefusesWhereALinkIs && has(before, "link") && has(after, "link")) return off("in-link");
	if (has(before, "code") && has(after, "code")) return off("in-code");
	return NONE;
}

// ------------------------------------------------------------------------------------------------------------------------------ the dialogs' targets

/**
 * What the ruby dialog shows (D-A1d-4): the text it makes the base of (the shown characters of the selection), and, where the selection is exactly one ruby, its reading now (the dialog opens with it). Null where the
 * command cannot be used.
 */
export function rubyTarget(ctx: EditContext): { readonly text: string; readonly reading: string } | null {
	const range = rangeOf(ctx);
	if ("reason" in range || readNotationCommands(ctx).ruby.unavailable) return null;
	const { at, boxes, selected } = range;
	if (boxes.length && exactRuby(at, boxes, selected)) return { text: boxes[0].node.textContent, reading: String(boxes[0].node.attrs.reading ?? "") };
	return { text: shownText(at), reading: "" };
}
/** What the link dialog shows: the shown characters of the selection (empty at a caret: the dialog asks for them), or null where the command cannot be used. */
export function linkTarget(ctx: EditContext): { readonly text: string } | null {
	if (readNotationCommands(ctx).link.unavailable) return null;
	if (ctx.selection.anchor === ctx.selection.head) return { text: "" };
	const range = rangeOf(ctx);
	return "reason" in range ? null : { text: shownText(range.at) };
}

// ------------------------------------------------------------------------------------------------------------------------------ the plans

const isSpace = (ch: string): boolean => /\s/.test(ch);

type Segmenter = { segment(text: string): Iterable<{ segment: string }> };
let segmenter: Segmenter | null = null;
/** The characters of a text as a person counts them (R7): a letter with its combining marks (an NFD voiced mark, a variation selector) and a surrogate pair are one, as the model's own cut of a text is (`model-position.ts`). */
function charactersOf(text: string): string[] {
	if (!segmenter) {
		const Ctor = (Intl as unknown as { Segmenter?: new (locale: string, options: { granularity: "grapheme" }) => Segmenter }).Segmenter;
		if (!Ctor) return Array.from(text);
		segmenter = new Ctor("ja", { granularity: "grapheme" });
	}
	return Array.from(segmenter.segment(text), part => part.segment);
}

/** The candidates of source edits at the places between shown characters: the `put` choices, nearest to the text first (an open mark goes before the text it opens, a close one after). */
function putAt(source: string, at: Located, pos: number, open: boolean, text: string): Choice {
	return cutPlaces(source, at.block, pos, open).map(place => ({ kind: "put" as const, at: place, text }));
}

/** The one plan an edit-plan result of these commands has: the changes, the display checked, and the two ends of the selection (display positions: the same shown characters, or the notation written). */
function editOf(before: PmModeDocumentState, checked: NonNullable<ReturnType<typeof firstFormatted>>, forward: boolean, fromPm: number, toPm: number, note: string): Plan {
	// the line below must not be read another way by Markdown for what this wrote (a setext underline, an HTML block, a callout; R2, R6)
	const join = joinRefusal(before, checked.after);
	if (join) return blocked(join);
	const start = checked.after.sourceMap.point(fromPm), end = checked.after.sourceMap.point(toPm);
	const anchor = forward ? start : end, head = forward ? end : start;
	return { kind: "edit", changes: checked.changes, selection: { anchor: anchor.offset, head: head.offset }, hint: null, hints: { anchor, head }, userEvent: "input.format", note: `${note}:${checked.note}`, checked };
}

const ruby = (reading: string, content: Fragment | PMNode): PMNode => schema.nodes.ruby.create({ reading }, content);

/**
 * The ruby command (D-A1d-4): `reading` is what the dialog gave (empty: take a ruby off, or do nothing where there is none), `dot` that it is an emphasis dot (the same dot on every character that is not a blank: `｜字《・》`).
 *  - the selection is exactly one ruby: the reading is changed in the ruby's own `《》` (the `｜` stays as it is), taken off (the notation goes, the base stays) when empty, or the dots replace the ruby
 *  - else the selected characters are the base of a new ruby `｜base《reading》` (a dot: one ruby for each character)
 */
export function planRuby(ctx: EditContext, given: string, dot: boolean): Plan {
	// an emphasis dot with no character chosen is `・` (as the old writing mode's)
	const reading = dot && given === "" ? "・" : given;
	const range = rangeOf(ctx);
	if ("reason" in range) return blocked("structure");
	if (readNotationCommands(ctx).ruby.unavailable) return blocked("structure");
	const { at, boxes, selected } = range, { state, options } = ctx, source = state.source;
	const tr = newTransform(state), exact = boxes.length > 0 && exactRuby(at, boxes, selected) ? boxes[0] : null;
	const first = sourceStartAt(at.block, at.from), intent = { from: first, to: first, insert: false };
	const candidates: Candidate[] = [];
	let endPm = at.to;
	if (exact && !dot) {
		const inline = exact.inline;
		if (reading.trim() === "") {
			// the notation goes, the base stays
			tr.replaceWith(exact.from, exact.to, exact.node.content);
			endPm = at.to - 2;
			const changes: SourceChange[] = [];
			if (inline.baseFrom > inline.from) changes.push({ from: inline.from, to: inline.baseFrom, insert: "" });
			changes.push({ from: inline.baseTo, to: inline.to, insert: "" });
			candidates.push({ changes, note: "ruby:remove" });
			// the same with the `｜` that the ruby after it needs, where it has none of its own (R9): the display check takes the first that reads as the base text
			if (rubyFollower(at.block, inline)) candidates.push({ changes: [...changes.slice(0, -1), { from: inline.baseTo, to: inline.to, insert: "｜" }], note: "ruby:remove+delimiter" });
		} else {
			if (source[inline.baseTo] !== "《" || source[inline.to - 1] !== "》") return blocked("structure");
			tr.setNodeMarkup(exact.from, undefined, { reading });
			if (String(exact.node.attrs.reading) === reading) return { kind: "noop", reason: "same-reading" };
			candidates.push({ changes: [{ from: inline.baseTo + 1, to: inline.to - 1, insert: reading }], note: "ruby:reading" });
		}
	} else {
		if (reading.trim() === "" && !dot) return { kind: "noop", reason: "empty-reading" };
		// the characters (the base, or the ruby's base text that the dots replace)
		const content = exact ? exact.node.content : at.line.content.cut(at.from - at.lineStart, at.to - at.lineStart);
		if (dot) {
			const nodes: PMNode[] = [], lists: Choice[] = [];
			let pos = exact ? exact.from : at.from, opens = 0;
			content.forEach(node => {
				if (!node.isText) return;
				for (const ch of charactersOf(node.text ?? "")) {
					if (isSpace(ch)) nodes.push(schema.text(ch, node.marks));
					else {
						nodes.push(ruby(reading, schema.text(ch, node.marks)));
						if (!exact) { lists.push(putAt(source, at, pos, true, "｜")); lists.push(putAt(source, at, pos + ch.length, false, `《${reading}》`)); opens++; }
					}
					pos += ch.length;
				}
			});
			if (exact) {
				// the dots replace the ruby: each character of its base, with no marks of its own in the source
				const text = charactersOf(exact.node.textContent).map(ch => isSpace(ch) ? ch : `｜${ch}《${reading}》`).join("");
				tr.replaceWith(exact.from, exact.to, Fragment.fromArray(nodes));
				endPm = exact.from + nodes.reduce((sum, node) => sum + node.nodeSize, 0);
				candidates.push({ changes: [{ from: exact.inline.from, to: exact.inline.to, insert: text }], note: "ruby:dots-replace" });
			} else {
				if (!opens) return { kind: "noop", reason: "blanks-only" };
				tr.replaceWith(at.from, at.to, Fragment.fromArray(nodes));
				endPm = at.from + nodes.reduce((sum, node) => sum + node.nodeSize, 0);
				for (const pieces of combinations(lists)) { const changes = toChanges(source, pieces); if (changes?.length) candidates.push({ changes, note: "ruby:dots" }); }
			}
		} else {
			tr.replaceWith(at.from, at.to, ruby(reading, content));
			endPm = at.from + content.size + 2;
			const lists: Choice[] = [putAt(source, at, at.from, true, "｜"), putAt(source, at, at.to, false, `《${reading}》`)];
			for (const pieces of combinations(lists)) { const changes = toChanges(source, pieces); if (changes?.length) candidates.push({ changes, note: "ruby:new" }); }
		}
	}
	const checked = firstFormatted(state, options, candidates, { doc: tr.doc }, intent, at.index);
	if (!checked) return blocked("structure");
	return editOf(ctx.state, checked, ctx.selection.anchor <= ctx.selection.head, at.from, endPm, "ruby");
}

/**
 * The tate-chu-yoko command (D-A1d-5): where the selection touches a tate-chu-yoko, its `｟｠` go (every one it touches); else the selected characters become one (`｟body｠`) when they are 1 to 4 half-width
 * letters, digits, `!` or `?`. A selection that cannot be one is a `noop` with the reason `invalid-tcy` (the view says it in the old mode's words).
 */
export function planTcy(ctx: EditContext): Plan {
	const range = rangeOf(ctx);
	if ("reason" in range) return blocked("structure");
	const { at, boxes } = range, { state, options } = ctx, source = state.source;
	const touched = boxes.filter(box => box.kind === "tcy"), tr = newTransform(state);
	const first = sourceStartAt(at.block, at.from), intent = { from: first, to: first, insert: false };
	const candidates: Candidate[] = [];
	let endPm = at.to;
	if (touched.length) {
		const changes: SourceChange[] = [];
		for (const box of [...touched].reverse()) { tr.replaceWith(box.from, box.to, box.node.content); endPm -= 2; }
		for (const box of touched) {
			changes.push({ from: box.inline.from, to: box.inline.baseFrom, insert: "" });
			changes.push({ from: box.inline.baseTo, to: box.inline.to, insert: "" });
		}
		candidates.push({ changes, note: "tcy:remove" });
	} else {
		if (readNotationCommands(ctx).tcy.unavailable) return blocked("structure");
		const text = shownText(at);
		if (boxes.length || !isValidAozoraTcyBody(text)) return { kind: "noop", reason: "invalid-tcy" };
		tr.replaceWith(at.from, at.to, schema.nodes.tcy.create(null, at.line.content.cut(at.from - at.lineStart, at.to - at.lineStart)));
		endPm = at.to + 2;
		const lists: Choice[] = [putAt(source, at, at.from, true, "｟"), putAt(source, at, at.to, false, "｠")];
		for (const pieces of combinations(lists)) { const changes = toChanges(source, pieces); if (changes?.length) candidates.push({ changes, note: "tcy:new" }); }
	}
	const checked = firstFormatted(state, options, candidates, { doc: tr.doc }, intent, at.index, true);
	if (!checked) return blocked("structure");
	return editOf(ctx.state, checked, ctx.selection.anchor <= ctx.selection.head, at.from, endPm, "tcy");
}

/**
 * The ways a link's text and target are written so that the display reads them as given (the plain form first): the text's `\`, `[` and `]` escaped (only where the text is typed), the target in `<>` when it has a
 * blank or a parenthesis. The display check takes the first that is read as given.
 */
function linkForms(url: string, text: string | null): { text: string | null; open: string; close: string }[] {
	// the text as typed, with `\`, `[` and `]` escaped, and with every ASCII punctuation mark escaped (a text of marks, `**x**`, is the characters it shows: R12); the forms that differ, the plain one first
	const shownForms = text === null ? [null] : [...new Set<string>([text, text.replace(/([\\[\]])/g, "\\$1"), text.replace(/[!-/:-@[-`{-~]/g, "\\$&")])];
	const targets = [url, ...(/[\s()<>]/.test(url) ? [`<${url.replace(/[<>]/g, "")}>`] : [])];
	const out: { text: string | null; open: string; close: string }[] = [];
	for (const target of targets) for (const shown of shownForms) out.push({ text: shown, open: "[", close: `](${target})` });
	return out;
}

/**
 * The link command (D-A1d-8): a Markdown link `[text](url)`. With a selection, the selected characters (their source, the formats' marks inside included) are the link's text; at a caret the text the dialog gave is
 * inserted with the link. The shown characters of the link are selected afterwards.
 */
export function planLink(ctx: EditContext, url: string, text: string | null): Plan {
	if (url.trim() === "") return { kind: "noop", reason: "empty-url" };
	const { state, options } = ctx, source = state.source, caret = ctx.selection.anchor === ctx.selection.head;
	if (readNotationCommands(ctx).link.unavailable) return blocked("structure");
	const mark = schema.marks.link.create({ href: url }), tr = newTransform(state);
	if (!caret) {
		const range = rangeOf(ctx);
		if ("reason" in range) return blocked("structure");
		const { at } = range, first = sourceStartAt(at.block, at.from), intent = { from: first, to: first, insert: false };
		tr.addMark(at.from, at.to, mark);
		const candidates: Candidate[] = [];
		for (const form of linkForms(url, null)) {
			const lists: Choice[] = [putAt(source, at, at.from, true, form.open), putAt(source, at, at.to, false, form.close)];
			for (const pieces of combinations(lists)) { const changes = toChanges(source, pieces); if (changes?.length) candidates.push({ changes, note: "link:selection" }); }
		}
		const checked = firstFormatted(state, options, candidates, { doc: tr.doc }, intent, at.index);
		return checked ? editOf(ctx.state, checked, ctx.selection.anchor <= ctx.selection.head, at.from, at.to, "link") : blocked("structure");
	}
	// a caret: the text (the dialog's; its address when empty) is put where the caret is, with the link
	const target = resolveEditTarget(ctx);
	if (target.kind !== "caret") return blocked("structure");
	const shown = text && text.length ? text : url;
	if (/[\n\r]/.test(shown) || /[\n\r]/.test(url)) return blocked("newline-in-payload");
	const block = state.sourceMap.blockAtPm(state.sourceMap.pmFrom[state.sourceMap.blockIndexAtPm(target.pos)]);
	if (block.type !== "line") return blocked("structure");
	const typed = typedTextAt(state.doc, target.pos, shown);
	tr.insert(target.pos, schema.text(shown, [...typed.marks, mark]));
	const places = insertionPlaces(ctx, block, target.pos, false);
	const candidates: Candidate[] = [];
	for (const form of linkForms(url, shown)) for (const place of places.places) candidates.push({ changes: [{ from: place, to: place, insert: `[${form.text ?? shown}${form.close}` }], note: "link:insert" });
	const index = state.sourceMap.blockIndexAtPm(target.pos);
	const checked = firstFormatted(state, options, candidates, { doc: tr.doc }, places.intent, index);
	if (!checked) return blocked("structure");
	return editOf(ctx.state, checked, true, target.pos, target.pos + shown.length, "link");
}
