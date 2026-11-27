// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: nyoze src/ui/page-viewer/pageViewerColumnMetrics.ts @ 8cfd2dbd (2026-11-13)
// Local changes: WritingMode comes from this plugin's settings types; `PAGE_VIEWER_COLUMN_GAP` (a fixed 40) is replaced by `gapForFontSize`
// (B1a spike: G must be larger than twice the most a character can stick out of its column); `computeFrameInsets` is new (the frame's
// inset is the page padding minus G/2, so the text area is exactly where the old book mode put it); the page-index helpers are kept.

import type { WritingMode } from "../../types/settings";

/**
 * Page pitch / column metrics of the CSS multicol book layout (pure; no DOM).
 *
 * - page pitch = the frame's inline size (vertical-rl: height, horizontal-tb: width).
 * - `column-width = trunc(pitch - gap)` and `gap / 2` of padding at both inline ends of the flow make the column period exactly the pitch.
 * - `pageCount = ceil(setupScrollSize / pitch)`, measured WITHOUT a transform (a transform shrinks the frame's live scroll size).
 * - pages are moved with a transform, never with a scroll offset (the last page would clamp by gap/2).
 */

export type BookPageAxis = "x" | "y";

export function pageAxisForWritingMode(writingMode: WritingMode): BookPageAxis {
	return writingMode === "vertical-rl" ? "y" : "x";
}

/**
 * Column gap G (px). Chromium lets a justified line hold up to 0.5em more than its column (a closing bracket at a line end, a halved
 * punctuation pair), so the padding at each column end (G/2) must be larger than that, or a character shows on the next page.
 * G = max(16, 2 * ceil(0.55 * fontSize)): 16 keeps the old 8px side margin for small fonts. B1a spike: tests/book-mode/B1A-SPIKE-REPORT.md.
 */
export function gapForFontSize(fontSize: number): number {
	const size = Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 16;
	return Math.max(16, 2 * Math.ceil(0.55 * size));
}

export interface FrameInsets {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

/**
 * Where the frame (the visible box of one page) sits in the root, in px. The text area must stay where the old book mode put it
 * (vertical: padTop / padBottom above and below, 8px at the sides; horizontal: 8px at the sides), and the flow adds G/2 of padding at the
 * inline ends, so the inset is `pad - G/2`. It may be negative: the frame then reaches past the root, which clips it; the page window is
 * still exactly one pitch, so no neighbouring page is ever visible.
 */
export function computeFrameInsets(input: {
	writingMode: WritingMode;
	paddingTop: number;
	paddingBottom: number;
	paddingSide: number;
	gap: number;
}): FrameInsets {
	const half = input.gap / 2;
	if (input.writingMode === "vertical-rl") {
		return {
			top: input.paddingTop - half,
			bottom: input.paddingBottom - half,
			left: input.paddingSide,
			right: input.paddingSide,
		};
	}
	return {
		top: input.paddingTop,
		bottom: input.paddingBottom,
		left: input.paddingSide - half,
		right: input.paddingSide - half,
	};
}

export interface ColumnLayoutInput {
	writingMode: WritingMode;
	/** frame clientWidth (px) */
	frameWidth: number;
	/** frame clientHeight (px) */
	frameHeight: number;
	/** column gap G (px) */
	gap: number;
}

/** What the flow needs (CSS values) and the pitch they imply. */
export interface ColumnLayout {
	writingMode: WritingMode;
	pageAxis: BookPageAxis;
	/** one page's step (px) = the frame's inline size */
	pitch: number;
	gap: number;
	/** `column-width` (px) = trunc(pitch - gap), at least 1 */
	columnWidth: number;
	frameWidth: number;
	frameHeight: number;
	/** padding at each inline end of the flow (px) = gap / 2 */
	inlinePadding: number;
	/** the frame's block length (px): vertical = width, horizontal = height */
	blockSize: number;
}

/** Null while the frame is not measured (zero or non-finite size). G is clamped to [0, pitch / 2]. */
export function computeColumnLayout(input: ColumnLayoutInput): ColumnLayout | null {
	const { writingMode, frameWidth, frameHeight } = input;
	if (!Number.isFinite(frameWidth) || frameWidth <= 0) return null;
	if (!Number.isFinite(frameHeight) || frameHeight <= 0) return null;
	const pageAxis = pageAxisForWritingMode(writingMode);
	const pitch = pageAxis === "y" ? frameHeight : frameWidth;
	const rawGap = Number.isFinite(input.gap) && input.gap >= 0 ? input.gap : gapForFontSize(16);
	const gap = Math.min(rawGap, Math.floor(pitch / 2));
	const columnWidth = Math.max(1, Math.trunc(pitch - gap));
	return {
		writingMode,
		pageAxis,
		pitch,
		gap,
		columnWidth,
		frameWidth,
		frameHeight,
		inlinePadding: gap / 2,
		blockSize: pageAxis === "y" ? frameWidth : frameHeight,
	};
}

/** The layout plus what was measured without a transform. Navigation uses only these cached values. */
export interface ColumnMetrics extends ColumnLayout {
	setupScrollSize: number;
	/** `ceil(setupScrollSize / pitch)`, at least 1 */
	pageCount: number;
}

export function buildColumnMetrics(layout: ColumnLayout, setupScrollSize: number): ColumnMetrics {
	const size = Number.isFinite(setupScrollSize) && setupScrollSize > 0 ? setupScrollSize : 0;
	const pageCount = layout.pitch > 0 ? Math.max(1, Math.ceil(size / layout.pitch)) : 1;
	return { ...layout, setupScrollSize: size, pageCount };
}

/** Clamp a page index to [0, pageCount - 1]; non-finite is 0. */
export function clampPageIndex(pageIndex: number, pageCount: number): number {
	if (!Number.isFinite(pageIndex)) return 0;
	const maxIndex = Math.max(0, Math.floor(pageCount) - 1);
	return Math.min(Math.max(Math.floor(pageIndex), 0), maxIndex);
}

/** The flow's CSS transform for a local page. Page 0 is `none`. */
export function flowTransformForPageIndex(
	metrics: Pick<ColumnMetrics, "pageAxis" | "pitch" | "pageCount">,
	pageIndex: number,
): string {
	const clamped = clampPageIndex(pageIndex, metrics.pageCount);
	const offset = clamped * metrics.pitch;
	if (offset === 0) return "none";
	return metrics.pageAxis === "y" ? `translateY(${-offset}px)` : `translateX(${-offset}px)`;
}

/** Reading progress 0..1 from the page index (never from a scroll position). One page is always 0. */
export function progressRatioForPageIndex(pageIndex: number, pageCount: number): number {
	const maxIndex = Math.max(0, Math.floor(pageCount) - 1);
	if (maxIndex === 0) return 0;
	return clampPageIndex(pageIndex, pageCount) / maxIndex;
}

/** Inverse of `progressRatioForPageIndex`: the nearest page for a ratio. */
export function pageIndexFromProgressRatio(progressRatio: number, pageCount: number): number {
	const maxIndex = Math.max(0, Math.floor(pageCount) - 1);
	if (maxIndex === 0) return 0;
	const ratio = Number.isFinite(progressRatio) ? Math.min(Math.max(progressRatio, 0), 1) : 0;
	return Math.round(ratio * maxIndex);
}
