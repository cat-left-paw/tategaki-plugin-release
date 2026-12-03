// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: nyoze src/ui/page-viewer/usePageViewerColumnLayout.ts @ 8cfd2dbd (2026-11-13)
// Local changes: a plain DOM class instead of a React hook; the flow's size, columns, padding and transform are inline styles set with
// `setCssStyles` (computed values), each only when it changes. Custom properties are not used for them: in Chromium 132 (Obsidian on the author's Mac),
// a stylesheet with a `var()` inside a `::highlight()` rule (another plugin's, a theme's) makes any change of any element's custom property restyle
// everything below it, and a page turn restyled the whole book, more than a second each (1.5.1, R9). The observers, rAF and `document.fonts` come from
// the element's own window (popout); a flow's pages are known only for what has been built so far (blocks are appended in chunks).

import type { WritingMode } from "../../types/settings";
import {
	buildColumnMetrics,
	clampPageIndex,
	computeColumnLayout,
	flowTransformForPageIndex,
	type ColumnLayout,
	type ColumnMetrics,
} from "./column-metrics";

/** The flow's inline styles that this class writes. */
type FlowStyle = "width" | "height" | "columnWidth" | "columnGap" | "padding" | "transform";

export interface ColumnLayoutOptions {
	/** the visible box of one page (overflow: hidden); its client size is measured */
	frame: HTMLElement;
	/** the multicol container */
	flow: HTMLElement;
	writingMode: WritingMode;
	/** column gap G (px) */
	gap: number;
	/** called after every measure that produced metrics */
	onMeasured?: (metrics: ColumnMetrics, changed: boolean) => void;
	/** called after a measure that `scheduleMeasure` ran (fonts, images): the layout may have moved under the reader */
	onScheduledMeasure?: (metrics: ColumnMetrics, changed: boolean) => void;
}

/**
 * Measures one flow without a transform, caches the metrics, and moves the page with a transform. The flow's inline styles and its image limits
 * (`--tategaki-book-image-*`) are owned here; nobody else writes them.
 *
 * Measure again (rAF-coalesced) on: setup, resize (the pager calls `measure`), `document.fonts.ready`, an image's load / error, and every
 * chunk that is appended. After a measure the page index is clamped.
 */
export class ColumnLayoutController {
	readonly frame: HTMLElement;
	readonly flow: HTMLElement;
	private readonly doc: Document;
	// (1.6.0 S3, D-S3-5: `typeof window` is `Window & typeof globalThis`, written without `globalThis`)
	private readonly win: typeof window;
	private writingMode: WritingMode;
	private gap: number;
	private onMeasured?: (metrics: ColumnMetrics, changed: boolean) => void;
	private onScheduledMeasure?: (metrics: ColumnMetrics, changed: boolean) => void;
	private current: ColumnMetrics | null = null;
	private localPage = 0;
	/** what was last written to the flow: a value is written again only when it changes */
	private readonly written: Partial<Record<FlowStyle, string>> = {};
	private writtenImageLimits = "";
	private pendingFrame: number | null = null;
	private destroyed = false;
	private readonly mediaListener = (): void => this.scheduleMeasure();
	/** number of measures done (tests read it) */
	measureCount = 0;

	constructor(options: ColumnLayoutOptions) {
		this.frame = options.frame;
		this.flow = options.flow;
		this.writingMode = options.writingMode;
		this.gap = options.gap;
		this.onMeasured = options.onMeasured;
		this.onScheduledMeasure = options.onScheduledMeasure;
		this.doc = options.frame.ownerDocument;
		this.win = this.doc.defaultView ?? window;
		// an image that finishes loading (or fails) changes the flow's length: load / error do not bubble, so listen in the capture phase
		this.flow.addEventListener("load", this.mediaListener, true);
		this.flow.addEventListener("error", this.mediaListener, true);
		const fonts = this.doc.fonts;
		if (fonts) {
			void fonts.ready.then(() => {
				if (!this.destroyed) this.scheduleMeasure();
			});
			fonts.addEventListener("loadingdone", this.mediaListener);
		}
	}

	get metrics(): ColumnMetrics | null {
		return this.current;
	}

	get pageCount(): number {
		return this.current?.pageCount ?? 0;
	}

	get pageIndex(): number {
		return this.localPage;
	}

	/** The flow's size values are replaced when the writing mode or the gap changes (a new layout, not a resize). */
	setLayoutParams(writingMode: WritingMode, gap: number): void {
		this.writingMode = writingMode;
		this.gap = gap;
		this.scheduleMeasure();
	}

	/**
	 * Give a flow that has no text yet its size and its images' limits, so that no step of the build writes a custom property to a flow with text.
	 * Nothing while the frame has no size (the first measure writes them then).
	 */
	prepare(): void {
		if (this.destroyed) return;
		const layout = this.readLayout();
		if (layout) this.applyLayout(layout);
	}

	/**
	 * Measure now: transform off, values applied, scroll size read, metrics cached, transform restored. Returns null (and keeps the old metrics)
	 * while the frame has no size (a hidden tab, a detached view).
	 */
	measure(): ColumnMetrics | null {
		if (this.destroyed) return null;
		const layout = this.readLayout();
		if (!layout) return null;
		const vertical = layout.pageAxis === "y";
		// without a transform: the inline value is cleared, and the stylesheet has none
		this.writeStyles({ transform: "" });
		this.applyLayout(layout);
		const size = vertical ? this.frame.scrollHeight : this.frame.scrollWidth;
		const next = buildColumnMetrics(layout, size);
		const previous = this.current;
		const changed =
			!previous ||
			previous.pitch !== next.pitch ||
			previous.pageCount !== next.pageCount ||
			previous.gap !== next.gap ||
			previous.setupScrollSize !== next.setupScrollSize;
		this.current = next;
		this.localPage = clampPageIndex(this.localPage, next.pageCount);
		this.applyTransform();
		this.measureCount += 1;
		this.onMeasured?.(next, changed);
		return next;
	}

	/** rAF-coalesced `measure` (fonts, images). */
	scheduleMeasure(): void {
		if (this.destroyed || this.pendingFrame !== null) return;
		this.pendingFrame = this.win.requestAnimationFrame(() => {
			this.pendingFrame = null;
			const before = this.current;
			const metrics = this.measure();
			if (metrics && this.onScheduledMeasure) {
				const changed =
					!before || before.pitch !== metrics.pitch || before.pageCount !== metrics.pageCount || before.setupScrollSize !== metrics.setupScrollSize;
				this.onScheduledMeasure(metrics, changed);
			}
		});
	}

	/** Move to a local page (clamped). Only the transform changes. */
	setPage(localPageIndex: number): number {
		const pageCount = this.current?.pageCount ?? 1;
		this.localPage = clampPageIndex(localPageIndex, pageCount);
		this.applyTransform();
		return this.localPage;
	}

	private readLayout(): ColumnLayout | null {
		return computeColumnLayout({
			writingMode: this.writingMode,
			frameWidth: this.frame.clientWidth,
			frameHeight: this.frame.clientHeight,
			gap: this.gap,
		});
	}

	private applyLayout(layout: ColumnLayout): void {
		this.writeStyles({
			width: `${layout.frameWidth}px`,
			height: `${layout.frameHeight}px`,
			columnWidth: `${layout.columnWidth}px`,
			columnGap: `${layout.gap}px`,
			padding: layout.pageAxis === "y" ? `${layout.inlinePadding}px 0` : `0 ${layout.inlinePadding}px`,
		});
		// images: inline limit = the column width (the pitch would reach into the gap/2 padding), block limit = the frame's block length. The images in
		// the text read them, so they stay custom properties, written only when they change (a resize, a new font size)
		const inline = `${layout.columnWidth}px`;
		const block = `${layout.blockSize}px`;
		if (`${inline} ${block}` === this.writtenImageLimits) return;
		this.writtenImageLimits = `${inline} ${block}`;
		this.flow.setCssProps({ "--tategaki-book-image-inline": inline, "--tategaki-book-image-block": block });
	}

	private writeStyles(styles: Partial<Record<FlowStyle, string>>): void {
		const changed: Partial<Record<FlowStyle, string>> = {};
		for (const name of Object.keys(styles) as FlowStyle[]) {
			const value = styles[name] as string;
			if (this.written[name] === value) continue;
			this.written[name] = value;
			changed[name] = value;
		}
		if (Object.keys(changed).length > 0) this.flow.setCssStyles(changed);
	}

	private applyTransform(): void {
		if (!this.current) return;
		this.writeStyles({ transform: flowTransformForPageIndex(this.current, this.localPage) });
	}

	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		if (this.pendingFrame !== null) this.win.cancelAnimationFrame(this.pendingFrame);
		this.pendingFrame = null;
		this.flow.removeEventListener("load", this.mediaListener, true);
		this.flow.removeEventListener("error", this.mediaListener, true);
		this.doc.fonts?.removeEventListener("loadingdone", this.mediaListener);
	}
}
