import { parseHtmlToInertContainer, setSanitizedHtml } from "../../shared/html-fragment";
import { hasVisibleText } from "../../wysiwyg/reading-mode/visible-content";
import { applyAutoTcy, type BookAutoTcyOptions } from "./auto-tcy";
import { applyImageWidths } from "./image-width";
import { windowDomHelpers } from "../../shared/dom-helpers";

/**
 * Builds one flow's DOM in chunks (B1a spike, layout (iv)): the body HTML is parsed once into an inert tree, then its top-level blocks are
 * appended to the live flow a chunk of text at a time (each chunk goes through the sanitizer). The flow only grows at its end, so the pages
 * that exist never change. The headings and the text length of every block are known from the parse, so the outline and any jump target can
 * be resolved before the DOM exists.
 */

/**
 * Characters of text appended per background step. What a step costs the browser is more than its own blocks: the flow built so far is walked again
 * before every paint (PrePaint), so many small steps cost more than a few large ones. 1.5.0 appended 200 nodes a step (blank text between the paragraphs
 * counted): a long novel of short paragraphs took over a hundred steps (1.5.1).
 */
export const CHUNK_TEXT = 30000;
/** What an element block weighs when it has less text than this (a blank line, a rule, an image): a step does not take thousands of them. */
export const CHUNK_MIN_BLOCK_TEXT = 40;
/**
 * Blocks (top-level nodes, blank text between paragraphs included) appended per step while the first flow grows to a few pages. A paragraph of a
 * novel is a page or two, so a few nodes are enough; 20 made the first page wait for 14 pages (B1b bench).
 */
export const GROW_STEP_BLOCKS = 4;

export const BLANK_LINE_CLASS = "tategaki-book-blank";
const WORD_JOINER = "⁠";
const NON_TEXT_CONTENT = "img, hr, iframe, video, audio, canvas, svg, embed, object";

export interface FlowBuilderOptions {
	/** Auto tate-chu-yoko for the text of the flow (vertical writing only; null / undefined: none). */
	autoTcy?: BookAutoTcyOptions | null;
}

export interface FlowHeading {
	level: number;
	text: string;
	/** char offset of the heading's first text from the start of the flow's text (the flow's text = lead nodes, then the blocks) */
	offset: number;
}

function escapeText(text: string): string {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function serializeNode(node: Node): string {
	if (node.nodeType === 1) return (node as Element).outerHTML;
	if (node.nodeType === 3) return escapeText(node.nodeValue ?? "");
	return "";
}

function hasVisibleBlock(node: Node): boolean {
	if (node.nodeType === 3) return hasVisibleText(node.nodeValue);
	if (node.nodeType !== 1) return false;
	const el = node as Element;
	if (el.matches(NON_TEXT_CONTENT) || el.querySelector(NON_TEXT_CONTENT)) return true;
	return hasVisibleText(el.textContent);
}

/** What a block adds to a background step: its text, at least the floor for an element; the blank text between blocks adds nothing. */
function blockWeight(node: Node, text: string): number {
	if (node.nodeType === 3) return hasVisibleText(text) ? text.length : 0;
	return node.nodeType === 1 ? Math.max(text.length, CHUNK_MIN_BLOCK_TEXT) : 0;
}

export class FlowBuilder {
	/** the live flow (the multicol container) */
	readonly flow: HTMLElement;
	/** where blocks are appended */
	private target: HTMLElement;
	private readonly doc: Document;
	private readonly queue: Node[] = [];
	/** stands in for a block that has been appended (so that its inert node can be freed) */
	private readonly consumed: Node;
	private next = 0;
	/** cumulative text length at the start of each queued block */
	private readonly starts: number[] = [];
	/** true for a queued block that is not appended (see the constructor) */
	private readonly skipped: boolean[] = [];
	/** what each queued block adds to a background step (see `appendByText`): nothing for the blank text between blocks, nor for a block that is not appended */
	private readonly weights: number[] = [];
	private totalText = 0;
	/** the text of the flow: what its text nodes will hold (the lead nodes, then the blocks that are appended), in order */
	private text = "";
	private readonly autoTcy: BookAutoTcyOptions | null;
	/** how many invisible blocks were left out (for tests) */
	droppedBlocks = 0;
	readonly headings: FlowHeading[] = [];

	constructor(flow: HTMLElement, html: string, options: FlowBuilderOptions = {}) {
		this.flow = flow;
		this.autoTcy = options.autoTcy && options.autoTcy.enabled ? options.autoTcy : null;
		this.doc = flow.ownerDocument;
		this.consumed = this.doc.createTextNode("");
		this.target = flow;
		const holder = parseHtmlToInertContainer(html, this.doc);
		const pm = holder.querySelector<HTMLElement>(".ProseMirror");
		const parent = pm?.parentElement ?? null;
		let leadLength = 0;
		const leadParts: string[] = [];
		let blocks: Node[];
		if (pm && parent) {
			// [wrapper > ] lead nodes (the inline frontmatter) + the ProseMirror root > blocks
			const wrapper = parent !== holder ? (parent.cloneNode(false) as HTMLElement) : null;
			const into: HTMLElement = wrapper ?? flow;
			const leadNodes: Node[] = [];
			for (const sibling of Array.from(parent.childNodes)) {
				if (sibling === pm) break;
				leadNodes.push(sibling);
			}
			this.appendSanitized(into, leadNodes);
			for (const lead of leadNodes) {
				const leadText = lead.textContent ?? "";
				leadLength += leadText.length;
				leadParts.push(leadText);
			}
			const shell = pm.cloneNode(false) as HTMLElement;
			into.appendChild(shell);
			if (wrapper) flow.appendChild(wrapper);
			this.target = shell;
			blocks = Array.from(pm.childNodes);
			this.collectHeadings(leadNodes, 0);
		} else {
			blocks = Array.from(holder.childNodes);
		}
		// a page-break heading after only invisible blocks (blank lines) would make an empty first page: it breaks nothing. (The very first block is
		// left as it is: the stylesheet does not break before a first child.)
		let seenVisible = leadLength > 0 && this.leadHasVisible(flow);
		let elementIndex = 0;
		for (const node of blocks) {
			if (!seenVisible) {
				if (node.nodeType === 1 && elementIndex > 0) {
					const el = node as Element;
					if (el.hasAttribute("data-tategaki-page-break-before")) el.removeAttribute("data-tategaki-page-break-before");
				}
				if (hasVisibleBlock(node)) seenVisible = true;
			}
			if (node.nodeType === 1) elementIndex += 1;
		}
		// Blocks with nothing to see (blank lines, the whitespace between blocks) that end a page-break section, or the whole flow, would leave a
		// last page with nothing on it (the old pager dropped pages with no visible content). They are not appended: a blank line before a forced
		// break, or at the very end, is invisible wherever it falls. The text offsets below do not count them, so they match the live DOM.
		const dropped = new Set<number>();
		let invisibleRun: number[] = [];
		for (let i = 0; i < blocks.length; i++) {
			const node = blocks[i];
			if (!hasVisibleBlock(node)) {
				invisibleRun.push(i);
				continue;
			}
			if (node.nodeType === 1 && (node as Element).hasAttribute("data-tategaki-page-break-before")) {
				for (const index of invisibleRun) dropped.add(index);
			}
			invisibleRun = [];
		}
		for (const index of invisibleRun) dropped.add(index);
		this.droppedBlocks = dropped.size;
		let cursor = leadLength;
		const textParts = leadParts;
		for (let i = 0; i < blocks.length; i++) {
			const node = blocks[i];
			this.starts.push(cursor);
			this.skipped.push(dropped.has(i));
			if (dropped.has(i)) {
				this.weights.push(0);
				continue;
			}
			const blockText = node.textContent ?? "";
			this.weights.push(blockWeight(node, blockText));
			if (node.nodeType === 1) this.collectHeadings([node], cursor);
			cursor += blockText.length;
			textParts.push(blockText);
		}
		this.queue.push(...blocks);
		this.totalText = cursor;
		this.text = textParts.join("");
	}

	private leadHasVisible(flow: HTMLElement): boolean {
		return hasVisibleText(flow.textContent) || Boolean(flow.querySelector(NON_TEXT_CONTENT));
	}

	/** Headings inside `nodes`, with their text offsets. `base` is the offset of the first node. */
	private collectHeadings(nodes: Node[], base: number): void {
		let cursor = base;
		for (const node of nodes) {
			if (node.nodeType === 1) {
				const el = node as Element;
				const candidates: Element[] = el.matches("h1, h2, h3, h4, h5, h6") ? [el] : Array.from(el.querySelectorAll("h1, h2, h3, h4, h5, h6"));
				for (const heading of candidates) {
					const text = (heading.textContent ?? "").trim();
					if (!text) continue;
					const level = Number(heading.tagName.slice(1)) || 1;
					const inside = heading === el ? 0 : this.textBefore(el, heading);
					this.headings.push({ level, text, offset: cursor + inside });
				}
			}
			cursor += (node.textContent ?? "").length;
		}
	}

	/** Text length inside `root` before `target` (document order). */
	private textBefore(root: Element, target: Element): number {
		let count = 0;
		const walker = this.doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
		let node: Node | null;
		while ((node = walker.nextNode())) {
			if (target.contains(node) || (target.compareDocumentPosition(node) & 4) !== 0) break;
			count += (node.nodeValue ?? "").length;
		}
		return count;
	}

	/** Sanitize `nodes` (the sanitizer wants a string) and append the result to `into`. */
	private appendSanitized(into: HTMLElement, nodes: Node[]): void {
		if (nodes.length === 0) return;
		// wrapped in a div: the sanitizer reads a string like a document, so a chunk that starts with whitespace, a comment or a <style> would lose it
		const scratch = windowDomHelpers(this.doc).createDiv();
		setSanitizedHtml(scratch, `<div>${nodes.map(serializeNode).join("")}</div>`);
		const wrapper = scratch.firstElementChild;
		const appended: Node[] = Array.from((wrapper ?? scratch).childNodes);
		if (this.autoTcy) applyAutoTcy(this.doc, appended, this.autoTcy);
		applyImageWidths(appended);
		for (const child of appended) into.appendChild(child);
		for (const child of appended) {
			if (child.nodeType === 1 && (child as Element).tagName === "P" && child.textContent === WORD_JOINER) {
				(child as Element).classList.add(BLANK_LINE_CLASS);
			}
		}
	}

	/** Blocks not appended yet. */
	get remaining(): number {
		return this.queue.length - this.next;
	}

	get done(): boolean {
		return this.next >= this.queue.length;
	}

	get textLength(): number {
		return this.totalText;
	}

	/** The text of the whole flow (what the live text nodes will hold once everything is appended): for finding an anchor's place again in an edited note. */
	get fullText(): string {
		return this.text;
	}

	/** Part of the flow's text, by offset (the offsets the anchors use). */
	textSlice(from: number, to: number): string {
		return this.text.slice(Math.max(0, from), Math.max(0, to));
	}

	/** The text offset up to which blocks are in the live flow (the whole text once everything is appended). */
	get builtTextLength(): number {
		if (this.done) return this.totalText;
		return this.starts[this.next] ?? this.totalText;
	}

	/** Append up to `count` blocks. Returns how many were appended. */
	appendChunk(count: number): number {
		const end = Math.min(this.queue.length, this.next + Math.max(1, count));
		const slice = this.queue.slice(this.next, end).filter((_, i) => !this.skipped[this.next + i]);
		this.appendSanitized(this.target, slice);
		const appended = end - this.next;
		// the inert copy of what is now in the live flow is not needed any more: let go of it (the parsed tree is as big as the live one)
		for (let i = this.next; i < end; i++) this.queue[i] = this.consumed;
		this.next = end;
		if (this.next >= this.queue.length) {
			this.queue.length = 0;
			this.next = 0;
		}
		return appended;
	}

	/** Append blocks until they weigh `budget` characters of text (at least one block). Returns how many blocks were appended. */
	appendByText(budget: number): number {
		let end = this.next;
		let sum = 0;
		while (end < this.queue.length && (end === this.next || sum < budget)) {
			sum += this.weights[end];
			end += 1;
		}
		return end > this.next ? this.appendChunk(end - this.next) : 0;
	}

	/** Append every block up to and including the one that holds `offset` (the block's end if beyond). Returns how many blocks were appended. */
	appendThroughOffset(offset: number): number {
		let index = this.queue.length - 1;
		if (Number.isFinite(offset) && offset < this.totalText) {
			let low = 0;
			let high = this.queue.length - 1;
			index = 0;
			while (low <= high) {
				const mid = (low + high) >> 1;
				if (this.starts[mid] <= offset) {
					index = mid;
					low = mid + 1;
				} else {
					high = mid - 1;
				}
			}
		}
		return index + 1 > this.next ? this.appendChunk(index + 1 - this.next) : 0;
	}
}
