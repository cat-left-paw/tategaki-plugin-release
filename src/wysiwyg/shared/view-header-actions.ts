import { setIcon, type EventRef } from "obsidian";

/**
 * 1.5.0 A1h (D-A1h-3 to D-A1h-6). New. The buttons of a view's own operations (writing direction, file switch, page viewer, display settings, outline) in Obsidian's view header (the row with the back and forward
 * buttons, the title and the "…" at its right end), through Obsidian's public `ItemView.addAction(icon, title, callback)`: nothing is put into the header's DOM by hand (themes and Obsidian's updates change it).
 * One component for every Tategaki view that has such buttons (the new writing mode now, the page viewer later: B3), so it knows nothing of either: it is given the definitions (id, icon, title, press, why not,
 * on or off) in the order they are to be seen, from the left to the right.
 *
 *   - `addAction` puts a button at the LEFT of the ones there (the first one added is at the right end, next to "…"), so the definitions are added from the last to the first: the order in the header is the order given.
 *   - State is shown through the element `addAction` returned: its icon (`setIcon`), its label (`aria-label`: the reason is in it), its classes (`is-active`, `is-disabled`) and `aria-disabled`. `refresh()` reads each
 *     definition again and writes only what differs. A button that cannot be used now does nothing when it is pressed (the press asks the definition again: a button is not left enabled until the next `refresh()`).
 *   - A header that is not shown (Obsidian's "Show tab title bar" is off, or a theme hides the header) takes the buttons with it. The component says so (`isVisible()`, `onVisibilityChange`), so that the view can show
 *     them in its own toolbar instead (D-A1h-6). The header is looked at when the component is made, at `css-change` and `layout-change`, and when the size of the view, of the header or of its buttons' row changes.
 *     "Not shown" is: no header element, the header or the first button having no box (`display: none`, a size of 0) or `visibility: hidden`. A view that is not displayed itself (a tab behind another, a collapsed
 *     sidebar: its container has no box) says nothing: the last answer stays (the header is not hidden by that).
 */
export interface ViewHeaderActionDefinition {
	/** The command's id (written as the button's `data-command`; the same id as the toolbar's button of the command). */
	readonly id: string;
	/** The icon's name now (a toggle's icon can change with its state). */
	icon(): string;
	/** The label now, without the reason. */
	title(): string;
	/** The press. It is not called for a button that cannot be used now. */
	onClick(): void;
	/** Why the button cannot be used now, in words for a label (null: it can). Read at each `refresh()` and at each press. */
	disabledReason?(): string | null;
	/** The button is on (a toggle's look: `is-active`). */
	active?(): boolean;
}

/** What the component asks of the view (an `ItemView`). */
export interface ViewHeaderHost {
	readonly containerEl: HTMLElement;
	readonly app: { readonly workspace: { on(name: "css-change" | "layout-change", callback: () => unknown): EventRef } };
	addAction(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement;
	registerEvent(ref: EventRef): void;
}

export interface ViewHeaderActionsOptions {
	/** A press on a button does not take the focus from where it is (the writing surface keeps it, so a composition goes on under the button): `mousedown` and `pointerdown` are cancelled. Off by default. */
	readonly keepFocus?: boolean;
	/** The label of a button that cannot be used: the title and the reason in one text. */
	readonly formatDisabledTitle?: (title: string, reason: string) => string;
	/** The header was shown or hidden (not called for the state the component found when it was made: `isVisible()` has it). */
	readonly onVisibilityChange?: (visible: boolean) => void;
}

export interface ViewHeaderActions {
	/** Read every definition again (state, icon, label). */
	refresh(): void;
	/** Whether the header shows the buttons now (true while it is not known: a view that is not displayed). */
	isVisible(): boolean;
	/** Look at the header now (the component does at its own times). */
	checkVisibility(): void;
	/** The buttons' elements, from the left to the right as they are in the header. */
	elements(): HTMLElement[];
	/** Take the buttons and the watchers away. */
	destroy(): void;
}

export const VIEW_ACTION_CLASS = "tategaki-view-action";

/** Whether the header shows `action`: true, false, or null when the view is not displayed (not known). */
export function detectViewHeaderVisible(containerEl: HTMLElement, action: HTMLElement | undefined): boolean | null {
	const win = containerEl.ownerDocument.defaultView;
	if (!win) return null;
	const box = (el: Element): boolean => { const rect = el.getBoundingClientRect(); return rect.width > 0 && rect.height > 0; };
	if (!box(containerEl)) return null;
	const header = containerEl.querySelector<HTMLElement>(".view-header");
	if (!header || !header.isConnected) return false;
	const hidden = (el: Element): boolean => { const style = win.getComputedStyle(el); return style.display === "none" || style.visibility === "hidden"; };
	if (hidden(header) || !box(header)) return false;
	if (action && (hidden(action) || !box(action))) return false;
	return true;
}

export function createViewHeaderActions(host: ViewHeaderHost, definitions: readonly ViewHeaderActionDefinition[], options: ViewHeaderActionsOptions = {}): ViewHeaderActions {
	const format = options.formatDisabledTitle ?? ((title: string, reason: string) => `${title} (${reason})`);
	interface Entry { readonly def: ViewHeaderActionDefinition; el: HTMLElement | null; icon: string; label: string; disabled: boolean; active: boolean }
	const entries: Entry[] = definitions.map(def => ({ def, el: null, icon: "", label: "", disabled: false, active: false }));
	let destroyed = false, visible = true, observer: ResizeObserver | null = null;

	const read = (entry: Entry): { icon: string; label: string; disabled: boolean; active: boolean } => {
		const reason = entry.def.disabledReason?.() ?? null;
		const title = entry.def.title();
		return { icon: entry.def.icon(), label: reason !== null ? format(title, reason) : title, disabled: reason !== null, active: entry.def.active?.() ?? false };
	};
	const write = (entry: Entry): void => {
		const el = entry.el;
		if (!el) return;
		const next = read(entry);
		if (next.icon !== entry.icon) { setIcon(el, next.icon); entry.icon = next.icon; }
		if (next.label !== entry.label) { el.setAttribute("aria-label", next.label); entry.label = next.label; }
		if (next.disabled !== entry.disabled) {
			el.classList.toggle("is-disabled", next.disabled);
			if (next.disabled) el.setAttribute("aria-disabled", "true"); else el.removeAttribute("aria-disabled");
			entry.disabled = next.disabled;
		}
		if (next.active !== entry.active) { el.classList.toggle("is-active", next.active); entry.active = next.active; }
	};

	// `addAction` puts the new button at the left of the ones there: the last definition goes in first.
	for (let i = entries.length - 1; i >= 0; i--) {
		const entry = entries[i];
		const press = (): unknown => {
			if (destroyed) return;
			// A button that cannot be used now does nothing (what the label says is the reason).
			if ((entry.def.disabledReason?.() ?? null) !== null) return;
			entry.def.onClick();
			if (!destroyed) write(entry);
		};
		const el = host.addAction(entry.def.icon(), entry.def.title(), press);
		entry.el = el;
		el.classList.add(VIEW_ACTION_CLASS);
		el.setAttribute("data-command", entry.def.id);
		entry.icon = entry.def.icon();
		entry.label = entry.def.title();
		if (options.keepFocus) {
			el.addEventListener("mousedown", event => { event.preventDefault(); });
			el.addEventListener("pointerdown", event => { event.preventDefault(); });
		}
		write(entry);
	}

	const first = (): HTMLElement | undefined => entries[0]?.el ?? undefined;
	const check = (): void => {
		if (destroyed) return;
		const now = detectViewHeaderVisible(host.containerEl, first());
		if (now === null || now === visible) return;
		visible = now;
		options.onVisibilityChange?.(visible);
	};
	// The state when the component is made (no call to `onVisibilityChange` for it)
	const initial = detectViewHeaderVisible(host.containerEl, first());
	if (initial !== null) visible = initial;

	host.registerEvent(host.app.workspace.on("css-change", check));
	host.registerEvent(host.app.workspace.on("layout-change", check));
	const win = host.containerEl.ownerDocument.defaultView;
	const header = host.containerEl.querySelector<HTMLElement>(".view-header");
	if (win && typeof win.ResizeObserver === "function" && header) {
		observer = new win.ResizeObserver(check);
		// (the view's own container too: a view that was not displayed (a tab behind another one) gets a box when its tab is shown, which is the time to look at a header that has had none all along)
		observer.observe(host.containerEl);
		observer.observe(header);
		const row = first()?.parentElement;
		if (row && row !== header) observer.observe(row);
	}

	return {
		refresh(): void { if (!destroyed) for (const entry of entries) write(entry); },
		isVisible: () => visible,
		checkVisibility: check,
		elements: () => entries.map(entry => entry.el).filter((el): el is HTMLElement => el !== null),
		destroy(): void {
			if (destroyed) return;
			destroyed = true;
			observer?.disconnect();
			observer = null;
			for (const entry of entries) { entry.el?.remove(); entry.el = null; }
		},
	};
}
