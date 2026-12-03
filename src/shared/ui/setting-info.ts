import { setIcon } from "obsidian";

/**
 * 1.6.0 S1 round 1 (D-S1R-3): a setting's description behind a small info icon right after its name (the settings tab and the display settings), in place of a line of text under every row.
 *
 * - The icon is a `button` (`type="button"`, Lucide's `info`) whose `aria-label` is the description: Obsidian shows an element's `aria-label` as a tooltip when the pointer rests on it (`setTooltip` and
 *   `displayTooltip` are not used: they are newer than the plugin's `minAppVersion`).
 * - A press (a click, Enter or Space: a button's own keys) opens the description under the name, or closes it again (`aria-expanded`, `aria-controls`): for the keyboard, and for one who wants to read it at
 *   leisure. It is closed at first. The press does nothing else: the row's control (a toggle, a select) is not reached.
 * - `descEl` is the element the description is shown in when it is opened (Obsidian's `Setting.descEl`, or the display settings' own); it is given the text here.
 */
export interface SettingInfo {
	readonly button: HTMLButtonElement;
	readonly descEl: HTMLElement;
}

let nextId = 0;

export function attachSettingInfo(nameEl: HTMLElement, descEl: HTMLElement, text: string): SettingInfo {
	descEl.textContent = text;
	descEl.addClass("tategaki-setting-info-desc");
	if (!descEl.id) descEl.id = `tategaki-setting-info-${++nextId}`;
	const button = nameEl.createEl("button", {
		cls: "tategaki-setting-info",
		attr: { type: "button", "aria-label": text, "aria-expanded": "false", "aria-controls": descEl.id },
	});
	setIcon(button, "info");
	button.addEventListener("click", event => {
		event.preventDefault();
		event.stopPropagation();
		const open = !descEl.classList.contains("is-open");
		descEl.toggleClass("is-open", open);
		button.setAttr("aria-expanded", open ? "true" : "false");
	});
	return { button, descEl };
}
