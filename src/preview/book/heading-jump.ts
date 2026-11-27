// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: nyoze src/ui/page-viewer/pageViewerHeadingJump.ts (computeHeadingJumpLocalPageIndex) @ 8cfd2dbd (2026-11-13)
// Local changes: only the arithmetic is kept (a rect difference over the pitch); the anchor lookup is the pager's own (a heading is found by its
// text offset in its flow, not by an id). No scroll-into-view and no scroll coordinate is ever used.

import type { WritingMode } from "../../types/settings";

export interface HeadingJumpInput {
	/** the target's getBoundingClientRect (or a Range's rect) */
	targetRect: Pick<DOMRect, "top" | "left">;
	/** the flow's getBoundingClientRect; both rects carry the same transform, so the difference is the untransformed column position */
	flowRect: Pick<DOMRect, "top" | "left">;
	/** one page's step (px) = the frame's inline size */
	pagePitch: number;
	writingMode: WritingMode;
	/** pages in the flow; the result is clamped to it */
	pageCount: number;
}

/** The local page of a measured position. A bad pitch gives 0. */
export function computeHeadingJumpLocalPageIndex(input: HeadingJumpInput): number {
	const { targetRect, flowRect, pagePitch, writingMode, pageCount } = input;
	if (!Number.isFinite(pagePitch) || pagePitch <= 0) return 0;
	const offset = writingMode === "vertical-rl" ? targetRect.top - flowRect.top : targetRect.left - flowRect.left;
	if (!Number.isFinite(offset)) return 0;
	const maxIndex = Math.max(0, Math.floor(pageCount) - 1);
	return Math.min(Math.max(Math.floor((offset + 0.5) / pagePitch), 0), maxIndex);
}
