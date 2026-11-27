// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: nyoze src/ui/page-viewer/pageViewerWheelNavigation.ts @ 8cfd2dbd (2026-11-13), and normalizeWheelDeltaToPixels with its three constants from
// src/ui/utils/editorChapterBoundaryWheelNavigation.ts @ 8cfd2dbd
// Local changes: the `WritingMode` type is this plugin's; the deltaMode normalization is copied in (Nyoze imports it from another module); the rules,
// the 8 px trigger, the 150 ms idle time and the latch are Nyoze's as they are.

/**
 * The wheel / trackpad page turn of the book (a pure controller): one page per gesture.
 *
 * No DOM, no timer, no rAF: the caller passes `WheelEvent.timeStamp` as `nowMs`, and the controller decides synchronously where a gesture
 * ends (a gap of `idleMs` since the last event) and latches so that the rest of the gesture (the inertia of a trackpad swipe is dozens of events over
 * one or two seconds) moves nothing more.
 *
 * - One event that reaches the trigger moves at once; a slow single notch of a mouse wheel (deltaY 11.8 px on a Mac) is one page.
 * - A fast spin (events about 15 ms apart) is one gesture, one page. The last event of a spin that goes the other way (the wheel bouncing back) is
 *   inside the latch and is ignored: it does not turn back.
 * - The axis with the larger amount decides (deltaY when equal). deltaY > 0 is next in both writing modes. deltaX follows the OS scroll direction:
 *   vertical writing moves next on deltaX < 0, horizontal writing on deltaX > 0.
 * - Ctrl (a trackpad pinch arrives as a Ctrl wheel in Chromium), Meta and Alt are ignored and do not even update the time of the last input (the
 *   wheel right after a pinch is not held back). Shift is a normal wheel (its deltaX is the horizontal amount).
 */

import type { WritingMode } from "../../types/settings";

/** The same-direction amount that moves a page, summed over a gesture. 8 px: one notch of a Mac mouse is 11.8 px. */
export const BOOK_WHEEL_TRIGGER_PX = 8;
/** A gap this long since the last event ends a gesture (the sum and the latch are dropped). The longest gap inside a fast spin is 112 ms. */
export const BOOK_WHEEL_IDLE_MS = 150;

const WHEEL_DELTA_MODE_LINE = 1;
const WHEEL_DELTA_MODE_PAGE = 2;
const WHEEL_LINE_TO_PIXEL = 16;
const WHEEL_PAGE_TO_PIXEL = 800;

export type BookWheelMove = "next" | "previous";
export type BookWheelDirection = BookWheelMove | "none";

/** What one WheelEvent gives the controller (no DOM). */
export interface BookWheelInput {
	writingMode: WritingMode;
	deltaX: number;
	deltaY: number;
	/** WheelEvent.deltaMode (pixel 0, line 1, page 2) */
	deltaMode: number;
	ctrlKey: boolean;
	metaKey: boolean;
	altKey: boolean;
	/** `WheelEvent.timeStamp` (ms) */
	nowMs: number;
}

/** deltaMode -> pixels. A non-finite value is NaN. */
export function normalizeWheelDeltaToPixels(delta: number, deltaMode: number): number {
	if (!Number.isFinite(delta)) return Number.NaN;
	switch (deltaMode) {
		case WHEEL_DELTA_MODE_LINE:
			return delta * WHEEL_LINE_TO_PIXEL;
		case WHEEL_DELTA_MODE_PAGE:
			return delta * WHEEL_PAGE_TO_PIXEL;
		default:
			return delta;
	}
}

/** Ctrl (pinch included), Meta and Alt wheels are not page turns. Shift is. */
export function isBookWheelModifierIgnored(input: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): boolean {
	return input.ctrlKey === true || input.metaKey === true || input.altKey === true;
}

/** The direction (next / previous) and the pixel amount of one wheel event; null when it is no input (zero or not finite). */
export function resolveBookWheelLogicalDelta(
	writingMode: WritingMode,
	deltaX: number,
	deltaY: number,
	deltaMode: number,
): { direction: BookWheelMove; magnitudePx: number } | null {
	const ndx = normalizeWheelDeltaToPixels(deltaX, deltaMode);
	const ndy = normalizeWheelDeltaToPixels(deltaY, deltaMode);
	if (!Number.isFinite(ndx) || !Number.isFinite(ndy)) return null;
	if (ndx === 0 && ndy === 0) return null;
	if (Math.abs(ndy) >= Math.abs(ndx)) return { direction: ndy > 0 ? "next" : "previous", magnitudePx: Math.abs(ndy) };
	const nextOnPositiveX = writingMode !== "vertical-rl";
	const towardNext = nextOnPositiveX ? ndx > 0 : ndx < 0;
	return { direction: towardNext ? "next" : "previous", magnitudePx: Math.abs(ndx) };
}

export interface BookWheelController {
	/** One event in; the direction to move, or "none". */
	handle(input: BookWheelInput): BookWheelDirection;
	/** Drop the sum, the direction, the latch and the time of the last input. */
	reset(): void;
}

export interface BookWheelOptions {
	triggerPx?: number;
	idleMs?: number;
}

export function createBookWheelController(options: BookWheelOptions = {}): BookWheelController {
	const triggerPx = options.triggerPx ?? BOOK_WHEEL_TRIGGER_PX;
	const idleMs = options.idleMs ?? BOOK_WHEEL_IDLE_MS;
	let accumulatedPx = 0;
	let direction: BookWheelMove | null = null;
	let lastInputMs: number | null = null;
	let latched = false;

	function reset(): void {
		accumulatedPx = 0;
		direction = null;
		lastInputMs = null;
		latched = false;
	}

	function handle(input: BookWheelInput): BookWheelDirection {
		const now = input.nowMs;
		// 1. a gap of idleMs or more since the last event: a new gesture
		const sinceLast = lastInputMs === null ? Number.POSITIVE_INFINITY : now - lastInputMs;
		if (sinceLast >= idleMs) {
			accumulatedPx = 0;
			direction = null;
			latched = false;
		}
		// 2. an ignored modifier: no move, and the time of the last input is not touched
		if (isBookWheelModifierIgnored(input)) return "none";
		// 3. direction and amount; an event with no amount touches neither the state nor the time
		const logical = resolveBookWheelLogicalDelta(input.writingMode, input.deltaX, input.deltaY, input.deltaMode);
		if (!logical) return "none";
		lastInputMs = now;
		// 4. inside the latch every direction is "none" (inertia, the bounce of a spin); the time was updated above
		if (latched) return "none";
		// 5. add the same-direction amount; at the trigger, move once and latch. A change of direction starts the sum again.
		if (direction !== logical.direction) {
			direction = logical.direction;
			accumulatedPx = 0;
		}
		accumulatedPx += logical.magnitudePx;
		if (accumulatedPx < triggerPx) return "none";
		accumulatedPx = 0;
		direction = null;
		latched = true;
		return logical.direction;
	}

	return { handle, reset };
}
