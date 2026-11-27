// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: nyoze src/ui/page-viewer/pageViewerScrubber.ts @ 8cfd2dbd (2026-11-13)
// Local changes: the `WritingMode` type is this plugin's; `pageIndexFromProgressRatio` comes from ./column-metrics; `scrubberAriaProps` takes the text the
// bar shows (the display page numbers: the cover is "Cover", the body starts at 1) instead of always "index + 1 / count"; the comments are shortened.

/**
 * The pure part of the bottom scrubber (rail and thumb): the screen position of the pointer <-> the reading progress, the keys of the rail and its
 * aria values. The progress is `pageIndex / maxPageIndex` (never a scroll position), and the scrubber is always drawn horizontal, left to right:
 * horizontal writing reads left to right as it is, vertical writing reads right to left, so the position is mirrored (the mirror is its own inverse, so
 * the one function serves pointer -> progress and progress -> thumb).
 */

import type { WritingMode } from "../../types/settings";
import { pageIndexFromProgressRatio } from "./column-metrics";
import { resolveDisplayPageNumbers } from "./page-sequence";

/** 0..1; NaN and Infinity are 0. */
export function clampRatio01(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.min(Math.max(value, 0), 1);
}

/** Screen position (0 = left, 1 = right) <-> reading progress (0 = start, 1 = end). Vertical writing mirrors. */
export function flipRatioForWritingMode(ratio: number, writingMode: WritingMode): number {
	const clamped = clampRatio01(ratio);
	return writingMode === "vertical-rl" ? 1 - clamped : clamped;
}

/** The last page index (`pageCount - 1`, at least 0). */
export function maxPageIndexForPageCount(pageCount: number): number {
	if (!Number.isFinite(pageCount) || pageCount <= 1) return 0;
	return Math.floor(pageCount) - 1;
}

/** The nearest page index to a pointer on the rail (it snaps; no position between pages). A rail of no width or a bad coordinate is page 0. */
export function pageIndexFromScrubberPointer(
	clientX: number,
	railLeft: number,
	railWidth: number,
	writingMode: WritingMode,
	pageCount: number,
): number {
	const pointerRatio =
		Number.isFinite(clientX) && Number.isFinite(railLeft) && Number.isFinite(railWidth) && railWidth > 0 ? (clientX - railLeft) / railWidth : 0;
	return pageIndexFromProgressRatio(flipRatioForWritingMode(pointerRatio, writingMode), pageCount);
}

export type ScrubberKeyAction = { kind: "delta"; delta: 1 | -1 } | { kind: "home" } | { kind: "end" };

/**
 * The keys of the focused rail. Home / End: first / last page. The arrows follow what the bar looks like and the writing mode: vertical writing has
 * its end at the left, so ArrowLeft / ArrowDown are next and ArrowRight / ArrowUp previous; horizontal writing has it at the right: ArrowRight is
 * next, ArrowLeft previous (ArrowUp / ArrowDown are not used). Anything else is null (the caller leaves the key alone).
 */
export function resolveScrubberKeyAction(key: string, writingMode: WritingMode): ScrubberKeyAction | null {
	if (key === "Home") return { kind: "home" };
	if (key === "End") return { kind: "end" };
	if (writingMode === "vertical-rl") {
		if (key === "ArrowLeft" || key === "ArrowDown") return { kind: "delta", delta: 1 };
		if (key === "ArrowRight" || key === "ArrowUp") return { kind: "delta", delta: -1 };
		return null;
	}
	if (key === "ArrowRight") return { kind: "delta", delta: 1 };
	if (key === "ArrowLeft") return { kind: "delta", delta: -1 };
	return null;
}

/** "X / Y" of the page index and count (1-based). A count of 0 or 1 reads "1 / 1"; never NaN. */
export function scrubberAriaValueText(pageIndex: number, pageCount: number): string {
	const count = Number.isFinite(pageCount) && pageCount > 0 ? Math.floor(pageCount) : 1;
	const maxIndex = Math.max(0, count - 1);
	const index = Number.isFinite(pageIndex) ? Math.min(Math.max(Math.floor(pageIndex), 0), maxIndex) : 0;
	return `${index + 1} / ${count}`;
}

/** The aria values of the rail (`role="slider"`). `valueText` is what the bar shows; without it, "index + 1 / count". */
export function scrubberAriaProps(
	pageIndex: number,
	pageCount: number,
	valueText?: string,
): { "aria-valuemin": number; "aria-valuemax": number; "aria-valuenow": number; "aria-valuetext": string } {
	const count = Number.isFinite(pageCount) && pageCount > 0 ? Math.floor(pageCount) : 1;
	const maxIndex = Math.max(0, count - 1);
	const index = Number.isFinite(pageIndex) ? Math.min(Math.max(Math.floor(pageIndex), 0), maxIndex) : 0;
	return {
		"aria-valuemin": 0,
		"aria-valuemax": maxIndex,
		"aria-valuenow": index,
		"aria-valuetext": valueText ?? scrubberAriaValueText(index, count),
	};
}

/**
 * The text on the bar while it is visible: "X / Y" in the page numbers the reader knows (`resolveDisplayPageNumbers`: the cover shows as `coverLabel`,
 * the body starts at 1, the total counts the body only).
 */
export function scrubberLabelText(input: { hasCover: boolean; pageIndex: number; pageCount: number; coverLabel: string }): string {
	const { displayPage, displayTotal } = resolveDisplayPageNumbers(input.hasCover, input.pageIndex, input.pageCount);
	return `${input.hasCover && displayPage === 0 ? input.coverLabel : displayPage} / ${displayTotal}`;
}
