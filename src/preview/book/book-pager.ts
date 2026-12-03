import { headingFontScaleToRatio } from "../../core/heading-font-scale";
import type {
	CommonSettings,
	HeaderFooterContent,
	PreviewSettings,
	WritingMode,
} from "../../types/settings";
import { splitIntoBookSegments, type BookPageSegment } from "../../wysiwyg/reading-mode/book-page-segments";
import { htmlHasVisibleContent } from "../../wysiwyg/reading-mode/visible-content";
import { setSanitizedHtml } from "../../shared/html-fragment";
import { debugError } from "../../shared/logger";
import { t } from "../../shared/i18n";
import { HEADING_FONT_OBSIDIAN_CLASS, usesObsidianHeadingFont } from "../../core/theme-apply";
import { readFirstVisibleOffset, pageOfTextOffset, type BookAnchor } from "./book-position";
import { computeHeadingJumpLocalPageIndex } from "./heading-jump";
import { applyImageWidths } from "./image-width";
import { captureAnchorContext, relocateAnchorOffset } from "./anchor-relocate";
import { applyAutoTcy, type BookAutoTcyOptions } from "./auto-tcy";
import { BookScrubber } from "./book-scrubber";
import { ColumnLayoutController } from "./column-layout";
import { scrubberLabelText } from "./scrubber";
import { createBookWheelController, isBookWheelModifierIgnored, type BookWheelController } from "./wheel-navigation";
import { computeFrameInsets, gapForFontSize, progressRatioForPageIndex } from "./column-metrics";
import { CHUNK_TEXT, FlowBuilder, GROW_STEP_BLOCKS } from "./flow-builder";
import {
	isPageKeyBlocked,
	resolveBookKeyAction,
	resolveSwipeDirection,
	resolveTapDirection,
	type BookPageMove,
} from "./page-navigation";
import {
	buildBookPageSequence,
	resolveBookPageLocation,
	resolveDisplayPageNumbers,
	type BookPageItem,
	type BookPageSequence,
} from "./page-sequence";
import {
	beginFadeIn,
	beginFadeOut,
	clearTurnElements,
	normalizeEffect,
	prefersReducedMotion,
	resolveTurnDirection,
	shouldTriggerTurn,
	startSlide,
	type BookPageTurnEffect,
} from "./page-turn-transition";
import { windowDomHelpers } from "../../shared/dom-helpers";

/** The first flow grows until it has this many pages before the first page is shown (the rest is appended in the background). */
const FIRST_PAGES = 3;
/** Quiet time after the last resize event before the book is measured again. */
const RESIZE_DEBOUNCE_MS = 100;
/** Side margin of the page, as in the old book mode. */
const PAGE_PADDING_SIDE = 8;
/** `onStateChange` is throttled while pages are being added. */
const STATE_EMIT_INTERVAL_MS = 120;
/** A far jump that takes longer than this shows the busy mark (a quick one never does). */
const BUSY_DELAY_MS = 120;
/** After a page the reader asked for, the background build rests this long before its next step (see `requestPage`). */
const BUILD_REST_MS = 500;

export interface BookOutlineItem {
	level: number;
	text: string;
	/** index in the pager's items */
	itemIndex: number;
	/** null for a title page */
	flowOrdinal: number | null;
	/** char offset in the flow's text (0 for a title page) */
	offset: number;
}

export interface BookPagerState {
	/** the global page index shown (or being turned to) */
	pageIndex: number;
	/** pages built so far (it grows while the book is built) */
	pageCount: number;
	displayPage: number;
	displayTotal: number;
	/** every block has been appended */
	buildDone: boolean;
	progress: number;
}

export interface BookPagerOptions {
	/** the view's host element: it receives the key / wheel / pointer listeners and gets the pager's root as a child */
	container: HTMLElement;
	/** the book body (the inline frontmatter and the ProseMirror root), as `buildSnapshotHtmlParts` makes it */
	bodyHtml: string;
	/** the separate cover page's HTML, or null */
	frontmatterCoverHtml?: string | null;
	writingMode: WritingMode;
	settings: CommonSettings;
	previewSettings: PreviewSettings;
	title: string;
	/** where to open (from the pager this one replaces, or the tab's saved state) */
	restoreAnchor?: BookAnchor | null;
	/** auto tate-chu-yoko (vertical writing only; undefined or `enabled: false`: none) */
	autoTcy?: BookAutoTcyOptions | null;
	/**
	 * Put the root behind what the container already holds (the pager this one will replace): the old book stays on screen while this one is built
	 * and its place found. `onReady` says when to swap.
	 */
	behind?: boolean;
	/**
	 * The wheel controller to use. The reading view keeps one for its whole life and hands it to each book it builds, so that the latch of a gesture goes on
	 * when a new book takes over from the old one in the middle of it. Without it the pager has its own.
	 */
	wheel?: BookWheelController;
	/**
	 * The view is the active one and this is its first book (not one built behind another): take the focus whatever holds it. A book that is only built again
	 * takes it when the focus is nowhere or already in the view (see `mayTakeFocus`).
	 */
	takeFocus?: boolean;
	onStateChange?: (state: BookPagerState) => void;
	/** every heading is known from the parse, before the pages exist. Called when the pager is ready (see `onReady`). */
	onOutline?: (items: BookOutlineItem[]) => void;
	/** The place is found and the page is shown: the book can be looked at (at once, or after a restore deep in the book). Called once. */
	onReady?: () => void;
}

interface FlowItem {
	kind: "flow";
	sectionId: string;
	frame: HTMLElement;
	flow: HTMLElement;
	builder: FlowBuilder;
	layout: ColumnLayoutController;
	ordinal: number;
	state: "unbuilt" | "building" | "built";
}

interface FixedItem {
	kind: "cover" | "title";
	sectionId: string;
	frame: HTMLElement;
	page: HTMLElement;
}

type Item = FlowItem | FixedItem;

export class BookPager {
	private readonly o: BookPagerOptions;
	private readonly container: HTMLElement;
	private readonly doc: Document;
	// (1.6.0 S3, D-S3-5: `typeof window` is `Window & typeof globalThis`, written without `globalThis`)
	private readonly win: typeof window;
	private readonly writingMode: WritingMode;
	private readonly gap: number;
	private readonly effect: BookPageTurnEffect;
	private readonly root: HTMLElement;
	private readonly stage: HTMLElement;
	private readonly mask: HTMLElement;
	private readonly overlay: HTMLElement;
	private headerEl: HTMLElement | null = null;
	private footerEl: HTMLElement | null = null;
	/** the bar at the bottom (shown while the pointer is over it, it has the focus or is dragged) */
	private scrubber: BookScrubber | null = null;
	private readonly items: Item[] = [];
	private pageItems: BookPageItem[] = [];
	private sequence: BookPageSequence = { entries: [], pageCount: 1 };
	private outline: BookOutlineItem[] = [];
	private hasCover = false;
	/** the page shown */
	private pageIndex = 0;
	/** the page asked for last (a fade-out may still be running toward it) */
	private targetIndex = 0;
	private shownOnce = false;
	private anchor: BookAnchor | null = null;
	private destroyed = false;
	private buildTimer: number | null = null;
	private resizeTimer: number | null = null;
	private lastRootSize = { width: 0, height: 0 };
	private lastEmit = 0;
	private cancelTurn: (() => void) | null = null;
	/** a fade-out toward `targetIndex` is running: more requests only move the target */
	private fadingOut = false;
	private resizeObserver: ResizeObserver | null = null;
	private readonly disposers: Array<() => void> = [];
	private pointerStart: { x: number; y: number; time: number } | null = null;
	/** one page per wheel gesture (the controller of Nyoze; this pager has one writing mode for its whole life, so one controller) */
	private readonly wheel: BookWheelController;
	/** the background build stands still (it only runs for a far jump that waits for blocks): the book on screen while its replacement is built */
	private buildPaused = false;
	/** the background build rests until this time (`win.performance.now()`): the reader has just turned a page. Not `buildPaused`: the two end apart */
	private buildRestUntil = 0;
	/** the build's timer is a rest: a request that waits for blocks ends it early */
	private buildResting = false;
	/** A far jump (End, an outline entry, a restore) waits here for the blocks it needs, which the background build appends one chunk at a time. The last request wins. */
	private waiter: { satisfied: () => boolean; then: () => void; needsMetrics: boolean } | null = null;
	/** the page the reader asked for while pages are still being built (a key repeat adds to it, not to the page shown) */
	private pendingTarget: number | null = null;
	private busyTimer: number | null = null;
	/** the reader's place is being restored (a re-render, deep in the book): nothing is shown and no page request is taken until it is ready */
	private restoring = false;
	/** the constructor has finished (a restore that ends inside it must not say ready before its caller has the pager) */
	private constructed = false;
	private ready = false;
	/** the window is being resized: the frames keep their old size until the layout is measured again */
	private resizing = false;
	/** counters the tests read */
	readonly stats = { measures: 0, chunks: 0, resizes: 0, turns: 0, lastResize: { measureMs: 0, restoreMs: 0 } };

	constructor(options: BookPagerOptions) {
		this.o = options;
		this.container = options.container;
		this.doc = options.container.ownerDocument;
		this.win = this.doc.defaultView ?? window;
		this.writingMode = options.writingMode;
		this.gap = gapForFontSize(options.settings.fontSize);
		this.effect = normalizeEffect(options.previewSettings.pageTransitionEffect);
		this.wheel = options.wheel ?? createBookWheelController();

		this.root = windowDomHelpers(this.doc).createDiv();
		this.root.className = "tategaki-book-root";
		this.root.setAttribute("data-writing-mode", this.writingMode);
		this.applyRootVariables();
		this.stage = windowDomHelpers(this.doc).createDiv();
		this.stage.className = "tategaki-book-stage";
		this.mask = windowDomHelpers(this.doc).createDiv();
		this.mask.className = "tategaki-book-turn-mask";
		this.mask.setAttribute("data-writing-mode", this.writingMode);
		this.overlay = windowDomHelpers(this.doc).createDiv();
		this.overlay.className = "tategaki-book-turn-overlay";
		this.overlay.setAttribute("data-writing-mode", this.writingMode);
		this.root.append(this.stage, this.mask, this.overlay);
		this.ensureFurniture();
		if (options.behind && this.container.firstChild) this.container.insertBefore(this.root, this.container.firstChild);
		else this.container.appendChild(this.root);
		this.scrubber = new BookScrubber(
			this.doc,
			{
				writingMode: this.writingMode,
				seek: (pageIndex, instant) => this.goToPage(pageIndex, { instant }),
				release: () => this.focus(),
				getPageIndex: () => this.pageIndex,
				getPageCount: () => this.sequence.pageCount,
			},
			{ ariaLabel: t("view.reading.scrubber.label") },
		);
		this.root.appendChild(this.scrubber.element);
		try {
			if (!this.container.hasAttribute("tabindex")) this.container.tabIndex = -1;
			this.buildItems();
			this.startFirstFlow();
			this.refreshSequence();
			this.openFirstPage();
			this.setupInput();
			this.setupResizeObserver();
			// a restore waits for the blocks it needs: no two-frame pause before the background build
			this.scheduleBuild(!this.restoring);
			// the first book of the active view has the focus (the page keys would go to the editor beside it otherwise: a space typed into the note); a book
			// that is built again (a save in the next pane) must not take the focus from the editor the writer is typing in
			if (options.takeFocus || this.mayTakeFocus()) this.focus();
			this.constructed = true;
			if (!this.restoring) this.markReady();
		} catch (error) {
			// a half-started pager must not leave its listeners (the document's wheel listener) or its root behind
			debugError("[Tategaki] Book pager failed to start", error);
			this.destroy();
			throw error;
		}
	}

	/** The book can be looked at: the outline is known to the owner, and (when it replaces another) it is time to swap. Once. */
	private markReady(): void {
		if (this.ready || this.destroyed) return;
		this.ready = true;
		this.o.onOutline?.(this.outline);
		this.o.onReady?.();
	}

	// ------------------------------------------------------------------ setup

	private applyRootVariables(): void {
		const s = this.o.settings;
		const p = this.o.previewSettings;
		const paddingTop = clampPadding(p.bookPaddingTop, 44);
		const paddingBottom = clampPadding(p.bookPaddingBottom, 32);
		const insets = computeFrameInsets({
			writingMode: this.writingMode,
			paddingTop,
			paddingBottom,
			paddingSide: PAGE_PADDING_SIDE,
			gap: this.gap,
		});
		// font values are passed through as they are: they may be a CSS reference (`var(--font-text)`), never a quoted name
		const headingFont = s.headingFontFamily || s.fontFamily;
		const headingColor = s.headingTextColor || s.textColor;
		this.root.setCssProps({
			"--tategaki-writing-mode": this.writingMode,
			"--tategaki-font-family": s.fontFamily,
			"--tategaki-font-size": `${s.fontSize}px`,
			"--tategaki-line-height": String(s.lineHeight),
			"--tategaki-letter-spacing": `${s.letterSpacing}em`,
			"--tategaki-text-color": s.textColor,
			"--tategaki-background-color": s.backgroundColor,
			"--tategaki-page-background-color": s.pageBackgroundColor,
			"--tategaki-ruby-size": String(s.rubySize),
			"--ruby-size": String(s.rubySize),
			// 1.6.0 Y2 (D-Y-4): the ruby offset, the writing mode's one value (a ratio of the ruby's font size), for the rt's padding in styles.css
			"--tategaki-book-ruby-gap": String(Math.max(0, Number(s.rubyVerticalGap) || 0)),
			"--tategaki-heading-font-family": headingFont,
			"--tategaki-heading-text-color": headingColor,
			"--tategaki-heading-scale": String(headingFontScaleToRatio(s.headingFontScale)),
			"--tategaki-heading-margin-after": `${s.headingMarginAfter ?? 0.45}em`,
			"--tategaki-heading-align": s.headingAlign ?? "start",
			"--tategaki-book-inset-top": `${insets.top}px`,
			"--tategaki-book-inset-right": `${insets.right}px`,
			"--tategaki-book-inset-bottom": `${insets.bottom}px`,
			"--tategaki-book-inset-left": `${insets.left}px`,
			"--tategaki-book-flow-padding-fixed": this.writingMode === "vertical-rl" ? `${this.gap / 2}px 0` : `0 ${this.gap / 2}px`,
		});
		// the heading font "as Obsidian's" is one value (`var(--h1-font)`) for every level: with this class the stylesheet gives h1..h6 their own `--hN-font`
		this.root.classList.toggle(HEADING_FONT_OBSIDIAN_CLASS, usesObsidianHeadingFont(s));
		const dividers = s.headingDividerLevels ?? { h1: true, h2: true, h3: false, h4: false, h5: false, h6: false };
		for (const level of ["h1", "h2", "h3", "h4", "h5", "h6"] as const) {
			this.root.classList.toggle(`tategaki-heading-divider-${level}`, Boolean(dividers[level]));
		}
	}

	private createFrame(kind: Item["kind"]): HTMLElement {
		const frame = windowDomHelpers(this.doc).createDiv();
		frame.className = "tategaki-book-frame";
		frame.setAttribute("data-kind", kind);
		frame.setAttribute("data-active", "false");
		frame.setAttribute("aria-hidden", "true");
		this.stage.appendChild(frame);
		return frame;
	}

	private createFixedPage(kind: "cover" | "title", html: string | null, segment?: BookPageSegment & { kind: "title-page" }): void {
		const frame = this.createFrame(kind);
		const page = windowDomHelpers(this.doc).createDiv();
		page.className = "tategaki-page tategaki-book-fixed";
		page.setAttribute("data-writing-mode", this.writingMode);
		page.setAttribute("data-page-kind", kind === "cover" ? "frontmatter-cover" : "title-page");
		const content = windowDomHelpers(this.doc).createDiv();
		content.className = "page-content";
		page.appendChild(content);
		if (kind === "cover" && html) {
			setSanitizedHtml(content, html);
			this.decorateFixedText([content]);
		}
		if (kind === "title" && segment) {
			page.classList.add("tategaki-title-page");
			const heading = windowDomHelpers(this.doc).createEl(segment.headingTag);
			heading.className = "tategaki-title-page-heading";
			setSanitizedHtml(heading, segment.headingInnerHtml);
			this.decorateFixedText([heading]);
			content.appendChild(heading);
			content.classList.add("tategaki-title-page-content");
		}
		frame.appendChild(page);
		this.items.push({ kind, sectionId: kind === "cover" ? "cover" : `title-${this.items.length}`, frame, page });
	}

	/** What the flow's text gets as it is appended (FlowBuilder), a cover and a title page get too: auto tate-chu-yoko (vertical writing only) and the width an image asks for. */
	private decorateFixedText(nodes: readonly Node[]): void {
		if (this.writingMode === "vertical-rl" && this.o.autoTcy) applyAutoTcy(this.doc, nodes, this.o.autoTcy);
		applyImageWidths(nodes);
	}

	private createFlow(html: string): void {
		const frame = this.createFrame("flow");
		const flow = windowDomHelpers(this.doc).createDiv();
		flow.className = "tategaki-page tategaki-book-flow";
		flow.setAttribute("data-writing-mode", this.writingMode);
		// The flow must not be an ignored node of the accessibility tree: the places of the text inside would then be relative to the frame and include
		// the page turn's translate, so each background step, which lays out the whole flow again, would move all of them. On Windows with accessibility
		// on (a screen reader, DeepL's floating icon) every move is an EVENT_OBJECT_LOCATIONCHANGE, and Obsidian stopped answering while a book was
		// being built (1.5.1: 28,803 events in one run; 3 to 6 with the flow in the tree). A role is enough for that. No name: Obsidian shows a tooltip
		// for every element with `aria-label` (the text of the page would get one), and a group without a name is allowed.
		flow.setAttribute("role", "group");
		frame.appendChild(flow);
		const builder = new FlowBuilder(flow, html, { autoTcy: this.writingMode === "vertical-rl" ? this.o.autoTcy ?? null : null });
		const ordinal = this.items.filter((item) => item.kind === "flow").length;
		const item: FlowItem = {
			kind: "flow",
			sectionId: `flow-${ordinal}`,
			frame,
			flow,
			builder,
			ordinal,
			state: "unbuilt",
			layout: new ColumnLayoutController({
				frame,
				flow,
				writingMode: this.writingMode,
				gap: this.gap,
				onMeasured: () => {
					this.stats.measures += 1;
				},
				onScheduledMeasure: (_metrics, changed) => {
					if (changed) this.onAsyncLayoutChange();
				},
			}),
		};
		this.items.push(item);
		item.layout.prepare();
	}

	private buildItems(): void {
		const hasCover = Boolean(this.o.frontmatterCoverHtml);
		this.hasCover = hasCover;
		if (hasCover) this.createFixedPage("cover", this.o.frontmatterCoverHtml ?? null);
		const segments = splitIntoBookSegments(this.o.bodyHtml, this.doc);
		for (const segment of segments) {
			if (segment.kind === "title-page") {
				this.createFixedPage("title", null, segment);
			} else if (htmlHasVisibleContent(segment.html, this.doc)) {
				this.createFlow(segment.html);
			}
		}
		this.pageItems = this.items.map((item) => ({ kind: item.kind, sectionId: item.sectionId }));
		this.collectOutline();
	}

	private collectOutline(): void {
		const outline: BookOutlineItem[] = [];
		this.items.forEach((item, itemIndex) => {
			if (item.kind !== "flow") {
				if (item.kind === "cover") return;
				const heading = item.page.querySelector("h1, h2, h3, h4, h5, h6");
				const text = heading?.textContent?.trim() ?? "";
				if (heading && text) outline.push({ level: Number(heading.tagName.slice(1)) || 1, text, itemIndex, flowOrdinal: null, offset: 0 });
				return;
			}
			for (const heading of item.builder.headings) {
				outline.push({ level: heading.level, text: heading.text, itemIndex, flowOrdinal: item.ordinal, offset: heading.offset });
			}
		});
		this.outline = outline;
	}

	// ------------------------------------------------------------------ building

	private flowItems(): FlowItem[] {
		return this.items.filter((item): item is FlowItem => item.kind === "flow");
	}

	/** The flow being built, or the next one that has not started. Null when every flow is built. */
	private currentBuildItem(): FlowItem | null {
		for (const item of this.items) {
			if (item.kind === "flow" && item.state !== "built") return item;
		}
		return null;
	}

	get buildDone(): boolean {
		return this.currentBuildItem() === null;
	}

	/** Grow the first flow to a few pages so that the first page can be shown at once. */
	private startFirstFlow(): void {
		const first = this.currentBuildItem();
		if (!first) return;
		first.state = "building";
		first.builder.appendChunk(GROW_STEP_BLOCKS);
		let metrics = first.layout.measure();
		// a hidden view cannot be measured: leave the rest to the background build (the resize observer measures when it shows)
		while (metrics && !first.builder.done && metrics.pageCount < FIRST_PAGES) {
			first.builder.appendChunk(GROW_STEP_BLOCKS);
			metrics = first.layout.measure();
		}
		if (first.builder.done) first.state = "built";
	}

	/**
	 * One background step: append the next chunk of the flow being built, measure, update the sequence. A far jump that only needs the blocks to be in
	 * (`measure` false) skips the measure of the flow built so far (it sets the flow's variables again and reads its scroll size): it only lays out what the
	 * step added, and measures once it is satisfied (or when a flow is complete).
	 */
	private buildStep(measure = true): boolean {
		const item = this.currentBuildItem();
		if (!item) return false;
		if (item.state === "unbuilt") item.state = "building";
		item.builder.appendByText(CHUNK_TEXT);
		this.stats.chunks += 1;
		if (item.builder.done) item.state = "built";
		if (measure || item.state === "built") {
			item.layout.measure();
			this.refreshSequence();
		} else {
			// lay out what this step added now (a small, incremental pass), not all of it at the next frame or at the end: no step leaves a big pass behind
			item.flow.getBoundingClientRect();
		}
		return true;
	}

	/** Measure the flow being built and refresh the sequence (what a step that skipped the measure left undone). */
	private measureCurrent(): void {
		const current = this.currentBuildItem();
		if (current && current.state !== "unbuilt") current.layout.measure();
		this.refreshSequence();
	}

	/** `afterFirstFrame`: let two frames be painted before the background build takes the thread (the first chunk costs about one frame). */
	private scheduleBuild(afterFirstFrame = false): void {
		if (this.destroyed || this.buildDone) return;
		// a request that waits for blocks does not wait out the rest after a page turn
		if (this.buildResting && this.waiter !== null && this.buildTimer !== null) {
			this.win.clearTimeout(this.buildTimer);
			this.buildTimer = null;
			this.buildResting = false;
		}
		if (this.buildTimer !== null) return;
		const run = (): void => {
			this.buildTimer = null;
			this.buildResting = false;
			if (this.destroyed) return;
			// paused: nothing is built unless a far jump waits for it (it restarts this loop; the next run ends it again)
			if (this.buildPaused && this.waiter === null) return;
			// the reader has just turned a page: the next step waits until the rest is over (not while a request waits for blocks)
			const rest = this.waiter === null ? this.buildRestUntil - this.now() : 0;
			if (rest > 0) {
				this.buildResting = true;
				this.buildTimer = this.win.setTimeout(run, rest);
				return;
			}
			this.buildStep(this.waiter === null || this.waiter.needsMetrics);
			this.checkWaiter();
			if (this.destroyed) return;
			this.emitState(false);
			this.scheduleBuild();
		};
		if (afterFirstFrame) {
			// a placeholder id keeps `scheduleBuild` from being called twice; the rAF callback hands over to a macrotask
			this.buildTimer = -1;
			this.win.requestAnimationFrame(() =>
				this.win.requestAnimationFrame(() => {
					if (this.destroyed) return;
					this.buildTimer = this.win.setTimeout(run, 0);
				}),
			);
			return;
		}
		this.buildTimer = this.win.setTimeout(run, 0);
	}

	/**
	 * Run `then` once `satisfied()` holds (at once if it already does), after the background build has appended what it needs, one chunk per
	 * macrotask: the page stays still and responsive meanwhile. A request replaces the one waiting. If everything is built and `satisfied` still
	 * does not hold, `then` runs anyway (it works with what exists).
	 */
	private whenBuilt(satisfied: () => boolean, then: () => void, needsMetrics = false): void {
		this.clearWaiter();
		if (satisfied() || this.buildDone) {
			then();
			return;
		}
		this.waiter = { satisfied, then, needsMetrics };
		this.busyTimer = this.win.setTimeout(() => {
			this.busyTimer = null;
			if (this.waiter && !this.destroyed) this.root.setAttribute("data-busy", "true");
		}, BUSY_DELAY_MS);
		this.scheduleBuild(false);
	}

	private clearWaiter(): void {
		this.waiter = null;
		this.pendingTarget = null;
		if (this.busyTimer !== null) {
			this.win.clearTimeout(this.busyTimer);
			this.busyTimer = null;
		}
		this.root.removeAttribute("data-busy");
	}

	/** After a build step: let the waiting request go ahead if the blocks it needed are in. */
	private checkWaiter(): void {
		const waiter = this.waiter;
		if (!waiter) return;
		if (waiter.satisfied() || this.buildDone) {
			this.clearWaiter();
			if (!waiter.needsMetrics) this.measureCurrent();
			waiter.then();
		}
	}

	private refreshSequence(): void {
		const counts: Record<string, number> = {};
		for (const item of this.items) {
			if (item.kind === "flow" && item.state !== "unbuilt") counts[item.sectionId] = item.layout.pageCount;
		}
		const firstOpen = this.items.findIndex((item) => item.kind === "flow" && item.state !== "built");
		this.sequence = buildBookPageSequence(this.pageItems, counts, firstOpen === -1 ? this.items.length - 1 : firstOpen);
	}

	// ------------------------------------------------------------------ pages

	private openFirstPage(): void {
		if (!this.o.restoreAnchor) {
			this.showPage(0, "restore");
			this.anchor = this.captureAnchor();
			return;
		}
		// the note may have changed since the place was taken: find it again by the characters around it
		const restore = this.relocateRestoreAnchor(this.o.restoreAnchor);
		// the reader's place from the book this one replaces: show nothing until the blocks up to it are in (usually at once; deep in a long book,
		// a chunk per macrotask), then open exactly there
		this.anchor = restore;
		this.restoring = true;
		this.root.setAttribute("data-restoring", "true");
		// the frame the place is in is made the active one now, while its flow is small (switching it after the flow is built restyles all of it)
		const flows = this.flowItems();
		const target = restore.kind === "text" && flows.length > 0 ? flows[Math.min(restore.flowOrdinal, flows.length - 1)] : null;
		if (target) this.setFrameActive(target, true);
		this.whenBuilt(
			() => this.anchorSatisfied(restore),
			() => this.finishRestore(),
		);
	}

	private finishRestore(): void {
		if (this.destroyed) return;
		this.restoring = false;
		this.root.removeAttribute("data-restoring");
		this.refreshSequence();
		const anchor = this.anchor;
		const index = anchor ? this.resolveAnchorSync(anchor) : null;
		this.showPage(index ?? 0, "restore");
		if (this.constructed) this.markReady();
	}

	/**
	 * Show, in this book, the place `anchor` names (taken in the book that is on screen, so in the old text), once the blocks it needs are in; then `done`.
	 * The swap uses it when the reader moved while this book was being built. This book stays hidden and takes no page request until `done`.
	 */
	retarget(anchor: BookAnchor, done: () => void): void {
		if (this.destroyed) return;
		const restore = this.relocateRestoreAnchor(anchor);
		this.anchor = restore;
		this.restoring = true;
		this.root.setAttribute("data-restoring", "true");
		this.whenBuilt(
			() => this.anchorSatisfied(restore),
			() => {
				if (this.destroyed) return;
				this.restoring = false;
				this.root.removeAttribute("data-restoring");
				this.refreshSequence();
				const index = this.resolveAnchorSync(restore);
				this.showPage(index ?? 0, "restore");
				done();
			},
		);
	}

	/**
	 * An anchor from the old text, for this text. The characters before and after the place decide (anchor-relocate.ts); with none that match, the old
	 * offset if it is still inside the text, else only the share of the book (an offset of NaN).
	 */
	private relocateRestoreAnchor(anchor: BookAnchor): BookAnchor {
		if (anchor.kind !== "text") return anchor;
		const flows = this.flowItems();
		if (flows.length === 0) return anchor;
		const home = Math.min(anchor.flowOrdinal, flows.length - 1);
		// A chapter added or removed before the place moves it into the flow next door: look in the flows in the order of how far their number is from the
		// old one, first for the characters on both sides, then for one side alone (the same limits in each flow)
		const order = flows.map((_, i) => i).sort((a, b) => Math.abs(a - home) - Math.abs(b - home) || a - b);
		for (const partial of [false, true]) {
			for (const i of order) {
				const text = flows[i].builder.fullText;
				const relocated = relocateAnchorOffset(text, anchor, undefined, { partial });
				if (relocated !== null) return { ...anchor, flowOrdinal: flows[i].ordinal, offset: relocated, ...captureAnchorContext(text, relocated) };
			}
		}
		const text = flows[home].builder.fullText;
		if (Number.isFinite(anchor.offset) && anchor.offset < text.length) return { ...anchor, flowOrdinal: flows[home].ordinal };
		return { ...anchor, flowOrdinal: flows[home].ordinal, offset: Number.NaN };
	}

	/** Show a global page (clamped). Only the active frame and its flow's transform change. */
	private showPage(globalIndex: number, source: "user" | "restore" | "layout"): void {
		const location = resolveBookPageLocation(this.sequence, globalIndex);
		const shownItem = location ? this.items[location.itemIndex] : null;
		// only the frames whose state changes are touched (a frame is hidden by clip and aria-hidden, which its content does not inherit)
		for (const item of this.items) this.setFrameActive(item, item === shownItem);
		if (!location) {
			this.pageIndex = 0;
			this.targetIndex = 0;
			this.updateFurniture();
			this.emitState(true);
			return;
		}
		const item = this.items[location.itemIndex];
		if (item.kind === "flow") item.layout.setPage(location.localPageIndex);
		this.pageIndex = location.startPageIndex + location.localPageIndex;
		this.targetIndex = this.pageIndex;
		this.shownOnce = true;
		if (source === "user") this.anchor = this.captureAnchor();
		this.updateFurniture();
		this.emitState(true);
	}

	private setFrameActive(item: Item, active: boolean): void {
		const value = active ? "true" : "false";
		if (item.frame.getAttribute("data-active") === value) return;
		// the focus leaves a frame before it is hidden (a link in it would drop the focus to the body, where the page keys do not reach the book)
		if (!active && item.frame.contains(this.doc.activeElement)) this.focus();
		item.frame.setAttribute("data-active", value);
		if (active) item.frame.removeAttribute("aria-hidden");
		else item.frame.setAttribute("aria-hidden", "true");
	}

	/** The page the reader asked for: with an effect (for the reader's own page changes), or at once. */
	private requestPage(target: number, source: "user" | "program", options?: { instant?: boolean }): void {
		if (this.destroyed || this.restoring) return;
		if (source === "user") {
			// While the reader turns (keys, wheel, scrubber, outline, link, tap), the background build rests: a step holds the thread for 0.1 s or
			// more, and a key that comes during it waits (1.5.1). A page that is not built yet is still built for at once (`whenBuilt`).
			this.buildRestUntil = this.now() + BUILD_REST_MS;
			this.dropStrayCaret();
		}
		const wanted = Number.isFinite(target) ? Math.max(0, Math.floor(target)) : Number.POSITIVE_INFINITY;
		if (!this.buildDone && (wanted === Number.POSITIVE_INFINITY || this.sequence.pageCount - 1 < wanted)) {
			// the pages are not built yet: they are appended one chunk per macrotask and the page is shown when they are in (the last request wins)
			this.whenBuilt(
				() => wanted !== Number.POSITIVE_INFINITY && this.sequence.pageCount - 1 >= wanted,
				() => this.requestPage(wanted === Number.POSITIVE_INFINITY ? this.sequence.pageCount - 1 : wanted, source, options),
				wanted !== Number.POSITIVE_INFINITY,
			);
			if (this.waiter) this.pendingTarget = wanted;
			return;
		}
		this.clearWaiter();
		const clamped = Math.max(0, Math.min(this.sequence.pageCount - 1, Number.isFinite(wanted) ? wanted : this.sequence.pageCount - 1));
		if (options?.instant) {
			// a drag of the scrubber: stop whatever effect runs and show the page now
			this.abortTurn();
			this.targetIndex = clamped;
			this.showPage(clamped, source === "user" ? "user" : "layout");
			return;
		}
		if (this.fadingOut) {
			// the old page is still fading out: the page that will be shown is the latest one asked for
			this.targetIndex = clamped;
			return;
		}
		if (clamped === this.targetIndex && !this.cancelTurn) return;
		const previous = this.targetIndex;
		this.targetIndex = clamped;
		const turn = shouldTriggerTurn({ previousPageIndex: this.shownOnce ? previous : null, nextPageIndex: clamped, suppress: source !== "user" });
		this.stats.turns += turn ? 1 : 0;
		this.abortTurn();
		const elements = { stage: this.stage, mask: this.mask, overlay: this.overlay };
		const effect = this.effect;
		if (!turn || effect === "none" || prefersReducedMotion(this.win)) {
			clearTurnElements(elements);
			this.showPage(clamped, source === "user" ? "user" : "layout");
			return;
		}
		const direction = resolveTurnDirection(previous, clamped);
		if (effect === "slide") {
			this.showPage(clamped, "user");
			this.cancelTurn = startSlide(elements, direction, this.writingMode);
			return;
		}
		// fade / blur: the old page fades out, the page switches, the new page fades in
		this.fadingOut = true;
		this.cancelTurn = beginFadeOut(this.stage, effect, () => {
			this.fadingOut = false;
			if (this.destroyed) return;
			this.cancelTurn = null;
			this.showPage(this.targetIndex, "user");
			this.cancelTurn = beginFadeIn(this.stage, effect);
		});
	}

	/** Stop a running effect (its classes come off; a fade-out that did not finish does not switch the page). */
	private abortTurn(): void {
		this.fadingOut = false;
		if (this.cancelTurn) {
			this.cancelTurn();
			this.cancelTurn = null;
		}
		clearTurnElements({ stage: this.stage, mask: this.mask, overlay: this.overlay });
	}

	next(): void {
		this.requestPage((this.pendingTarget ?? this.targetIndex) + 1, "user");
	}

	previous(): void {
		this.requestPage((this.pendingTarget ?? this.targetIndex) - 1, "user");
	}

	first(): void {
		this.requestPage(0, "user");
	}

	last(): void {
		this.requestPage(Number.POSITIVE_INFINITY, "user");
	}

	/** `instant`: no page-turn effect (the scrubber's drag shows each page it passes at once). */
	goToPage(globalIndex: number, options?: { instant?: boolean }): void {
		this.requestPage(globalIndex, "user", options);
	}

	/**
	 * Go to an outline entry. The blocks up to it are appended one chunk per macrotask if they are not in yet (a busy mark shows after a moment);
	 * its page comes from its rect once they are (no scrollIntoView).
	 */
	jumpToOutline(entry: BookOutlineItem): void {
		if (this.destroyed || this.restoring) return;
		const anchor: BookAnchor =
			entry.flowOrdinal === null
				? { kind: "fixed", itemIndex: entry.itemIndex }
				: { kind: "text", flowOrdinal: entry.flowOrdinal, offset: entry.offset, ratio: 0 };
		this.whenBuilt(
			() => this.anchorSatisfied(anchor),
			() => {
				const index = this.resolveAnchorSync(anchor);
				if (index !== null) this.requestPage(index, "user");
			},
		);
	}

	getOutline(): BookOutlineItem[] {
		return this.outline;
	}

	// ------------------------------------------------------------------ position

	/** The reader's place as a char offset of the first character on the page (or the fixed page). Null when nothing is shown. */
	private captureAnchor(): BookAnchor | null {
		const location = resolveBookPageLocation(this.sequence, this.pageIndex);
		if (!location) return null;
		const item = this.items[location.itemIndex];
		if (item.kind !== "flow") return { kind: "fixed", itemIndex: location.itemIndex };
		const metrics = item.layout.metrics;
		// the fallback when the page has no text to hold on to (an image page): the place as a share of the whole flow. While the flow is still being
		// built its pages are only the part that exists, so the share is scaled by how much of the text is in.
		const progress = item.state === "built" || item.builder.textLength <= 0 ? 1 : item.builder.builtTextLength / item.builder.textLength;
		const ratio = metrics && metrics.pageCount > 0 ? (location.localPageIndex / metrics.pageCount) * progress : 0;
		const offset = metrics
			? readFirstVisibleOffset({
					frame: item.frame,
					flow: item.flow,
					writingMode: this.writingMode,
					inlinePadding: metrics.inlinePadding,
					fontSize: this.o.settings.fontSize,
					lineBox: this.o.settings.fontSize * this.o.settings.lineHeight,
				})
			: null;
		const context = offset === null ? null : captureAnchorContext(item.builder.fullText, offset);
		return { kind: "text", flowOrdinal: item.ordinal, offset: offset ?? Number.NaN, ratio, ...(context ?? {}) };
	}

	/** For the pager that replaces this one (a re-render): where the reader is now. */
	getAnchor(): BookAnchor | null {
		return this.anchor ?? this.captureAnchor();
	}

	/**
	 * Are the blocks an anchor needs in the live flows? A fixed page needs every flow before it complete; a text anchor needs the flows before its flow
	 * complete and its flow built through its offset (an anchor with no offset, only a share, needs its flow complete).
	 */
	private anchorSatisfied(anchor: BookAnchor): boolean {
		const current = this.currentBuildItem();
		if (!current) return true;
		const currentIndex = this.items.indexOf(current);
		if (anchor.kind === "fixed") return currentIndex > Math.min(anchor.itemIndex, this.items.length - 1);
		const flows = this.flowItems();
		if (flows.length === 0) return true;
		const target = flows[Math.min(anchor.flowOrdinal, flows.length - 1)];
		const targetIndex = this.items.indexOf(target);
		if (currentIndex > targetIndex) return true;
		if (currentIndex < targetIndex) return false;
		if (Number.isNaN(anchor.offset) || current.state === "unbuilt") return false;
		return current.builder.builtTextLength > anchor.offset;
	}

	/** The global page that shows an anchor (call when `anchorSatisfied`; the book has been measured since the last block was added). Null when it cannot be resolved. */
	private resolveAnchorSync(anchor: BookAnchor): number | null {
		if (anchor.kind === "fixed") {
			const index = Math.min(anchor.itemIndex, this.items.length - 1);
			if (index < 0) return null;
			return this.sequence.entries.find((entry) => entry.itemIndex === index)?.startPageIndex ?? null;
		}
		const flows = this.flowItems();
		if (flows.length === 0) return null;
		const flow = flows[Math.min(anchor.flowOrdinal, flows.length - 1)];
		if (flow.state === "unbuilt") return null;
		const itemIndex = this.items.indexOf(flow);
		const entry = this.sequence.entries.find((e) => e.itemIndex === itemIndex);
		const metrics = flow.layout.metrics;
		if (!entry || !metrics) return null;
		if (!Number.isNaN(anchor.offset)) {
			const local = pageOfTextOffset({ flow: flow.flow, offset: anchor.offset, pitch: metrics.pitch, pageCount: metrics.pageCount, writingMode: this.writingMode });
			if (local !== null) return entry.startPageIndex + local;
		}
		const share = Number.isFinite(anchor.ratio) ? anchor.ratio : 0;
		// (the share came from `local / pageCount`: a hair of slack keeps the multiplication from falling just under the page it started from)
		return entry.startPageIndex + Math.max(0, Math.min(metrics.pageCount - 1, Math.floor(share * metrics.pageCount + 1e-9)));
	}

	/** Re-show the reader's place after a layout change (a resize, a font that finished loading, an image). The anchor itself is kept. */
	private restoreAnchorPage(): void {
		if (this.restoring) return;
		this.refreshSequence();
		const anchor = this.anchor;
		const index = anchor && this.anchorSatisfied(anchor) ? this.resolveAnchorSync(anchor) : null;
		if (this.fadingOut) {
			// the reader has asked for a page and the old one is still fading out: that request stands (it shows when the fade-out ends), only kept inside the book
			this.targetIndex = Math.max(0, Math.min(this.targetIndex, this.sequence.pageCount - 1));
			return;
		}
		this.abortTurn();
		this.showPage(index ?? this.pageIndex, "layout");
	}

	private onAsyncLayoutChange(): void {
		if (this.destroyed) return;
		this.restoreAnchorPage();
	}

	// ------------------------------------------------------------------ resize

	private setupResizeObserver(): void {
		const RO = this.win.ResizeObserver;
		if (!RO) return;
		this.lastRootSize = { width: this.root.clientWidth, height: this.root.clientHeight };
		this.resizeObserver = new RO(() => {
			if (this.destroyed) return;
			this.beginResizeFreeze();
			if (this.resizeTimer !== null) this.win.clearTimeout(this.resizeTimer);
			this.resizeTimer = this.win.setTimeout(() => {
				this.resizeTimer = null;
				this.handleResize();
			}, RESIZE_DEBOUNCE_MS);
		});
		this.resizeObserver.observe(this.root);
		this.disposers.push(() => this.resizeObserver?.disconnect());
	}

	/**
	 * The frames follow the root at once but the flows' columns keep the old size until the debounce ends: a frame that grew would show the head of the
	 * next page, one that shrank would cut the page. So until then the frames keep the size the flows were laid out for.
	 */
	private beginResizeFreeze(): void {
		if (this.resizing) return;
		const width = this.root.clientWidth;
		const height = this.root.clientHeight;
		if (width === this.lastRootSize.width && height === this.lastRootSize.height) return;
		const metrics = this.flowItems().find((item) => item.layout.metrics)?.layout.metrics;
		if (!metrics) return;
		this.resizing = true;
		// on each frame, not on the root: the two variables are not inherited (see styles.css), and setting an inherited one on the root restyles the whole text
		for (const item of this.items) {
			item.frame.setCssProps({
				"--tategaki-book-frozen-width": `${metrics.frameWidth}px`,
				"--tategaki-book-frozen-height": `${metrics.frameHeight}px`,
			});
		}
		this.root.setAttribute("data-resizing", "true");
	}

	private endResizeFreeze(): void {
		if (!this.resizing) return;
		this.resizing = false;
		this.root.removeAttribute("data-resizing");
	}

	private handleResize(): void {
		if (this.destroyed) return;
		this.endResizeFreeze();
		const width = this.root.clientWidth;
		const height = this.root.clientHeight;
		if (width === this.lastRootSize.width && height === this.lastRootSize.height) return;
		if (width === 0 || height === 0) return; // hidden: keep the layout, measure when it comes back
		this.lastRootSize = { width, height };
		const t0 = this.win.performance.now();
		for (const item of this.items) {
			if (item.kind !== "flow") continue;
			// a flow that has not started yet gets the new size now, while it is empty
			if (item.state === "unbuilt") item.layout.prepare();
			else item.layout.measure();
		}
		const t1 = this.win.performance.now();
		this.restoreAnchorPage();
		this.stats.lastResize = { measureMs: t1 - t0, restoreMs: this.win.performance.now() - t1 };
		this.stats.resizes += 1;
	}

	/** True once the host element belongs to another window (a popout): the owner builds a new pager there. */
	isWindowStale(): boolean {
		return this.container.ownerDocument !== this.doc || this.root.ownerDocument !== this.doc;
	}

	// ------------------------------------------------------------------ input

	private setupInput(): void {
		const container = this.container;
		const add = (
			target: EventTarget,
			type: string,
			handler: (event: Event) => void,
			options?: AddEventListenerOptions,
		): void => {
			target.addEventListener(type, handler, options);
			this.disposers.push(() => target.removeEventListener(type, handler, options));
		};
		add(container, "keydown", (event) => this.handleKeydown(event as KeyboardEvent));
		add(container, "wheel", (event) => this.handleWheel(event as WheelEvent), { passive: false });
		add(this.doc, "wheel", (event) => this.handleWheel(event as WheelEvent), { passive: false, capture: true });
		add(container, "pointerdown", (event) => this.handlePointerDown(event as PointerEvent), { capture: true });
		add(container, "pointerup", (event) => this.handlePointerUp(event as PointerEvent));
		add(container, "pointercancel", () => {
			this.pointerStart = null;
		});
		// a link in the text that takes focus (Tab) is on some page: show that page. Nothing here may scroll: the pages move by a transform only.
		add(this.root, "focusin", (event) => this.handleFocusIn(event as FocusEvent));
		add(container, "scroll", () => this.resetScroll(), { capture: true });
	}

	/** Frames, stage, root and the host never scroll: a focus that tried to reveal an element on a far page is undone (the transform decides what shows). */
	private resetScroll(): void {
		const targets: HTMLElement[] = [this.container, this.root, this.stage];
		for (const item of this.items) targets.push(item.frame);
		for (const el of targets) {
			if (el.scrollTop !== 0) el.scrollTop = 0;
			if (el.scrollLeft !== 0) el.scrollLeft = 0;
		}
	}

	private handleFocusIn(event: FocusEvent): void {
		const target = event.target as Element | null;
		if (!target || typeof target.getBoundingClientRect !== "function") return;
		this.resetScroll();
		const itemIndex = this.items.findIndex((item) => item.kind === "flow" && item.flow.contains(target));
		if (itemIndex < 0) return;
		const item = this.items[itemIndex];
		if (item.kind !== "flow") return;
		const metrics = item.layout.metrics;
		const entry = this.sequence.entries.find((e) => e.itemIndex === itemIndex);
		if (!metrics || !entry) return;
		const local = computeHeadingJumpLocalPageIndex({
			targetRect: target.getBoundingClientRect(),
			flowRect: item.flow.getBoundingClientRect(),
			pagePitch: metrics.pitch,
			writingMode: this.writingMode,
			pageCount: metrics.pageCount,
		});
		this.requestPage(entry.startPageIndex + local, "user");
	}

	private targetWithinContainer(target: EventTarget | null): boolean {
		const node = target as Node | null;
		if (!node || typeof node.nodeType !== "number") return false;
		const element = node.nodeType === 1 ? (node as Element) : node.parentElement;
		return Boolean(element && this.container.contains(element));
	}

	/** A modal, menu or popover is open: no page keys, no wheel. */
	private isOverlayOpen(): boolean {
		return (
			this.doc.querySelectorAll(".modal-container").length > 0 ||
			this.doc.querySelector(".menu") !== null ||
			this.doc.querySelector(".popover") !== null
		);
	}

	private isInActiveLeaf(): boolean {
		// a popout window normally shows a single view
		if (this.win !== window) return true;
		const activeLeaf = this.doc.querySelector(".workspace-leaf.mod-active");
		if (!activeLeaf) return true;
		return activeLeaf.contains(this.container);
	}

	private blocked(): boolean {
		return isPageKeyBlocked({ overlayOpen: this.isOverlayOpen(), inActiveLeaf: this.isInActiveLeaf() });
	}

	private handleKeydown(event: KeyboardEvent): void {
		if (!this.targetWithinContainer(event.target)) return;
		if (this.blocked()) return;
		const action = resolveBookKeyAction(event.key, event, this.writingMode);
		if (!action) return;
		event.preventDefault();
		if (action.kind === "first") this.first();
		else if (action.kind === "last") this.last();
		else if (action.direction === "next") this.next();
		else this.previous();
	}

	private handleWheel(event: WheelEvent): void {
		if (event.defaultPrevented) return;
		if (!this.targetWithinContainer(event.target)) return;
		if (this.blocked()) return;
		if (this.isWithinScrollableElement(event.target)) return;
		if (this.scrubber?.contains(event.target)) return;
		// Ctrl (a pinch), Meta and Alt are not page turns: the default action stays
		if (isBookWheelModifierIgnored(event)) return;
		event.preventDefault();
		const direction = this.wheel.handle({
			writingMode: this.writingMode,
			deltaX: event.deltaX,
			deltaY: event.deltaY,
			deltaMode: event.deltaMode,
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey,
			altKey: event.altKey,
			nowMs: event.timeStamp,
		});
		if (direction === "next") this.next();
		else if (direction === "previous") this.previous();
	}

	/** A scrollable child (a settings panel) keeps its own wheel. */
	private isWithinScrollableElement(target: EventTarget | null): boolean {
		const node = target as Node | null;
		let el: Element | null = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null;
		while (el && el !== this.container) {
			const cl = el.classList;
			if (
				cl.contains("modal") ||
				cl.contains("modal-container") ||
				cl.contains("setting-item") ||
				cl.contains("vertical-tab-content") ||
				cl.contains("tategaki-control-panel") ||
				cl.contains("control-panel-content") ||
				cl.contains("tategaki-reading-outline-panel")
			) {
				return true;
			}
			if (cl.contains("view-content") || cl.contains("workspace-leaf-content")) {
				el = el.parentElement;
				continue;
			}
			const style = (el.ownerDocument.defaultView ?? window).getComputedStyle(el);
			const scrollable = style.overflowY === "auto" || style.overflowY === "scroll" || style.overflowX === "auto" || style.overflowX === "scroll";
			if (scrollable && el !== this.container && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)) return true;
			el = el.parentElement;
		}
		return false;
	}

	private handlePointerDown(event: PointerEvent): void {
		// a pointer that starts on the scrubber is the scrubber's (it must not become a tap or a swipe of the text)
		if (this.scrubber?.contains(event.target)) return;
		this.focus();
		if (event.pointerType && event.pointerType !== "touch" && event.pointerType !== "pen") return;
		this.pointerStart = { x: event.clientX, y: event.clientY, time: Date.now() };
	}

	private handlePointerUp(event: PointerEvent): void {
		const start = this.pointerStart;
		if (!start) return;
		this.pointerStart = null;
		const deltaX = event.clientX - start.x;
		const deltaY = event.clientY - start.y;
		const elapsed = Date.now() - start.time;
		const isTap = Math.abs(deltaX) <= 12 && Math.abs(deltaY) <= 12 && elapsed <= 400;
		let move: BookPageMove | null;
		if (isTap) {
			const rect = this.container.getBoundingClientRect();
			move = resolveTapDirection(event.clientX, rect);
		} else {
			move = resolveSwipeDirection(deltaX, deltaY, this.writingMode);
		}
		if (move === "next") this.next();
		else if (move === "prev") this.previous();
	}

	// ------------------------------------------------------------------ header / footer

	private ensureFurniture(): void {
		const p = this.o.previewSettings;
		const headerContent = p.headerContent ?? "none";
		const footerContent = p.footerContent ?? "pageNumber";
		const make = (existing: HTMLElement | null, content: HeaderFooterContent, kind: "header" | "footer", align: string): HTMLElement | null => {
			if (content === "none") {
				existing?.remove();
				return null;
			}
			const el = existing ?? windowDomHelpers(this.doc).createDiv();
			el.className = `tategaki-book-${kind} align-${align}`;
			if (!existing) this.root.appendChild(el);
			return el;
		};
		this.headerEl = make(this.headerEl, headerContent, "header", p.headerAlign ?? "center");
		this.footerEl = make(this.footerEl, footerContent, "footer", p.footerAlign ?? "center");
	}

	private furnitureText(content: HeaderFooterContent, page: number, total: number): string {
		switch (content) {
			case "title":
				return this.o.title;
			case "pageNumber":
				return (this.o.previewSettings.pageNumberFormat ?? "currentTotal") === "current" ? `${page}` : `${page} / ${total}`;
			default:
				return "";
		}
	}

	private updateFurniture(): void {
		const { displayPage, displayTotal } = this.displayNumbers();
		this.scrubber?.update(
			this.pageIndex,
			this.sequence.pageCount,
			scrubberLabelText({ hasCover: this.hasCover, pageIndex: this.pageIndex, pageCount: this.sequence.pageCount, coverLabel: t("view.reading.scrubber.cover") }),
		);
		const p = this.o.previewSettings;
		// the cover (page 0) shows no header and no footer: it is not a page of the body
		const onCover = this.hasCover && this.pageIndex === 0 && this.sequence.pageCount > 0;
		if (this.headerEl) {
			this.headerEl.textContent = this.furnitureText(p.headerContent ?? "none", displayPage, displayTotal);
			this.headerEl.classList.toggle("is-cover-hidden", onCover);
		}
		if (this.footerEl) {
			this.footerEl.textContent = this.furnitureText(p.footerContent ?? "pageNumber", displayPage, displayTotal);
			this.footerEl.classList.toggle("is-cover-hidden", onCover);
		}
	}

	private displayNumbers(): { displayPage: number; displayTotal: number } {
		return resolveDisplayPageNumbers(this.hasCover, this.pageIndex, this.sequence.entries.some((e) => e.pageCount > 0) ? this.sequence.pageCount : 0);
	}

	// ------------------------------------------------------------------ state

	getState(): BookPagerState {
		const { displayPage, displayTotal } = this.displayNumbers();
		return {
			pageIndex: this.pageIndex,
			pageCount: this.sequence.pageCount,
			displayPage,
			displayTotal,
			buildDone: this.buildDone,
			progress: progressRatioForPageIndex(this.pageIndex, this.sequence.pageCount),
		};
	}

	private now(): number {
		return this.win.performance?.now?.() ?? Date.now();
	}

	private emitState(force: boolean): void {
		if (this.restoring) return;
		const now = this.now();
		if (!force && now - this.lastEmit < STATE_EMIT_INTERVAL_MS && !this.buildDone) return;
		this.lastEmit = now;
		this.updateFurniture();
		this.o.onStateChange?.(this.getState());
	}

	/**
	 * What the tests look at (not used by the view): the frames and flows with their cached metrics, and the window the pager belongs to.
	 */
	inspect(): {
		root: HTMLElement;
		stage: HTMLElement;
		pageIndex: number;
		items: Array<{
			kind: Item["kind"];
			frame: HTMLElement;
			flow: HTMLElement | null;
			metrics: FlowItem["layout"]["metrics"];
			state: "unbuilt" | "building" | "built" | "fixed";
			measureCount: number;
		}>;
		gap: number;
		doc: Document;
		/** the path a layout change takes (what an image that finishes loading does), run by hand */
		layoutChanged: () => void;
		restoring: boolean;
		resizing: boolean;
		busy: boolean;
		/** a far jump or a restore is waiting for blocks to be appended */
		waiting: boolean;
	} {
		return {
			root: this.root,
			stage: this.stage,
			pageIndex: this.pageIndex,
			gap: this.gap,
			doc: this.doc,
			layoutChanged: () => this.onAsyncLayoutChange(),
			restoring: this.restoring,
			resizing: this.resizing,
			busy: this.root.getAttribute("data-busy") === "true",
			waiting: this.waiter !== null || this.restoring,
			items: this.items.map((item) =>
				item.kind === "flow"
					? { kind: item.kind, frame: item.frame, flow: item.flow, metrics: item.layout.metrics, state: item.state, measureCount: item.layout.measureCount }
					: { kind: item.kind, frame: item.frame, flow: null, metrics: null, state: "fixed" as const, measureCount: 0 },
			),
		};
	}

	focus(): void {
		try {
			this.container.focus();
		} catch (_) {
			// noop
		}
		this.dropStrayCaret();
	}

	/**
	 * Opening the page viewer in the tab the note was edited in takes the editor out of the DOM, and its caret stays on the pane (`.workspace-leaf`).
	 * Chromium then looks for the next place the caret could go after every layout change: the book is `user-select: none`, so it walks all of it and a
	 * page turn takes more than a second (1.5.1, R8). Only that leftover is removed: a caret (never a range: the reader's selection elsewhere stays),
	 * on an element around the book or in its own pane, and not in anything that can be typed into.
	 */
	private dropStrayCaret(): void {
		const selection = this.doc.getSelection?.();
		if (!selection || selection.type !== "Caret") return;
		const node = selection.anchorNode;
		const element = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null;
		if (!element) return;
		const leaf = this.root.closest(".workspace-leaf");
		if (!element.contains(this.root) && !leaf?.contains(element)) return;
		// a text field's caret shows here as one beside the field: the field that has the focus keeps it
		if (isEditable(element) || isEditable(this.doc.activeElement)) return;
		selection.removeAllRanges();
	}

	/**
	 * May this pager take the focus when it is made? Yes when the focus is nowhere (the page body) or already in this view; no when it is in something
	 * else (the editor of the next pane).
	 */
	private mayTakeFocus(): boolean {
		const active = this.doc.activeElement;
		if (!active || active === this.doc.body) return true;
		const scope = this.container.closest(".workspace-leaf-content") ?? this.container;
		return scope.contains(active);
	}

	/** Stop the background build (a far jump that waits for blocks still builds what it needs). */
	pauseBuild(): void {
		this.buildPaused = true;
	}

	resumeBuild(): void {
		if (!this.buildPaused) return;
		this.buildPaused = false;
		this.scheduleBuild(false);
	}

	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		if (this.buildTimer !== null && this.buildTimer >= 0) this.win.clearTimeout(this.buildTimer);
		if (this.resizeTimer !== null) this.win.clearTimeout(this.resizeTimer);
		this.buildTimer = null;
		this.resizeTimer = null;
		this.clearWaiter();
		this.abortTurn();
		this.scrubber?.destroy();
		this.scrubber = null;
		for (const dispose of this.disposers.splice(0)) {
			try {
				dispose();
			} catch (_) {
				// noop
			}
		}
		for (const item of this.items) {
			if (item.kind === "flow") item.layout.destroy();
		}
		this.root.remove();
	}
}

/** Can this element be typed into (or is it inside something that can)? */
function isEditable(element: Element | null): boolean {
	if (!element) return false;
	if (element.closest("input, textarea, select")) return true;
	return (element as HTMLElement).isContentEditable === true;
}

function clampPadding(value: unknown, fallback: number): number {
	const n = Number(value ?? fallback);
	return Number.isFinite(n) ? Math.max(0, Math.min(200, n)) : fallback;
}
