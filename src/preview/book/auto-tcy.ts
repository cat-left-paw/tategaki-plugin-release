/**
 * Auto tate-chu-yoko for the text of the book (vertical writing only).
 *
 * The rule (which runs of digits and letters, how many, `!!` `!?` `??`) is the shared `collectAutoTcyRanges`, with the settings the writing modes read
 * (`wysiwyg.enableAutoTcy`, `autoTcyMinDigits`, `autoTcyMaxDigits`, `autoTcyDigitsOnly`): one switch makes the writing and the reading look the same.
 * It is applied to the DOM the book is built from (`FlowBuilder`), per text node (a run is never joined across nodes). `book-markdown.ts` is not touched.
 *
 * A run is wrapped in `<span class="tategaki-md-tcy" data-tategaki-tcy="1">`, the same element an explicit `｟12｠` becomes. The wrap only splits a text
 * node: the text, and so every character offset of the flow, stays the same.
 *
 * What the new writing mode leaves out is left out here: code, inline and block math, ruby, a link and its text (a URL), an image, an explicit
 * tate-chu-yoko (and anything already inside one). Its other limits are the rule's own.
 */

import { collectAutoTcyRanges } from "../../shared/aozora-tcy";
import { windowDomHelpers } from "../../shared/dom-helpers";

export interface BookAutoTcyOptions {
	enabled: boolean;
	minDigits: number;
	maxDigits: number;
	digitsOnly: boolean;
}

export const AUTO_TCY_CLASS = "tategaki-md-tcy";
export const AUTO_TCY_AUTO_ATTR = "data-tategaki-auto-tcy";

/**
 * Where a text node is not touched: code, math (Obsidian's `.math`, MathJax and KaTeX), ruby with its reading, links, scripts and styles, and a run that is
 * already tate-chu-yoko (explicit, or made here).
 */
export const AUTO_TCY_SKIP_SELECTOR = [
	"code",
	"pre",
	"kbd",
	"samp",
	"a",
	"ruby",
	"rt",
	"rp",
	"math",
	".math",
	"mjx-container",
	".katex",
	"script",
	"style",
	"svg",
	"textarea",
	"input",
	`.${AUTO_TCY_CLASS}`,
	"[data-tategaki-tcy]",
].join(",");

const CANDIDATE = /[A-Za-z0-9!?]/;

/** Wrap the auto tate-chu-yoko runs in the text nodes under `nodes` (elements; a top-level text node is left alone). Returns the number of runs wrapped. */
export function applyAutoTcy(doc: Document, nodes: readonly Node[], options: BookAutoTcyOptions): number {
	if (!options.enabled) return 0;
	const detection = { minDigits: options.minDigits, maxDigits: options.maxDigits, autoTcyDigitsOnly: options.digitsOnly };
	let wrapped = 0;
	for (const node of nodes) {
		if (node.nodeType !== 1) continue;
		const root = node as Element;
		// the nodes are collected first: replacing a text node while the walker stands on it would end the walk
		const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */);
		const texts: Text[] = [];
		let current: Node | null;
		while ((current = walker.nextNode())) {
			const text = current as Text;
			const value = text.nodeValue ?? "";
			if (!CANDIDATE.test(value)) continue;
			const parent = text.parentElement;
			if (!parent || parent.closest(AUTO_TCY_SKIP_SELECTOR)) continue;
			texts.push(text);
		}
		for (const text of texts) {
			const value = text.nodeValue ?? "";
			const ranges = collectAutoTcyRanges(value, detection);
			if (ranges.length === 0) continue;
			const fragment = windowDomHelpers(doc).createFragment();
			let cursor = 0;
			for (const range of ranges) {
				if (range.from > cursor) fragment.appendChild(doc.createTextNode(value.slice(cursor, range.from)));
				const span = windowDomHelpers(doc).createSpan();
				span.className = AUTO_TCY_CLASS;
				span.setAttribute("data-tategaki-tcy", "1");
				span.setAttribute(AUTO_TCY_AUTO_ATTR, "1");
				span.textContent = value.slice(range.from, range.to);
				fragment.appendChild(span);
				wrapped += 1;
				cursor = range.to;
			}
			if (cursor < value.length) fragment.appendChild(doc.createTextNode(value.slice(cursor)));
			text.replaceWith(fragment);
		}
	}
	return wrapped;
}
