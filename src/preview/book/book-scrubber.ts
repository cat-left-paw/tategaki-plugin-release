// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: the scrubber of nyoze src/ui/page-viewer/PageViewerWindowRoot.tsx (the rail's pointer / key handlers and its markup, `:1510-1665`, `:1836-1885`) and
// its styles in PageViewerWindowRoot.css (`:695-800`) @ 8cfd2dbd (2026-11-13)
// Local changes: React hooks and JSX are a plain class and DOM; the handlers' rules are Nyoze's (a click is a normal page turn, a drag turns at once, the
// focus goes back to the text when the pointer is released); the label "X / Y" next to the rail is new (it is the reader's page numbers, shown only while the
// bar is visible); the thumb's position is a custom property on the thumb (`setCssProps`), not a style.

import type { WritingMode } from "../../types/settings";
import { progressRatioForPageIndex } from "./column-metrics";
import {
	flipRatioForWritingMode,
	maxPageIndexForPageCount,
	pageIndexFromScrubberPointer,
	resolveScrubberKeyAction,
	scrubberAriaProps,
} from "./scrubber";
import { windowDomHelpers } from "../../shared/dom-helpers";

export interface BookScrubberHost {
	writingMode: WritingMode;
	/** The pager moves to a page. `instant`: no page-turn effect (a drag shows every page it passes at once). */
	seek(pageIndex: number, instant: boolean): void;
	/** A click, a drag or a key on the rail is over: the pager gives the focus back to the text (so that the page keys work at once). */
	release(): void;
	getPageIndex(): number;
	getPageCount(): number;
}

export interface BookScrubberText {
	/** `aria-label` of the rail */
	ariaLabel: string;
}

export const SCRUBBER_ZONE_CLASS = "tategaki-book-scrubber-zone";
export const SCRUBBER_ACTIVE_CLASS = "is-active";

export class BookScrubber {
	readonly element: HTMLElement;
	private readonly rail: HTMLElement;
	private readonly thumb: HTMLElement;
	private readonly label: HTMLElement;
	private readonly host: BookScrubberHost;
	private activePointerId: number | null = null;
	private scrubbing = false;
	/** the page index the drag last asked for (a tiny move inside one page does not interrupt the page turn of the click) */
	private lastIndex: number | null = null;
	private readonly disposers: Array<() => void> = [];

	constructor(doc: Document, host: BookScrubberHost, text: BookScrubberText) {
		this.host = host;
		this.element = windowDomHelpers(doc).createDiv();
		this.element.className = SCRUBBER_ZONE_CLASS;
		this.rail = windowDomHelpers(doc).createDiv();
		this.rail.className = "tategaki-book-scrubber-rail";
		this.rail.setAttribute("role", "slider");
		this.rail.setAttribute("aria-orientation", "horizontal");
		this.rail.setAttribute("aria-label", text.ariaLabel);
		// (1.6.0 X2, D-X-7: Obsidian shows the label as a tooltip; above the rail, its tail pointing down to it, not below at the window's edge)
		this.rail.setAttribute("data-tooltip-position", "top");
		this.rail.tabIndex = 0;
		this.thumb = windowDomHelpers(doc).createDiv();
		this.thumb.className = "tategaki-book-scrubber-thumb";
		this.rail.appendChild(this.thumb);
		this.label = windowDomHelpers(doc).createDiv();
		this.label.className = "tategaki-book-scrubber-label";
		this.label.setAttribute("aria-hidden", "true");
		this.element.append(this.rail, this.label);
		this.listen("pointerdown", (event) => this.onPointerDown(event as PointerEvent));
		this.listen("pointermove", (event) => this.onPointerMove(event as PointerEvent));
		this.listen("pointerup", (event) => this.endScrubbing(event as PointerEvent));
		this.listen("pointercancel", (event) => this.endScrubbing(event as PointerEvent));
		this.listen("lostpointercapture", (event) => this.onLostPointerCapture(event as PointerEvent));
		this.listen("keydown", (event) => this.onKeyDown(event as KeyboardEvent));
	}

	private listen(type: string, handler: (event: Event) => void): void {
		this.rail.addEventListener(type, handler);
		this.disposers.push(() => this.rail.removeEventListener(type, handler));
	}

	/** Is `target` inside the scrubber (the pager's tap / swipe / wheel leave it alone)? */
	contains(target: EventTarget | null): boolean {
		const node = target as Node | null;
		return Boolean(node && typeof node.nodeType === "number" && this.element.contains(node));
	}

	get isScrubbing(): boolean {
		return this.scrubbing;
	}

	/** Thumb, aria values and the label for the page shown. The pager calls it whenever the page or the page count changes. */
	update(pageIndex: number, pageCount: number, labelText: string): void {
		const progress = progressRatioForPageIndex(pageIndex, pageCount);
		const visual = flipRatioForWritingMode(progress, this.host.writingMode);
		this.thumb.setCssProps({ "--tategaki-book-scrubber-position": `${visual * 100}%` });
		const aria = scrubberAriaProps(pageIndex, pageCount, labelText);
		for (const [name, value] of Object.entries(aria)) this.rail.setAttribute(name, String(value));
		if (this.label.textContent !== labelText) this.label.textContent = labelText;
	}

	// ---- pointer: a click and a drag are the same path (the pointer snaps to the nearest page); a click turns the page with the effect, the pages a drag passes show at once

	private pageAt(clientX: number): number {
		const rect = this.rail.getBoundingClientRect();
		return pageIndexFromScrubberPointer(clientX, rect.left, rect.width, this.host.writingMode, this.host.getPageCount());
	}

	private onPointerDown(event: PointerEvent): void {
		// the primary button only (a right click does not scrub)
		if (event.button !== 0) return;
		try {
			this.rail.setPointerCapture(event.pointerId);
		} catch (_) {
			// a pointer that is not active (a synthetic event): the drag still works while the pointer stays over the rail
		}
		this.activePointerId = event.pointerId;
		this.scrubbing = true;
		this.element.classList.add(SCRUBBER_ACTIVE_CLASS);
		const index = this.pageAt(event.clientX);
		this.lastIndex = index;
		this.host.seek(index, false);
	}

	private onPointerMove(event: PointerEvent): void {
		if (!this.scrubbing || this.activePointerId !== event.pointerId) return;
		const index = this.pageAt(event.clientX);
		// a tiny move inside the page the click chose must not cut its page-turn effect short
		if (index === this.lastIndex) return;
		this.lastIndex = index;
		this.host.seek(index, true);
	}

	private endScrubbing(event: PointerEvent): void {
		if (this.activePointerId !== event.pointerId) return;
		if (!this.scrubbing && !this.rail.hasPointerCapture(event.pointerId)) return;
		if (this.rail.hasPointerCapture(event.pointerId)) {
			try {
				this.rail.releasePointerCapture(event.pointerId);
			} catch (_) {
				// already released
			}
		}
		this.stopScrubbing();
	}

	/** The capture was lost without a pointerup (the pointer left the window): the scrub ends there. */
	private onLostPointerCapture(event: PointerEvent): void {
		if (this.activePointerId !== event.pointerId) return;
		this.stopScrubbing();
	}

	private stopScrubbing(): void {
		this.activePointerId = null;
		this.lastIndex = null;
		if (!this.scrubbing) return;
		this.scrubbing = false;
		this.element.classList.remove(SCRUBBER_ACTIVE_CLASS);
		// the rail took the focus on pointerdown: the text gets it back, so the page keys work at once
		this.host.release();
	}

	// ---- keys of the focused rail (the page keys of the text belong to the text and are not handled here)

	private onKeyDown(event: KeyboardEvent): void {
		const action = resolveScrubberKeyAction(event.key, this.host.writingMode);
		if (!action) return;
		event.preventDefault();
		event.stopPropagation();
		const count = this.host.getPageCount();
		if (action.kind === "home") this.host.seek(0, false);
		else if (action.kind === "end") this.host.seek(maxPageIndexForPageCount(count), false);
		else this.host.seek(this.host.getPageIndex() + action.delta, false);
	}

	destroy(): void {
		for (const dispose of this.disposers.splice(0)) dispose();
		this.element.remove();
	}
}
