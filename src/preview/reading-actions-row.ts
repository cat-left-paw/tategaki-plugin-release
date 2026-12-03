import { Platform, setIcon } from "obsidian";
import type { ViewHeaderActionDefinition } from "../wysiwyg/shared/view-header-actions";
import { windowDomHelpers } from "../shared/dom-helpers";

/**
 * B3 (D-B3-2): the page viewer's five operations in one row above the book. They are in Obsidian's view header (`createViewHeaderActions`); this row is for the time the header is not shown
 * (Obsidian's "Show tab title bar" is off, or a theme hides the header), as the new writing mode puts them back into its toolbar then. It is made from the same definitions as the header's buttons
 * (the ids, icons, labels, what a press does, when a button is on), so the two cannot differ. Nothing of the old toolbar is left: no separators, no badge.
 */
export interface ReadingActionRow {
	/** The row's element (the first child of the view's container). */
	readonly element: HTMLElement;
	/** Read every definition again (icon, label, on or off). */
	refresh(): void;
	/** The buttons, from the left to the right. */
	buttons(): HTMLButtonElement[];
	destroy(): void;
}

export const READING_ACTION_ROW_CLASS = "tategaki-reading-toolbar-row";

export function createReadingActionRow(container: HTMLElement, definitions: readonly ViewHeaderActionDefinition[]): ReadingActionRow {
	const doc = container.ownerDocument;
	const row = windowDomHelpers(doc).createDiv();
	row.className = READING_ACTION_ROW_CLASS;
	const left = windowDomHelpers(doc).createDiv();
	left.className = "tategaki-reading-toolbar-left contenteditable-toolbar";
	// a phone's row scrolls sideways instead of wrapping
	left.classList.add(Platform.isMobile || Platform.isMobileApp ? "tategaki-reading-toolbar-left-mobile" : "tategaki-reading-toolbar-left-desktop");
	if (Platform.isMobile || Platform.isMobileApp) left.classList.add("tiptap-toolbar-mobile");
	row.appendChild(left);
	container.insertBefore(row, container.firstChild);

	interface Entry { readonly def: ViewHeaderActionDefinition; readonly el: HTMLButtonElement; icon: string; label: string; active: boolean }
	const entries: Entry[] = definitions.map(def => {
		const el = windowDomHelpers(doc).createEl("button");
		el.className = "clickable-icon contenteditable-toolbar-button";
		el.setAttribute("data-command", def.id);
		const entry: Entry = { def, el, icon: "", label: "", active: false };
		el.addEventListener("click", event => {
			event.preventDefault();
			event.stopPropagation();
			def.onClick();
			write(entry);
		});
		// a press does not take the focus from the book (its page keys go on working)
		el.addEventListener("mousedown", event => { event.preventDefault(); });
		left.appendChild(el);
		return entry;
	});
	function write(entry: Entry): void {
		const icon = entry.def.icon(), label = entry.def.title(), active = entry.def.active?.() ?? false;
		if (icon !== entry.icon) { entry.el.replaceChildren(); setIcon(entry.el, icon); entry.icon = icon; }
		if (label !== entry.label) { entry.el.setAttribute("aria-label", label); entry.label = label; }
		if (active !== entry.active) { entry.el.classList.toggle("is-active", active); entry.active = active; }
	}
	for (const entry of entries) write(entry);

	return {
		element: row,
		refresh: () => { for (const entry of entries) write(entry); },
		buttons: () => entries.map(entry => entry.el),
		destroy: () => { row.remove(); },
	};
}
