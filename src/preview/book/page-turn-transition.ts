// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: nyoze src/ui/page-viewer/pageViewerPageTurnTransition.ts @ 8cfd2dbd (2026-11-13)
// Local changes: React-free plain DOM, timers and matchMedia come from the element's own window (popout); the effects are this plugin's four
// (none / fade / slide / blur; Nyoze's zoom is dropped and blur is added); the durations are fixed per effect (the old book mode's: fade 200+200,
// blur 200+250, slide 350 ms) instead of Nyoze's speed slider; slide moves a mask and an overlay along the physical x axis only and never the
// stage or the flow; fade / blur are two phases (out on the old page, switch, in on the new page) with a generation token.

/**
 * Page-turn effects of the book. They run ONLY for a page change the reader made (key, tap, swipe, wheel, outline), never for the first
 * paint, a page added while building, a resize clamp, a restored position or a re-render. Nothing here touches a flow's transform or any column
 * metric: the stage (`fade` / `blur`) or the mask and overlay (`slide`) are animated, so the layout never changes because of an effect.
 */

import type { PageTransitionEffect } from "../../types/settings";

export type BookPageTurnEffect = PageTransitionEffect;
export type PageTurnDirection = "next" | "previous";

export const FADE_OUT_CLASS = "is-turning-fade-out";
export const FADE_IN_CLASS = "is-turning-fade-in";
export const BLUR_OUT_CLASS = "is-turning-blur-out";
export const BLUR_IN_CLASS = "is-turning-blur-in";
export const SLIDE_CLASS = "is-turning-slide";
export const DIRECTION_ATTR = "data-turn-direction";
export const DURATION_CSS_VAR = "--tategaki-book-turn-duration";

/** Fixed durations (ms), the old book mode's. */
export const TURN_DURATIONS_MS = {
	fade: { out: 200, in: 200 },
	blur: { out: 200, in: 250 },
	slide: 350,
} as const;

/** A guard timer that fires if `animationend` never arrives (the element is hidden, the tab is in the background). */
export const FALLBACK_BUFFER_MS = 80;

export function normalizeEffect(value: string | undefined | null): BookPageTurnEffect {
	return value === "none" || value === "slide" || value === "blur" || value === "fade" ? value : "fade";
}

export function resolveTurnDirection(previousPageIndex: number, nextPageIndex: number): PageTurnDirection {
	return nextPageIndex >= previousPageIndex ? "next" : "previous";
}

/**
 * Only when the reader changed the global page index: not for the first paint (`previousPageIndex` null), not while suppressed (restoring a
 * position, a re-render), not when the page did not change.
 */
export function shouldTriggerTurn(input: {
	previousPageIndex: number | null;
	nextPageIndex: number;
	suppress: boolean;
}): boolean {
	if (input.suppress) return false;
	if (input.previousPageIndex === null) return false;
	if (!Number.isFinite(input.nextPageIndex) || !Number.isFinite(input.previousPageIndex)) return false;
	return input.previousPageIndex !== input.nextPageIndex;
}

/** Slide runs along the physical x axis in both writing modes (vertical: next = left to right; horizontal: next = right to left). */
export const SLIDE_EXIT_X = {
	"vertical-rl": { next: "100%", previous: "-100%" },
	"horizontal-tb": { next: "-100%", previous: "100%" },
} as const;

export function prefersReducedMotion(win: Window | null | undefined): boolean {
	if (!win || typeof win.matchMedia !== "function") return false;
	try {
		return win.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return false;
	}
}

export interface TurnElements {
	stage: HTMLElement;
	mask: HTMLElement;
	overlay: HTMLElement;
}

const STAGE_CLASSES = [FADE_OUT_CLASS, FADE_IN_CLASS, BLUR_OUT_CLASS, BLUR_IN_CLASS] as const;

function clearStage(stage: HTMLElement): void {
	for (const cls of STAGE_CLASSES) stage.classList.remove(cls);
}

function clearSlideLayer(layer: HTMLElement): void {
	layer.classList.remove(SLIDE_CLASS);
	layer.removeAttribute(DIRECTION_ATTR);
}

/** Take every effect class off the stage, mask and overlay. Idempotent. */
export function clearTurnElements(elements: TurnElements): void {
	clearStage(elements.stage);
	clearSlideLayer(elements.mask);
	clearSlideLayer(elements.overlay);
}

function winOf(el: HTMLElement): Window {
	return el.ownerDocument.defaultView ?? window;
}

/**
 * Phase 1 of fade / blur: fade the OLD page out. `onComplete` runs exactly once, at `animationend` (the main signal) or at the fallback timer;
 * the pager switches the page there. The out class stays on the stage after a normal completion (the CSS `forwards` keeps opacity 0), so the
 * stage is not visible between the switch and `beginFadeIn`. The returned function cancels this phase (no `onComplete`, the class is removed).
 */
export function beginFadeOut(
	stage: HTMLElement,
	effect: "fade" | "blur",
	onComplete: () => void,
): () => void {
	const win = winOf(stage);
	const durationMs = TURN_DURATIONS_MS[effect].out;
	clearStage(stage);
	stage.setCssProps({ [DURATION_CSS_VAR]: `${durationMs}ms` });
	let settled = false;
	let fallback: number | null = null;
	const onEnd = (event: Event): void => {
		if (event.target !== stage) return;
		finish();
	};
	const finish = (): void => {
		if (settled) return;
		settled = true;
		stage.removeEventListener("animationend", onEnd);
		if (fallback !== null) win.clearTimeout(fallback);
		onComplete();
	};
	fallback = win.setTimeout(finish, durationMs + FALLBACK_BUFFER_MS);
	stage.addEventListener("animationend", onEnd);
	void stage.offsetWidth;
	stage.classList.add(effect === "fade" ? FADE_OUT_CLASS : BLUR_OUT_CLASS);
	return () => {
		if (settled) return;
		settled = true;
		stage.removeEventListener("animationend", onEnd);
		if (fallback !== null) win.clearTimeout(fallback);
		clearStage(stage);
	};
}

/** Phase 2 of fade / blur: fade the NEW page in. The returned function cancels it and clears the classes. */
export function beginFadeIn(stage: HTMLElement, effect: "fade" | "blur"): () => void {
	const win = winOf(stage);
	const durationMs = TURN_DURATIONS_MS[effect].in;
	clearStage(stage);
	stage.setCssProps({ [DURATION_CSS_VAR]: `${durationMs}ms` });
	void stage.offsetWidth;
	stage.classList.add(effect === "fade" ? FADE_IN_CLASS : BLUR_IN_CLASS);
	const timer = win.setTimeout(() => clearStage(stage), durationMs);
	return () => {
		win.clearTimeout(timer);
		clearStage(stage);
	};
}

/**
 * Slide: the page has ALREADY been switched (the mask is fully opaque on the first frame), then the mask and its shadow overlay leave
 * together along the x axis. The stage, frames and flows are never moved. The returned function cancels it.
 */
export function startSlide(
	elements: TurnElements,
	direction: PageTurnDirection,
	writingMode: "vertical-rl" | "horizontal-tb",
): () => void {
	const win = winOf(elements.stage);
	const durationMs = TURN_DURATIONS_MS.slide;
	clearTurnElements(elements);
	const exit = SLIDE_EXIT_X[writingMode][direction];
	for (const layer of [elements.mask, elements.overlay]) {
		layer.setCssProps({ [DURATION_CSS_VAR]: `${durationMs}ms`, "--tategaki-book-slide-exit-x": exit });
	}
	void elements.mask.offsetWidth;
	for (const layer of [elements.mask, elements.overlay]) {
		layer.setAttribute(DIRECTION_ATTR, direction);
		layer.classList.add(SLIDE_CLASS);
	}
	const timer = win.setTimeout(() => clearTurnElements(elements), durationMs + FALLBACK_BUFFER_MS);
	return () => {
		win.clearTimeout(timer);
		clearTurnElements(elements);
	};
}
