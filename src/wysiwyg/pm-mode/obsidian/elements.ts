import { windowDomHelpers } from "../../../shared/dom-helpers";

/**
 * 1.6.0 S3 (D-S3-2): the element factory the pure layer is given (`pm/elements.ts`, `PmModeDisplayEnv.createElement`): Obsidian's `createEl` on the window of `owner`, which makes the
 * element in `owner`'s document without a parent, as the DOM's own `createElement` does.
 */
export function createPmElement<K extends keyof HTMLElementTagNameMap>(owner: Node, tag: K): HTMLElementTagNameMap[K];
export function createPmElement(owner: Node, tag: string): HTMLElement;
export function createPmElement(owner: Node, tag: string): HTMLElement {
	return windowDomHelpers(owner).createEl(tag);
}
