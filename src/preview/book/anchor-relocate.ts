/**
 * Where the reader was, when the text around it changed (pure, no DOM).
 *
 * The anchor is the char offset of the first character on the page. When the note is edited before that point (a paragraph added in the next pane),
 * the offset points somewhere else. So an anchor also keeps a few characters before and after its place (`ANCHOR_CONTEXT_CHARS`), and when it is
 * restored in a new text, the offset is trusted only if those characters are still there; if not, the nearest place where the same run of characters
 * is found is used. The order is: the offset (the characters match) -> the nearest place with the same characters before and after -> the nearest place with
 * the same characters after, or before, alone -> the offset as it was (if it is still inside the text) -> the share of the book (the caller).
 *
 * The same module reads and writes an anchor as JSON for the view's state (the tab restore), without any characters of the note (see
 * `serializeBookAnchor`): the state comes from a file the plugin does not control, so every field is checked.
 */

import type { BookAnchor } from "./book-position";

/** Characters kept before and after the first character of the page. 16 is long enough that a run of it is rarely found twice nearby, and short enough to survive an edit next to the place. */
export const ANCHOR_CONTEXT_CHARS = 16;
/** How far from the old offset a place is looked for (characters). A paragraph is a few hundred; 20,000 is a long stretch of added text. */
export const ANCHOR_SEARCH_RADIUS = 20_000;
/** Quiet time after the last change of the reader's place before Obsidian is asked to save the layout (the tab restore's state). */
export const ANCHOR_SAVE_QUIET_MS = 10_000;
/** A run this short alone is not taken as the place (it would be found anywhere). */
const MIN_PARTIAL_CONTEXT = 6;
/**
 * One side alone (the other was edited) is looked for only this close to the old offset: it is meant for an edit right at the place, which moves nothing
 * near it. Farther away, a run of 16 characters that is half of a place is often the same sentence ending in some other paragraph.
 */
export const ANCHOR_PARTIAL_RADIUS = 2_000;
/** A guard on the number of places looked at in one search (a text of one repeated character). */
const MAX_CANDIDATES = 5_000;

export interface AnchorContext {
	before: string;
	after: string;
}

/** The characters before and after `offset` in `text`. */
export function captureAnchorContext(text: string, offset: number, chars: number = ANCHOR_CONTEXT_CHARS): AnchorContext {
	const at = Math.max(0, Math.min(text.length, Math.floor(offset)));
	return { before: text.slice(Math.max(0, at - chars), at), after: text.slice(at, at + chars) };
}

/** The place nearest to `target` where `needle` starts (ties: the earlier one), searched from `lo` to `hi`. -1 if none. */
function nearestStart(text: string, needle: string, target: number, lo: number, hi: number): number {
	if (!needle) return -1;
	let best = -1;
	let bestDistance = Number.POSITIVE_INFINITY;
	let from = lo;
	for (let n = 0; n < MAX_CANDIDATES; n++) {
		const found = text.indexOf(needle, from);
		if (found < 0 || found + needle.length > hi) break;
		const distance = Math.abs(found - target);
		if (distance < bestDistance) {
			best = found;
			bestDistance = distance;
		}
		// past the target, the next one can only be farther
		if (found > target) break;
		from = found + 1;
	}
	return best;
}

/**
 * The offset in `text` of the place an anchor named, or null if it cannot be found (the caller then uses the offset as it was, and last the
 * share of the book). `offset` is where the place was in the old text.
 */
export function relocateAnchorOffset(
	text: string,
	anchor: { offset: number; before?: string; after?: string },
	radius: number = ANCHOR_SEARCH_RADIUS,
	options: { partial?: boolean } = {},
): number | null {
	if (!Number.isFinite(anchor.offset)) return null;
	const before = anchor.before ?? "";
	const after = anchor.after ?? "";
	if (!before && !after) return null;
	const offset = Math.max(0, Math.floor(anchor.offset));
	const needle = before + after;
	// 1. the characters are where they were
	const startOfNeedle = offset - before.length;
	if (startOfNeedle >= 0 && text.startsWith(needle, startOfNeedle)) return offset;
	const lo = Math.max(0, offset - before.length - radius);
	const hi = Math.min(text.length, offset + after.length + radius);
	// 2. the same characters before and after, the nearest to the old offset
	if (needle.length > 0) {
		const found = nearestStart(text, needle, startOfNeedle, lo, hi);
		if (found >= 0) return found + before.length;
	}
	// 3. only one side survived the edit: the nearest place with the characters after (or before) alone
	if (options.partial === false) return null;
	let bestOffset: number | null = null;
	let bestDistance = Number.POSITIVE_INFINITY;
	const partialLo = Math.max(lo, offset - before.length - ANCHOR_PARTIAL_RADIUS);
	const partialHi = Math.min(hi, offset + after.length + ANCHOR_PARTIAL_RADIUS);
	if (after.length >= MIN_PARTIAL_CONTEXT) {
		const found = nearestStart(text, after, offset, partialLo, partialHi);
		if (found >= 0) {
			bestOffset = found;
			bestDistance = Math.abs(found - offset);
		}
	}
	if (before.length >= MIN_PARTIAL_CONTEXT) {
		const found = nearestStart(text, before, offset - before.length, partialLo, partialHi);
		if (found >= 0 && Math.abs(found + before.length - offset) < bestDistance) bestOffset = found + before.length;
	}
	return bestOffset;
}

// ------------------------------------------------------------------ the view's state (the tab restore)

/**
 * JSON-safe form of an anchor for the saved state of the tab (NaN offset -> null). **No characters of the note go into it**: Obsidian keeps the state in
 * workspace.json, in the vault. The characters around the place (`before`, `after`) live in memory only and serve a re-render within a session; a
 * restored tab opens at the offset, or at the share of the book when the offset is out of the text.
 */
export function serializeBookAnchor(anchor: BookAnchor | null | undefined): Record<string, unknown> | null {
	if (!anchor) return null;
	if (anchor.kind === "fixed") return { kind: "fixed", itemIndex: anchor.itemIndex };
	return {
		kind: "text",
		flowOrdinal: anchor.flowOrdinal,
		offset: Number.isFinite(anchor.offset) ? anchor.offset : null,
		ratio: anchor.ratio,
	};
}

function isNonNegativeInt(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 1e9;
}

/** An anchor from whatever the saved state holds; null for anything that is not one. Any characters in an old state are dropped. */
export function parseBookAnchor(value: unknown): BookAnchor | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as Record<string, unknown>;
	if (raw.kind === "fixed") return isNonNegativeInt(raw.itemIndex) ? { kind: "fixed", itemIndex: raw.itemIndex } : null;
	if (raw.kind !== "text" || !isNonNegativeInt(raw.flowOrdinal)) return null;
	const offset = raw.offset === null ? Number.NaN : raw.offset;
	if (!(typeof offset === "number" && (Number.isNaN(offset) || isNonNegativeInt(offset)))) return null;
	const ratio = typeof raw.ratio === "number" && Number.isFinite(raw.ratio) ? Math.min(1, Math.max(0, raw.ratio)) : 0;
	return { kind: "text", flowOrdinal: raw.flowOrdinal, offset, ratio };
}

/** Do two anchors name the same place (the pager that is on screen and the one the new book was opened at)? A share only counts for an anchor with no offset. */
export function sameAnchorPlace(a: BookAnchor | null | undefined, b: BookAnchor | null | undefined): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	if (a.kind === "fixed") return b.kind === "fixed" && a.itemIndex === b.itemIndex;
	if (b.kind !== "text" || a.flowOrdinal !== b.flowOrdinal) return false;
	if (Number.isNaN(a.offset) || Number.isNaN(b.offset)) return Number.isNaN(a.offset) && Number.isNaN(b.offset) && a.ratio === b.ratio;
	return a.offset === b.offset;
}
