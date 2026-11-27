// 1.5.0 A3e (D-A3e-3, D-A3e-4, D-A3e-6, D-A3e-7). The headings the new writing mode's own outline lists, which heading the caret is in, and the folds of the list. Pure: no DOM, no Obsidian, no CodeMirror; the
// view's line model (`pm/document-state.ts`) is read, so the list follows what is typed without Obsidian's metadata cache.
// Origin: the two rules below are Nyoze's, written over this plugin's types:
//   `resolveVisibleOutlineItems` of src/ui/utils/outlineVisibility.ts @ b8c6c074 (2026-10-06): a heading under a folded heading of a smaller level number is not listed (`visibleOutlineItems`, over the index of
//     a heading in the list where Nyoze has the heading's position in the document);
//   `resolveActiveHeadingIndex` of src/editor-core/features/outlineTracking.ts @ b8c6c074: the last heading that is at or before the caret (`activeHeadingIndex`, a binary search where Nyoze loops).
// The rest is new for 1.5.0 (not in Nyoze): which lines are headings (the line model's own: a `normal` line with an ATX heading, so a `#` in a code block, a formula or the frontmatter is none), the text the
// heading shows, and the keys that keep a fold of the list where the list was made again.
import type { SoTLineModelState } from "../../sot/sot-line-model";
import { buildLinePresentation } from "../source/line-segments";
import type { PmModeDocumentState } from "../pm/document-state";

/** The part of the document state the outline reads. */
export type OutlineState = Pick<PmModeDocumentState, "lines" | "lineRanges" | "lineModel" | "options">;

export interface OutlineItem {
	/** The heading's line (0-based). */
	readonly line: number;
	/** 1 to 6: the number of `#`. */
	readonly level: number;
	/** What the heading shows: the marker, the notation's signs and a ruby's reading are not in it. Empty for a heading with no text (the list says "untitled"). */
	readonly text: string;
	/** The offset of the line's first character. */
	readonly from: number;
	/** The offset of the heading's first shown character (after `# `): where a jump puts the caret. */
	readonly textFrom: number;
	/** Whether the heading is folded in the note (the view's own fold, not the list's). */
	readonly folded: boolean;
}

const MARKER = /^(#{1,6})([ \t]+)/;

/** The line model's "hidden by a folded heading" of every line, read as "not hidden": a heading that a fold hides still has its text in the list (the display hides the line's text, so its reading is empty). */
const NOT_HIDDEN: (number | null)[] = new Proxy([] as (number | null)[], { get: (target, key): unknown => typeof key === "string" && /^\d+$/.test(key) ? null : Reflect.get(target, key) });

/**
 * The text each heading line shows, kept between the lists (a heading that did not change is not read again). The text depends on the line and on the document's references (a link written as a
 * reference, a footnote) and on the Ruby setting, so what is kept is dropped when those change. Two things are kept: the texts by the line (at most `LIMIT`), and the last list's headings in order, so that a
 * change of a body line (the same headings in the same order: what is typed nearly always) is a comparison of each heading's line with the last one's, with no reading of any heading.
 */
export class OutlineTextCache {
	private static readonly LIMIT = 4000;
	private readonly texts = new Map<string, string>();
	private context = "";
	private ruby = true;
	private last: { sources: string[]; levels: number[]; markers: number[]; texts: string[] } | null = null;
	/** How many headings were read from the line (not from the cache): for the tests. */
	reads = 0;
	private text(state: OutlineState, line: number, source: string): string {
		const cached = this.texts.get(source);
		if (cached !== undefined) return cached;
		this.reads++;
		// (a heading that a fold of the note hides is read as if it were shown: the copy of the model differs only in that field, and only for those headings)
		const model: SoTLineModelState = state.lineModel.lineHeadingHiddenBy[line] !== null ? { ...state.lineModel, lineHeadingHiddenBy: NOT_HIDDEN } : state.lineModel;
		const presentation = buildLinePresentation({ lineIndex: line, lineFrom: state.lineRanges[line].from, lineText: source }, model, { enableRuby: this.ruby, plainTextView: false });
		const text = presentation.segments.map(segment => segment.text).join("").trim();
		if (this.texts.size >= OutlineTextCache.LIMIT) this.texts.clear();
		this.texts.set(source, text);
		return text;
	}
	/** The headings of `state` in order (`collectOutlineItems`). */
	collect(state: OutlineState): OutlineItem[] {
		const items: OutlineItem[] = [], ends = state.lineModel.lineHeadingSectionEnd, enableRuby = state.options.settings.enableRuby, collapsed = state.lineModel.collapsedHeadingLines;
		const context = contextKey(state);
		if (context !== this.context || enableRuby !== this.ruby) { this.texts.clear(); this.last = null; this.context = context; this.ruby = enableRuby; }
		const before = this.last, sources: string[] = [], levels: number[] = [], markers: number[] = [], texts: string[] = [];
		for (let line = 0; line < ends.length; line++) {
			if (ends[line] === null || ends[line] === undefined) continue;
			const source = state.lines[line] ?? "", k = sources.length;
			let level: number, marker: number, text: string;
			if (before && k < before.sources.length && before.sources[k] === source) { level = before.levels[k]; marker = before.markers[k]; text = before.texts[k]; }
			else {
				const found = MARKER.exec(source);
				if (!found) continue;
				level = found[1].length; marker = found[0].length; text = this.text(state, line, source);
			}
			sources.push(source); levels.push(level); markers.push(marker); texts.push(text);
			const from = state.lineRanges[line].from;
			items.push({ line, level, text, from, textFrom: from + marker, folded: collapsed.has(line) });
		}
		this.last = { sources, levels, markers, texts };
		return items;
	}
}
/** What a line's reading can depend on besides the line: the document's link references and footnotes (small maps; the key is made only when there are any). */
function contextKey(state: OutlineState): string {
	const model = state.lineModel;
	if (model.linkReferenceMap.size === 0 && model.footnoteDefinitionOrder.size === 0 && model.footnoteDefinitionText.size === 0) return "";
	return JSON.stringify([[...model.linkReferenceMap], [...model.footnoteDefinitionOrder], [...model.footnoteDefinitionText]]);
}

/**
 * The headings of the note in the order of the note (D-A3e-3): the lines of the line model that are headings (an ATX heading on a `normal` line; the lines in a code block, a formula, the frontmatter, a quote
 * or a table are not, and a heading that a fold hides is). The text is what the heading shows (D-A3e-3): the display's own reading of the line, with the ruby shown as its base text.
 */
export function collectOutlineItems(state: OutlineState, cache: OutlineTextCache = new OutlineTextCache()): OutlineItem[] {
	return cache.collect(state);
}

/** What the list shows of the headings: their levels and texts in order. The list is made again when this differs (a line that is not a heading, a heading's line number, a fold of the note do not). */
export function outlineSignature(items: readonly OutlineItem[]): string {
	let key = "";
	for (const item of items) key += item.level + "\u0000" + item.text + "\u0001";
	return key;
}

/**
 * The index (in `items`) of the heading the caret is in: the last heading at or before the caret; -1 before the first (D-A3e-4). A binary search: it is asked at every selection change.
 */
export function activeHeadingIndex(items: readonly OutlineItem[], caret: number): number {
	let lo = 0, hi = items.length - 1, found = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (items[mid].from <= caret) { found = mid; lo = mid + 1; } else hi = mid - 1;
	}
	return found;
}

/** Whether the heading at `index` has a heading under it (a deeper one before the next of its level or above): the ones the list can fold. */
export function hasChildren(items: readonly OutlineItem[], index: number): boolean {
	return index + 1 < items.length && items[index + 1].level > items[index].level;
}

/** 1.5.0 A5 (D-A5-10): the lines under the heading at `index`, as `from` (the line after the heading) up to `to` (the next heading's line, whatever its level, or the end of the note): where its opening text is read. */
export function openingRange(items: readonly OutlineItem[], index: number, lineCount: number): { from: number; to: number } {
	return { from: items[index].line + 1, to: index + 1 < items.length ? items[index + 1].line : lineCount };
}

export interface VisibleOutlineItem { readonly item: OutlineItem; readonly index: number }
/** The headings the list shows with `folded` (indexes into `items`) folded in the list (D-A3e-6): Nyoze's `resolveVisibleOutlineItems`. */
export function visibleOutlineItems(items: readonly OutlineItem[], folded: ReadonlySet<number>): VisibleOutlineItem[] {
	const visible: VisibleOutlineItem[] = [], foldedLevels: number[] = [];
	items.forEach((item, index) => {
		while (foldedLevels.length > 0 && foldedLevels[foldedLevels.length - 1] >= item.level) foldedLevels.pop();
		if (foldedLevels.length > 0) return;
		visible.push({ item, index });
		if (folded.has(index) && hasChildren(items, index)) foldedLevels.push(item.level);
	});
	return visible;
}

/** The row that stands for the heading the caret is in: the heading itself, or, where the list hides it under a fold, the folded heading that hides it. -1: none. */
export function visibleActiveIndex(visible: readonly VisibleOutlineItem[], active: number): number {
	let found = -1;
	for (const entry of visible) { if (entry.index > active) break; found = entry.index; }
	return active < 0 ? -1 : found;
}

/** The key of each heading that stays the same when a heading is added or removed elsewhere: its level, its text and which of the headings of that level and text it is. */
function foldKeys(items: readonly OutlineItem[]): string[] {
	const seen = new Map<string, number>();
	return items.map(item => { const base = item.level + "\u0000" + item.text, n = seen.get(base) ?? 0; seen.set(base, n + 1); return base + "\u0000" + n; });
}
/** The folds of the list after the list was made again: a heading that is in both lists (by `foldKeys`) is folded as it was. */
export function remapFolded(before: readonly OutlineItem[], folded: ReadonlySet<number>, after: readonly OutlineItem[]): Set<number> {
	if (folded.size === 0) return new Set();
	const was = new Set<string>(), keys = foldKeys(before);
	for (const index of folded) if (keys[index] !== undefined) was.add(keys[index]);
	const next = new Set<number>();
	foldKeys(after).forEach((key, index) => { if (was.has(key)) next.add(index); });
	return next;
}
