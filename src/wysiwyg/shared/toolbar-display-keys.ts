export function isToolbarDisplayActivation(event: KeyboardEvent, bar: HTMLElement | null): boolean {
	if (!bar || (event.key !== "Enter" && event.key !== " ")) return false;
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return false;
	const focus = bar.ownerDocument.activeElement;
	return Boolean(focus && bar.contains(focus) && focus.matches('button[data-command="toolbarDisplay"]'));
}
