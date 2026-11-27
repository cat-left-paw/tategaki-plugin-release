import type { Scope } from "obsidian";

export function isToolbarDisplayActivation(event: KeyboardEvent, bar: HTMLElement | null): boolean {
	if (!bar || (event.key !== "Enter" && event.key !== " ")) return false;
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return false;
	const focus = bar.ownerDocument.activeElement;
	return Boolean(focus && bar.contains(focus) && focus.matches('button[data-command="toolbarDisplay"]'));
}

/** Let a focused button handle Enter and Space natively before Obsidian checks its application shortcuts. */
export function bindToolbarDisplayKeys(scope: Scope, bar: HTMLElement): () => void {
	const record = scope.register(null, null, event => isToolbarDisplayActivation(event, bar) ? true : undefined);
	return () => scope.unregister(record);
}
