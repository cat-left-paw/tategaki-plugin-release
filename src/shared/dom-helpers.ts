/**
 * 1.6.0 S3 (D-S3-2): Obsidian's DOM helpers on the window a node belongs to (the main window or a popout).
 *
 * Obsidian defines `createEl`, `createDiv`, `createSpan`, `createSvg` and `createFragment` on every window it opens. Each makes a node in that window's document, without a
 * parent, as `document.createElement(tag)` (`createElementNS` with the SVG namespace, `createDocumentFragment()`) does; given no options, it does nothing else. The typings the
 * plugin builds with (`obsidian` "latest", 1.8.7 in the lock) declare them as globals only, newer ones on `Window` too: the window's are typed here, so that this compiles with both.
 *
 * `node.win` is Obsidian's: the window of the node's document, or the main window when the document has none. So the node has to belong to a window's document: a node of an
 * inert document (a DOMParser's) would get its elements made in the main window's document instead (`html-fragment.ts` and `aozora-ruby.ts` keep `createElement` there).
 */
export interface WindowDomHelpers {
	createEl<K extends keyof HTMLElementTagNameMap>(tag: K, o?: DomElementInfo | string, callback?: (el: HTMLElementTagNameMap[K]) => void): HTMLElementTagNameMap[K];
	/** A tag of no known element (the writing mode's own: `tategaki-pm-host`, `tg-chunk`, ...), or one known only when the code runs: an `HTMLElement`, as `createElement(tag)` gives. */
	createEl(tag: string, o?: DomElementInfo | string, callback?: (el: HTMLElement) => void): HTMLElement;
	createDiv(o?: DomElementInfo | string, callback?: (el: HTMLDivElement) => void): HTMLDivElement;
	createSpan(o?: DomElementInfo | string, callback?: (el: HTMLSpanElement) => void): HTMLSpanElement;
	createSvg<K extends keyof SVGElementTagNameMap>(tag: K, o?: SvgElementInfo | string, callback?: (el: SVGElementTagNameMap[K]) => void): SVGElementTagNameMap[K];
	createFragment(callback?: (el: DocumentFragment) => void): DocumentFragment;
}

/** The DOM helpers of `node`'s window (`node.win`): what they make belongs to `node`'s document. */
export function windowDomHelpers(node: Node): WindowDomHelpers {
	// (`Window` without the helpers in the typings the plugin builds with, with them in newer ones: read as unknown, so that the one assertion is needed with both)
	const win: unknown = node.win;
	return win as WindowDomHelpers;
}
