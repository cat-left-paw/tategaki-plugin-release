// 1.5.0 A3e (D-A3e-1, D-A3e-2, D-A3e-4, D-A3e-6, D-A3e-7). New; not in Nyoze. The new writing mode's own outline: a list laid over the right side of the view (the look of the page viewer's outline panel, in the view's
// document, so it works in a popout window), made from the headings of the note (`outline-model.ts`), that shows the heading the caret is in, jumps to a heading on a click and folds its children in the list. It
// does not use Obsidian's outline. The panel is in the view's frame, not in the body that holds the display: the body's focus safety net sends a focus that lands in it back to the input surface.
//
// What it costs while it is open (D-A3e-7): at each change of the document the headings are read again (a scan of the line model's heading marks, a heading's text from the cache when its line is the same);
// the list's elements are made again only when the headings' levels, texts or order differ (a text alone changes the rows' labels in place); the caret's heading is a binary search at each selection change; nothing is read from the layout except when the heading
// the caret is in changes (to scroll the list to it).
import { setIcon } from "obsidian";
import { t } from "../../../shared/i18n";
import { DelayedAction } from "../../shared/delayed-action";
import { hasOpeningText, openingPreviewText } from "../pm/collapse-preview";
import { createCollapsePreview } from "./collapse-preview";
import { OutlineTextCache, activeHeadingIndex, collectOutlineItems, hasChildren, openingRange, outlineSignature, remapFolded, visibleActiveIndex, visibleOutlineItems, type OutlineItem, type OutlineState } from "./outline-model";

/** What the panel reads of the view: the document state the line model is in, and where the caret is. */
export interface PmModeOutlineSource { readonly state: OutlineState; readonly caret: number }
export interface PmModeOutlineHost {
	/** The note's state now, or null while the view has no note. */
	read(): PmModeOutlineSource | null;
	/** A click (or the Enter key) on a heading: the view moves the caret there (or says why it does not). */
	jump(item: OutlineItem): void;
	/** The panel was closed from itself (the close button, the Escape key): the focus goes back to the input surface. */
	returnFocus(): void;
	/** The panel was opened or closed. */
	changed?(): void;
	/** 1.5.0 A5 (D-A5-17): the panel's size or place may have changed (the view was resized). */
	placed?(): void;
}
export interface PmModeOutlineOptions {
	/** The view's frame (the column of the toolbar and the body): the panel is put in it. */
	frame: HTMLElement;
	/** The element that holds the display: the panel starts at its top edge (below the toolbar). */
	body: HTMLElement;
	host: PmModeOutlineHost;
}
export interface PmModeOutlineStats {
	/** How many times the headings were read from the line model. */
	scans: number;
	/** How many times the list's elements were made again. */
	rebuilds: number;
	/** How many times only the labels of the rows were written again (the same headings in the same order with another text: what typing in a heading does). */
	patches: number;
	/** How many headings' texts were read from the display's reading of their lines (the others came from the cache). */
	textReads: number;
	/** How many times the heading the caret is in was read. */
	activeReads: number;
	/** The time of the last scan of the headings, in ms. */
	lastScanMs: number;
}

/** Whether a leaf's view had the outline open when it was made again in the same leaf (a switch of the note, a move to another window): the new view opens it (once). */
const handOver = new WeakMap<object, boolean>();
export function rememberOutlineOpen(leaf: object, open: boolean): void { if (open) handOver.set(leaf, true); else handOver.delete(leaf); }
export function takeRememberedOutlineOpen(leaf: object): boolean { const open = handOver.get(leaf) === true; handOver.delete(leaf); return open; }

const INDENT_STEP = 12, INDENT_BASE = 12;
/** 1.5.0 A5 (D-A5-10): the preview of a heading's opening closes this long after the pointer has left the balloon button (Nyoze's 120ms). */
const OPENING_CLOSE_DELAY_MS = 120;
const OPENER_SELECTOR = ".tategaki-pm-outline-opening";

export class PmModeOutlinePanel {
	private root: HTMLElement | null = null;
	private listEl: HTMLElement | null = null;
	private opened = false;
	private items: OutlineItem[] = [];
	private signature = "";
	private markKey = "";
	private lastState: OutlineState | null = null;
	private activeIndex = -1;
	/** The headings (indexes into `items`) the list has folded: kept while the view lives, whether the panel is open or not. */
	private folded = new Set<number>();
	private rows = new Map<number, HTMLElement>();
	private labels = new Map<number, HTMLElement>();
	/** 1.5.0 A5 (D-A5-10): the balloon buttons of the rows whose heading has text under it (a row with none has no button). */
	private openers = new Map<number, HTMLElement>();
	private readonly preview = createCollapsePreview();
	private previewOwner: HTMLElement | null = null;
	private readonly closeDelay = new DelayedAction(OPENING_CLOSE_DELAY_MS);
	/** The list's elements are made for the headings in `items` (not so while the panel was just opened). */
	private rendered = false;
	private readonly cache = new OutlineTextCache();
	private observer: ResizeObserver | null = null;
	private escapeDisposer: (() => void) | null = null;
	private readonly counts: PmModeOutlineStats = { scans: 0, rebuilds: 0, patches: 0, textReads: 0, activeReads: 0, lastScanMs: 0 };
	constructor(private readonly options: PmModeOutlineOptions) {}

	get isOpen(): boolean { return this.opened; }
	/** The panel's element (for the tests); null while it is closed. */
	get element(): HTMLElement | null { return this.root; }
	stats(): PmModeOutlineStats { return { ...this.counts, textReads: this.cache.reads }; }
	/** Whether `node` is in the panel. */
	contains(node: Node | null): boolean { return !!node && !!this.root && this.root.contains(node); }

	toggle(): void { if (this.opened) this.close("toggle"); else this.open(); }
	open(): void {
		if (this.opened) return;
		const { frame } = this.options, doc = frame.ownerDocument;
		this.opened = true;
		const root = frame.createDiv({ cls: "tategaki-pm-outline-panel", attr: { role: "dialog", "aria-label": t("outline.title") } });
		this.root = root;
		const header = root.createDiv("tategaki-pm-outline-header");
		header.createSpan({ cls: "tategaki-pm-outline-title", text: t("outline.title") });
		const close = header.createEl("button", { cls: "clickable-icon tategaki-pm-outline-close", attr: { type: "button", "aria-label": t("common.close") } });
		setIcon(close, "x");
		close.addEventListener("click", event => { event.preventDefault(); this.close("button"); });
		const list = root.createDiv({ cls: "tategaki-pm-outline-list", attr: { role: "tree", "aria-label": t("outline.title") } });
		this.listEl = list;
		// (a press in the panel does not take the focus from the input surface: a composition goes on, and the surface keeps the caret; the keyboard reaches the panel with Tab)
		root.addEventListener("mousedown", event => { if (!(event.target as Element | null)?.closest("input, textarea")) event.preventDefault(); event.stopPropagation(); });
		root.addEventListener("pointerdown", event => event.stopPropagation());
		list.addEventListener("click", event => this.onListClick(event));
		// 1.5.0 A5 (D-A5-10): the preview of a heading's opening, on the balloon button (the list's scroll takes it away)
		list.addEventListener("pointerover", event => this.onPointerOver(event));
		list.addEventListener("pointerout", event => this.onPointerOut(event));
		list.addEventListener("scroll", () => this.hidePreview(), { passive: true });
		root.addEventListener("keydown", event => this.onKeyDown(event));
		// The Escape that closes the list: the view's own guard stops every Escape inside the view at the window (capture), before any listener of the elements, so the panel listens at the window too (a listener put
		// on the same target after the guard still runs). It closes the list only for a key whose target is in the panel (a shown preview goes for any Escape, D-A5-21).
		const win = doc.defaultView;
		if (win) {
			const onEscape = (event: KeyboardEvent): void => {
				if (event.key !== "Escape" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !this.root) return;
				const target = event.composedPath()[0] as Node | undefined;
				if (!target || !this.root.contains(target)) {
					// 1.5.0 A5 (D-A5-21): the list takes no focus, so the focus is usually in the input surface: an Escape from anywhere takes a shown preview away (the list stays; the key is not stopped, so what the Escape does elsewhere goes on)
					if (this.previewOwner) this.hidePreview();
					return;
				}
				event.preventDefault(); event.stopPropagation();
				this.close("escape");
			};
			win.addEventListener("keydown", onEscape, { capture: true });
			this.escapeDisposer = () => win.removeEventListener("keydown", onEscape, { capture: true });
			// The panel starts below the toolbar, whatever the toolbar's height is: the body's top edge, read again when the body changes (the toolbar made again, a resize).
			if (typeof win.ResizeObserver === "function") {
				this.observer = new win.ResizeObserver(() => { this.place(); this.options.host.placed?.(); });
				this.observer.observe(this.options.body);
			}
		}
		this.place();
		this.lastState = null; this.signature = ""; this.markKey = ""; this.activeIndex = -1;
		this.update();
		this.options.host.changed?.();
	}
	/** `reason`: where the closing came from; the focus goes back to the input surface after the panel's own close button and Escape, and after a toggle that found the focus inside the panel. */
	close(reason: "button" | "escape" | "toggle" | "view" = "button"): void {
		if (!this.opened) return;
		const root = this.root, hadFocus = !!root && root.contains(root.ownerDocument.activeElement);
		this.opened = false;
		this.observer?.disconnect(); this.observer = null;
		this.escapeDisposer?.(); this.escapeDisposer = null;
		this.hidePreview();
		root?.remove();
		this.root = null; this.listEl = null; this.rows.clear(); this.labels.clear(); this.openers.clear(); this.rendered = false;
		if (reason === "button" || reason === "escape" || (reason === "toggle" && hadFocus)) this.options.host.returnFocus();
		this.options.host.changed?.();
	}
	destroy(): void { this.hidePreview(); this.close("view"); this.items = []; this.folded.clear(); this.lastState = null; }

	/** The top edge of the panel: the body's (below the toolbar). */
	private place(): void {
		this.root?.setCssProps({ "--tategaki-pm-outline-top": `${this.options.body.offsetTop}px` });
	}

	/**
	 * The note or the caret changed (or the panel was just opened): the list shows the headings and the one the caret is in. The headings are read again only when the document's state is another object (a change of the
	 * text or of a fold of the note); the list's elements are made again only when the headings' levels and texts differ.
	 */
	update(): void {
		if (!this.opened || !this.root) return;
		const source = this.options.host.read();
		let structure = false, marks = false, patch = false, changed = false;
		if (!source) {
			if (this.items.length) { this.items = []; this.signature = ""; this.lastState = null; structure = true; }
		} else if (source.state !== this.lastState) {
			changed = true;
			const started = performance.now();
			const items = collectOutlineItems(source.state, this.cache);
			this.counts.scans++; this.counts.lastScanMs = performance.now() - started;
			this.lastState = source.state;
			const signature = outlineSignature(items);
			if (signature !== this.signature) {
				// (the same levels in the same order, with another text: the rows are kept and their labels written; the list's folds stay where they are)
				if (this.rendered && items.length === this.items.length && items.every((item, index) => item.level === this.items[index].level)) patch = true;
				else { this.folded = remapFolded(this.items, this.folded, items); structure = true; }
				this.signature = signature;
			}
			this.items = items;
			const markKey = items.map(item => item.folded ? "1" : "0").join("");
			if (markKey !== this.markKey) { this.markKey = markKey; marks = true; }
		}
		if (structure) this.renderList();
		else {
			if (patch) this.patchLabels();
			if (changed) this.refreshOpeners();
			if (marks) this.renderMarks();
		}
		const caret = source?.caret ?? -1;
		this.counts.activeReads++;
		const active = caret < 0 ? -1 : activeHeadingIndex(this.items, caret);
		if (structure || active !== this.activeIndex) {
			this.activeIndex = active;
			this.renderActive(true);
		}
	}

	/** The list's elements, made again: the headings the list does not fold, with a fold mark where a heading has children. */
	private renderList(): void {
		const list = this.listEl;
		if (!list) return;
		this.counts.rebuilds++; this.rendered = true;
		this.hidePreview();
		list.replaceChildren(); this.rows.clear(); this.labels.clear(); this.openers.clear();
		if (this.items.length === 0) { list.createDiv({ cls: "tategaki-pm-outline-empty", text: t("outline.empty") }); return; }
		for (const { item, index } of visibleOutlineItems(this.items, this.folded)) {
			const row = list.createDiv({ cls: "tategaki-pm-outline-row", attr: { role: "treeitem", tabindex: "-1", "data-index": String(index), "aria-level": String(item.level) } });
			row.setCssProps({ "--tategaki-pm-outline-indent": `${INDENT_BASE + Math.max(0, item.level - 1) * INDENT_STEP}px` });
			if (hasChildren(this.items, index)) {
				const open = !this.folded.has(index);
				const toggle = row.createSpan({ cls: "tategaki-pm-outline-toggle", attr: { role: "button", "aria-label": t(open ? "pm.outline.fold" : "pm.outline.unfold") } });
				setIcon(toggle, open ? "chevron-down" : "chevron-right");
				row.setAttribute("aria-expanded", String(open));
			} else row.createSpan({ cls: "tategaki-pm-outline-toggle is-empty" });
			this.labels.set(index, row.createSpan({ cls: "tategaki-pm-outline-label", text: item.text || t("outline.untitledHeading") }));
			this.rows.set(index, row);
		}
		this.refreshOpeners();
		this.renderMarks();
	}
	/**
	 * 1.5.0 A5 (D-A5-10): a balloon button on each row whose heading has text under it (the lines up to the next heading, of any level, are not all blank), and none on the others. It is read again when the note's text
	 * changes without the headings changing (a line typed under a heading gives it a button; its last line deleted takes it away).
	 */
	private refreshOpeners(): void {
		const lines = this.lastState?.lines;
		if (!lines) return;
		for (const [index, row] of this.rows) {
			const { from, to } = openingRange(this.items, index, lines.length), has = hasOpeningText(lines, from, to), current = this.openers.get(index);
			if (has && !current) {
				const opener = row.createSpan({ cls: "tategaki-pm-outline-opening", attr: { role: "button", "aria-label": t("pm.outline.opening") } });
				setIcon(opener, "message-circle-more");
				this.openers.set(index, opener);
			} else if (!has && current) {
				if (current === this.previewOwner) this.hidePreview();
				current.remove(); this.openers.delete(index);
			}
		}
	}
	/** The preview of the opening text is taken away (and a close that was waiting is cancelled). */
	private hidePreview(): void {
		this.closeDelay.cancel();
		this.preview.hide();
		this.previewOwner = null;
	}
	private openerOf(target: EventTarget | null): HTMLElement | null {
		const opener = (target as Element | null)?.closest?.<HTMLElement>(OPENER_SELECTOR) ?? null;
		return opener && this.listEl?.contains(opener) ? opener : null;
	}
	private onPointerOver(event: PointerEvent): void {
		const opener = this.openerOf(event.target);
		if (!opener) return;
		this.closeDelay.cancel();
		if (this.previewOwner === opener) return;
		const found = this.rowOf(opener), lines = this.lastState?.lines;
		if (!found || !lines) return;
		const { from, to } = openingRange(this.items, found.index, lines.length), text = openingPreviewText(lines, from, to);
		if (!text) { this.hidePreview(); return; }
		this.preview.show(opener, text);
		this.previewOwner = opener;
	}
	private onPointerOut(event: PointerEvent): void {
		const opener = this.openerOf(event.target);
		if (!opener) return;
		const to = event.relatedTarget as Node | null;
		if (to && opener.contains(to)) return;
		const win = opener.ownerDocument.defaultView;
		if (!win) { this.hidePreview(); return; }
		this.closeDelay.schedule(win, () => this.hidePreview());
	}
	/** The rows' labels written again where the heading's text is another (the rows are the same). */
	private patchLabels(): void {
		this.counts.patches++;
		for (const [index, label] of this.labels) {
			const text = this.items[index]?.text || t("outline.untitledHeading");
			if (label.textContent !== text) label.textContent = text;
		}
	}
	/** The mark of a heading the note has folded (D-A3e-6): an icon after the text; the list's own fold is not that. */
	private renderMarks(): void {
		for (const [index, row] of this.rows) {
			const folded = this.items[index]?.folded === true, mark = row.querySelector(".tategaki-pm-outline-folded-mark");
			row.classList.toggle("is-note-folded", folded);
			if (folded && !mark) {
				const el = row.createSpan({ cls: "tategaki-pm-outline-folded-mark", attr: { "aria-label": t("pm.outline.manuscriptFolded"), title: t("pm.outline.manuscriptFolded") } });
				setIcon(el, "chevrons-down-up");
				// (the balloon button stays the last in the row)
				const opener = this.openers.get(index);
				if (opener) row.insertBefore(el, opener);
			} else if (!folded && mark) mark.remove();
		}
	}
	/** The heading the caret is in is shown (the row, or the row of the folded heading that hides it), and the list is scrolled to it when it is out of view. */
	private renderActive(scroll: boolean): void {
		const visible = visibleOutlineItems(this.items, this.folded), shown = visibleActiveIndex(visible, this.activeIndex);
		let current: HTMLElement | null = null;
		for (const [index, row] of this.rows) {
			const on = index === shown;
			row.classList.toggle("is-active", on);
			if (on) { row.setAttribute("aria-current", "true"); current = row; } else row.removeAttribute("aria-current");
			row.tabIndex = on ? 0 : -1;
		}
		if (!current) for (const row of this.rows.values()) { row.tabIndex = 0; break; }
		const list = this.listEl;
		if (scroll && current && list) {
			const top = current.offsetTop, bottom = top + current.offsetHeight;
			if (top < list.scrollTop) list.scrollTop = top;
			else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
		}
	}

	private rowOf(target: EventTarget | null): { row: HTMLElement; index: number } | null {
		const row = (target as Element | null)?.closest?.<HTMLElement>(".tategaki-pm-outline-row");
		if (!row || !this.listEl?.contains(row)) return null;
		const index = Number(row.dataset.index);
		return Number.isInteger(index) && this.items[index] ? { row, index } : null;
	}
	private onListClick(event: MouseEvent): void {
		const found = this.rowOf(event.target);
		if (!found) return;
		event.preventDefault();
		// (the balloon button shows the opening of the text; it does not jump)
		if (this.openerOf(event.target)) return;
		if ((event.target as Element).closest(".tategaki-pm-outline-toggle") && hasChildren(this.items, found.index)) { this.toggleFold(found.index); return; }
		this.options.host.jump(this.items[found.index]);
	}
	/** The list folds (or opens) the children of a heading: the headings under it are not listed. The note's own folds are not changed (D-A3e-6). */
	private toggleFold(index: number): void {
		if (!hasChildren(this.items, index)) return;
		if (this.folded.has(index)) this.folded.delete(index); else this.folded.add(index);
		this.renderList();
		this.renderActive(false);
	}
	private onKeyDown(event: KeyboardEvent): void {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const found = this.rowOf(event.target);
		if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this.close("escape"); return; }
		if (!found) return;
		const visible = visibleOutlineItems(this.items, this.folded), at = visible.findIndex(entry => entry.index === found.index);
		const focusAt = (position: number): void => { const entry = visible[Math.max(0, Math.min(visible.length - 1, position))]; this.rows.get(entry.index)?.focus(); };
		switch (event.key) {
			case "ArrowDown": event.preventDefault(); focusAt(at + 1); break;
			case "ArrowUp": event.preventDefault(); focusAt(at - 1); break;
			case "Home": event.preventDefault(); focusAt(0); break;
			case "End": event.preventDefault(); focusAt(visible.length - 1); break;
			case "ArrowRight": if (hasChildren(this.items, found.index) && this.folded.has(found.index)) { event.preventDefault(); this.toggleFold(found.index); this.rows.get(found.index)?.focus(); } break;
			case "ArrowLeft": if (hasChildren(this.items, found.index) && !this.folded.has(found.index)) { event.preventDefault(); this.toggleFold(found.index); this.rows.get(found.index)?.focus(); } break;
			case "Enter": case " ": event.preventDefault(); this.options.host.jump(this.items[found.index]); break;
			default: break;
		}
	}
}
