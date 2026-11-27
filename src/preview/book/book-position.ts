import type { WritingMode } from "../../types/settings";
import { computeHeadingJumpLocalPageIndex } from "./heading-jump";

/**
 * Where the reader is, in a form that survives a re-layout: the char offset (in the flow's text) of the first character on the page, not a
 * page number. A resize, a new font size, a writing-mode toggle or an edited file lays the text out again; the anchor is found again in the
 * new layout and its page is shown. All of this is rect arithmetic (no scroll coordinate, no scrollIntoView).
 */

export type BookAnchor =
	| { kind: "fixed"; itemIndex: number }
	/**
	 * `ratio` (the local page / the flow's pages) is the fallback when the page has no text to hold on to. `before` / `after` are the characters around the
	 * place (anchor-relocate.ts): when the text has changed, the place is found again by them.
	 */
	| { kind: "text"; flowOrdinal: number; offset: number; ratio: number; before?: string; after?: string };

/** Char offset of (node, offset) from the start of `root`'s text (all text nodes, in order). */
export function textOffsetAt(root: HTMLElement, node: Node, offset: number): number {
	const doc = root.ownerDocument;
	const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */);
	let count = 0;
	let current: Node | null;
	while ((current = walker.nextNode())) {
		if (current === node) return count + Math.min(offset, (current.nodeValue ?? "").length);
		count += (current.nodeValue ?? "").length;
	}
	return count;
}

/** The text node and the offset inside it for a char offset from the start of `root`. Past the end = the end of the last text node. */
export function locateTextOffset(root: HTMLElement, offset: number): { node: Text; offset: number } | null {
	const doc = root.ownerDocument;
	const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */);
	let count = 0;
	let last: Text | null = null;
	let current: Node | null;
	while ((current = walker.nextNode())) {
		const text = current as Text;
		const length = (text.nodeValue ?? "").length;
		if (offset < count + length) return { node: text, offset: Math.max(0, offset - count) };
		count += length;
		last = text;
	}
	return last ? { node: last, offset: (last.nodeValue ?? "").length } : null;
}

interface CaretDocument {
	caretRangeFromPoint?(x: number, y: number): Range | null;
	caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null;
}

function caretRangeAt(doc: Document, x: number, y: number): Range | null {
	const d = doc as unknown as CaretDocument;
	if (typeof d.caretRangeFromPoint === "function") return d.caretRangeFromPoint(x, y);
	if (typeof d.caretPositionFromPoint === "function") {
		const pos = d.caretPositionFromPoint(x, y);
		if (!pos) return null;
		const range = doc.createRange();
		range.setStart(pos.offsetNode, pos.offset);
		range.collapse(true);
		return range;
	}
	return null;
}

/** Does this text node own any box in the layout? Collapsed whitespace between blocks (the "\n" between two paragraphs) has none. */
function hasLayoutBox(node: Text): boolean {
	const range = node.ownerDocument.createRange();
	range.selectNodeContents(node);
	const rects = range.getClientRects();
	let found = false;
	for (let i = 0; i < rects.length; i++) {
		if (rects[i].width > 0.01 || rects[i].height > 0.01) {
			found = true;
			break;
		}
	}
	range.detach();
	return found;
}

/**
 * A caret can sit at the end of a text node, or in a node that has no box (the whitespace between blocks). Such a position names no character on the page:
 * move on to the first text node, from here on, that has a box, and put the position at its start.
 */
function settleOnVisibleText(flow: HTMLElement, node: Text, offset: number): { node: Text; offset: number } | null {
	const walker = flow.ownerDocument.createTreeWalker(flow, 4 /* SHOW_TEXT */);
	walker.currentNode = node;
	let current: Text | null = node;
	let at = offset;
	while (current) {
		if (at < (current.nodeValue ?? "").length && hasLayoutBox(current)) return { node: current, offset: at };
		current = walker.nextNode() as Text | null;
		at = 0;
	}
	return null;
}

/** The rect of the char at (node, offset): the first rect with a size, else the first rect. Null when the node owns no box. */
function charRect(node: Text, offset: number): DOMRect | null {
	const doc = node.ownerDocument;
	const length = (node.nodeValue ?? "").length;
	const range = doc.createRange();
	range.setStart(node, Math.min(offset, Math.max(0, length - 1)));
	range.setEnd(node, Math.min(length, Math.max(1, offset + 1)));
	const rects = Array.from(range.getClientRects());
	range.detach();
	return rects.find((r) => r.width > 0.01 && r.height > 0.01) ?? rects[0] ?? null;
}

/** Lines (from the start of the page) probed for the first character. */
const PROBE_LINES = 6;

/**
 * The char offset of the first character at the start of the page the frame shows (the top right corner of a vertical page, the top left of
 * a horizontal one). Null when that point is not over text that is on the page (an image, an empty frame): the caller keeps a ratio instead.
 */
export function readFirstVisibleOffset(input: {
	frame: HTMLElement;
	flow: HTMLElement;
	writingMode: WritingMode;
	/** the flow's inline padding (G / 2) */
	inlinePadding: number;
	fontSize: number;
	lineBox: number;
}): number | null {
	const { frame, flow, writingMode, inlinePadding, fontSize, lineBox } = input;
	const doc = frame.ownerDocument;
	const rect = frame.getBoundingClientRect();
	if (!(rect.width > 0 && rect.height > 0)) return null;
	// the start of the first few lines (a page may begin with an image or a blank line: the first text on the page is as good an anchor)
	const probes: Array<[number, number]> = [];
	for (let line = 0; line < PROBE_LINES; line++) {
		probes.push(
			writingMode === "vertical-rl"
				? [rect.right - lineBox * (line + 0.5), rect.top + inlinePadding + fontSize / 2]
				: [rect.left + inlinePadding + fontSize / 2, rect.top + lineBox * (line + 0.5)],
		);
	}
	for (const [x, y] of probes) {
		const hit = doc.elementFromPoint(x, y);
		if (hit && hit.closest("img, svg, video, canvas, iframe")) continue;
		const range = caretRangeAt(doc, x, y);
		if (!range) continue;
		let node: Node = range.startContainer;
		let offset = range.startOffset;
		if (node.nodeType !== 3) {
			// an element position: the first text at or after it inside the flow
			const start: Node = node.childNodes[offset] ?? node;
			const walker = doc.createTreeWalker(flow, 4);
			walker.currentNode = start;
			const text = start.nodeType === 3 ? start : walker.nextNode();
			if (!text) continue;
			node = text;
			offset = 0;
		}
		if (!flow.contains(node)) continue;
		const settled = settleOnVisibleText(flow, node as Text, offset);
		if (!settled) continue;
		// the character must really be on the page (a caret in padding can name text that is somewhere else)
		const chRect = charRect(settled.node, settled.offset);
		if (!chRect) continue;
		const onPage =
			Math.min(chRect.right, rect.right) - Math.max(chRect.left, rect.left) > 0.5 &&
			Math.min(chRect.bottom, rect.bottom) - Math.max(chRect.top, rect.top) > 0.5;
		if (!onPage) continue;
		return textOffsetAt(flow, settled.node, settled.offset);
	}
	return null;
}

/**
 * The local page (in the flow's current layout) that holds the char at `offset`. Needs the flow's blocks through that offset to be built.
 * An offset that lands on a node without a box (whitespace between blocks) is read at the next text that has one, else the previous one.
 * Returns null when the flow has no text with a box (the caller falls back to a ratio).
 */
export function pageOfTextOffset(input: {
	flow: HTMLElement;
	offset: number;
	pitch: number;
	pageCount: number;
	writingMode: WritingMode;
}): number | null {
	const { flow, offset, pitch, pageCount, writingMode } = input;
	const located = locateTextOffset(flow, offset);
	if (!located) return null;
	let target: { node: Text; offset: number } | null = null;
	if (hasLayoutBox(located.node) && located.offset < (located.node.nodeValue ?? "").length) {
		target = located;
	} else {
		target = settleOnVisibleText(flow, located.node, located.offset);
		if (!target) {
			// nothing after it: the last text before it that has a box
			const walker = flow.ownerDocument.createTreeWalker(flow, 4);
			walker.currentNode = located.node;
			let previous = walker.previousNode() as Text | null;
			if (hasLayoutBox(located.node)) previous = located.node;
			while (previous && !hasLayoutBox(previous)) previous = walker.previousNode() as Text | null;
			if (previous) target = { node: previous, offset: Math.max(0, (previous.nodeValue ?? "").length - 1) };
		}
	}
	if (!target) return null;
	const rect = charRect(target.node, target.offset);
	if (!rect) return null;
	const flowRect = flow.getBoundingClientRect();
	return computeHeadingJumpLocalPageIndex({ targetRect: rect, flowRect, pagePitch: pitch, writingMode, pageCount });
}
