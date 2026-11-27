// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: nyoze src/ui/page-viewer/pageViewerPageSequence.ts @ 8cfd2dbd (2026-11-13)
// Local changes: the item type is this book mode's (cover / flow / title page: `BookPageItem`) instead of Nyoze's PageViewItem; a flow that is not
// built yet counts for 0 pages and hides everything after it (blocks are appended in chunks, so the later items' pages are not known yet);
// `resolveDisplayPageNumbers` keeps the book mode's numbering (the cover is 0, the body starts at 1, the total counts the body only).

/**
 * The book's global page sequence (pure). The items are, in order: the cover (a fixed page), the body flows (CSS columns, measured), and the
 * title pages (fixed pages). A flow's page count comes from its own measure. Keys, tap and the footer use only the global page index.
 */

export type BookPageItemKind = "cover" | "flow" | "title";

export interface BookPageItem {
	kind: BookPageItemKind;
	/** unique per item (the cover is "cover") */
	sectionId: string;
}

export interface BookSequenceEntry {
	kind: BookPageItemKind;
	itemIndex: number;
	sectionId: string;
	startPageIndex: number;
	pageCount: number;
	endPageIndexExclusive: number;
}

export interface BookPageSequence {
	entries: readonly BookSequenceEntry[];
	pageCount: number;
}

export interface BookPageLocation extends BookSequenceEntry {
	localPageIndex: number;
}

/** sectionId -> measured page count. Missing = not measured / not built. */
export type BookFlowPageCounts = Readonly<Record<string, number>>;

function normalizeCount(value: number | undefined): number {
	if (!Number.isFinite(value) || value === undefined) return 0;
	return Math.max(0, Math.floor(value));
}

/**
 * Build the sequence. `builtThrough` limits the items that count: the pager passes the index of the item that is still being built (its pages
 * so far count; everything after it does not yet), or `items.length - 1` when everything is built.
 */
export function buildBookPageSequence(
	items: readonly BookPageItem[],
	flowPageCounts: BookFlowPageCounts = {},
	builtThrough: number = items.length - 1,
): BookPageSequence {
	const entries: BookSequenceEntry[] = [];
	let cursor = 0;
	const last = Math.min(items.length - 1, builtThrough);
	for (let itemIndex = 0; itemIndex <= last; itemIndex++) {
		const item = items[itemIndex];
		const pageCount = item.kind === "flow" ? normalizeCount(flowPageCounts[item.sectionId]) : 1;
		entries.push({
			kind: item.kind,
			itemIndex,
			sectionId: item.sectionId,
			startPageIndex: cursor,
			pageCount,
			endPageIndexExclusive: cursor + pageCount,
		});
		cursor += pageCount;
	}
	return { entries, pageCount: Math.max(1, cursor) };
}

/** Global index -> item and local index. Clamped. Null when there is no entry with pages. */
export function resolveBookPageLocation(
	sequence: BookPageSequence,
	globalPageIndex: number,
): BookPageLocation | null {
	const withPages = sequence.entries.filter((entry) => entry.pageCount > 0);
	if (withPages.length === 0) return null;
	const clamped = Math.min(
		Math.max(Number.isFinite(globalPageIndex) ? Math.floor(globalPageIndex) : 0, 0),
		sequence.pageCount - 1,
	);
	const entry =
		withPages.find((candidate) => clamped >= candidate.startPageIndex && clamped < candidate.endPageIndexExclusive) ??
		withPages[withPages.length - 1];
	return {
		...entry,
		localPageIndex: Math.min(Math.max(clamped - entry.startPageIndex, 0), entry.pageCount - 1),
	};
}

/** The global index of a (item, local page). */
export function globalPageIndexOf(sequence: BookPageSequence, itemIndex: number, localPageIndex: number): number | null {
	const entry = sequence.entries.find((candidate) => candidate.itemIndex === itemIndex);
	if (!entry || entry.pageCount <= 0) return null;
	return entry.startPageIndex + Math.min(Math.max(Math.floor(localPageIndex), 0), entry.pageCount - 1);
}

/**
 * The numbers the header / footer show (unchanged from the old book mode): with a separate cover the cover is page 0, the body starts at 1 and
 * the total counts the body only; without one the pages are 1..N and the total is N.
 */
export function resolveDisplayPageNumbers(
	hasCover: boolean,
	globalPageIndex: number,
	pageCount: number,
): { displayPage: number; displayTotal: number } {
	if (pageCount <= 0) return { displayPage: 0, displayTotal: 0 };
	if (hasCover) {
		return { displayPage: Math.max(0, globalPageIndex), displayTotal: Math.max(0, pageCount - 1) };
	}
	return { displayPage: globalPageIndex + 1, displayTotal: pageCount };
}
