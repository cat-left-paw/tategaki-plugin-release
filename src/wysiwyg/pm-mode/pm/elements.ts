/**
 * 1.6.0 S3 (D-S3-2): how this layer makes an element. It does not use Obsidian's DOM helpers (the pure layers are what Nyoze takes over, as with the element style helpers in M3c round 2, R2-6): `obsidian/`
 * gives the way (`PmModeDisplayEnv.createElement`: Obsidian's `createEl` on the window of `owner`, `src/shared/dom-helpers.ts`). Without one (the pure tests, Nyoze) it is the DOM's own, here
 * and nowhere else in this layer. `owner` is a node of the document the element is for (the view's root, a nodeView's frame, or the document itself): the element is made in that document,
 * without a parent, and nothing else is done to it.
 */
export interface PmModeElementFactory {
	<K extends keyof HTMLElementTagNameMap>(owner: Node, tag: K): HTMLElementTagNameMap[K];
	(owner: Node, tag: string): HTMLElement;
}
export function domElementFactory<K extends keyof HTMLElementTagNameMap>(owner: Node, tag: K): HTMLElementTagNameMap[K];
export function domElementFactory(owner: Node, tag: string): HTMLElement;
export function domElementFactory(owner: Node, tag: string): HTMLElement {
	return (owner.ownerDocument ?? (owner as Document)).createElement(tag);
}
