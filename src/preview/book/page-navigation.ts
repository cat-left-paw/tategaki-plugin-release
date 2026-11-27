// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: nyoze src/ui/page-viewer/pageViewerPageNavigation.ts (resolvePageMoveDirectionForKey) @ 8cfd2dbd (2026-11-13)
// Local changes: Home / End are added, and horizontal ArrowDown / ArrowUp (next / previous) stay as the old book mode had them (D-B1-4); the
// vertical ArrowUp / ArrowDown are not page keys. `isPageKeyBlocked` carries the old guards (modal / menu / popover open, not the active leaf).

import type { WritingMode } from "../../types/settings";

export type BookPageMove = "next" | "prev";

export type BookKeyAction =
	| { kind: "move"; direction: BookPageMove }
	| { kind: "first" }
	| { kind: "last" };

/**
 * KeyboardEvent -> action, under the writing mode (pure).
 * - PageDown / Space -> next; PageUp / Shift+Space -> previous (both writing modes).
 * - Home -> first page, End -> last page.
 * - vertical: ArrowLeft = next, ArrowRight = previous.
 * - horizontal: ArrowRight = next, ArrowLeft = previous; ArrowDown = next, ArrowUp = previous (the old book mode's keys stay).
 * - anything else: null (the caller does not preventDefault). Ctrl / Meta / Alt combinations are not page keys.
 */
export function resolveBookKeyAction(
	key: string,
	modifiers: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean },
	writingMode: WritingMode,
): BookKeyAction | null {
	if (modifiers.ctrlKey || modifiers.metaKey || modifiers.altKey) return null;
	const shift = Boolean(modifiers.shiftKey);
	if (key === "PageDown") return { kind: "move", direction: "next" };
	if (key === "PageUp") return { kind: "move", direction: "prev" };
	if (key === " " || key === "Spacebar") return { kind: "move", direction: shift ? "prev" : "next" };
	if (key === "Home") return { kind: "first" };
	if (key === "End") return { kind: "last" };
	if (shift) return null;
	if (writingMode === "vertical-rl") {
		if (key === "ArrowLeft") return { kind: "move", direction: "next" };
		if (key === "ArrowRight") return { kind: "move", direction: "prev" };
		return null;
	}
	if (key === "ArrowRight" || key === "ArrowDown") return { kind: "move", direction: "next" };
	if (key === "ArrowLeft" || key === "ArrowUp") return { kind: "move", direction: "prev" };
	return null;
}

/**
 * The old guards: no page key while a modal / menu / popover is open, and none when this view is not in the active leaf. In a popout window
 * there is normally a single view, so the leaf test is always true there.
 */
export function isPageKeyBlocked(state: {
	overlayOpen: boolean;
	inActiveLeaf: boolean;
}): boolean {
	return state.overlayOpen || !state.inActiveLeaf;
}

/** Tap on touch / pen: the left half of the container = next, the right half = previous (both writing modes, as before). */
export function resolveTapDirection(clientX: number, rect: { left: number; width: number }): BookPageMove {
	return clientX < rect.left + rect.width / 2 ? "next" : "prev";
}

/** Swipe on touch / pen: vertical writing = a swipe to the left is next, horizontal writing = a swipe up is next. Null = not a swipe. */
export function resolveSwipeDirection(
	deltaX: number,
	deltaY: number,
	writingMode: WritingMode,
	threshold = 40,
): BookPageMove | null {
	const absX = Math.abs(deltaX);
	const absY = Math.abs(deltaY);
	if (writingMode === "vertical-rl") {
		if (absX < threshold || absX < absY) return null;
		return deltaX < 0 ? "next" : "prev";
	}
	if (absY < threshold || absY < absX) return null;
	return deltaY < 0 ? "next" : "prev";
}
