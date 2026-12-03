/**
 * 1.5.0 A1a (D-A1-6): hiding the toolbar automatically. The controller of the writing mode's toolbar: it is given the element that holds the toolbar and the body
 * (`frame`), the toolbar's element, and the body's element, and, while the setting is on:
 *   - the toolbar is hidden when the person starts to type in the body (a character, Enter, Backspace, Delete, a composition, a text input) or presses a pointer in it;
 *   - it is shown again when the pointer moves over the strip at the top edge of the frame (the hot zone), or when the focus comes into the toolbar (Tab);
 *   - it keeps its place (1.5.0 A1h, D-A1h-1: A1a laid it over the body, which moved the body up by the toolbar's height): hidden is how it looks only (opacity and no pointer), so the body does not move when it
 *     hides or shows, and does not move with the setting on or off (the rules are in `styles.css`: the frame's class, the toolbar's class, the hot zone); the short fade is cut by `prefers-reduced-motion`.
 * 1.5.0 A5 (D-A5-6): the hot zone is the toolbar's own place (its top and its height, measured and handed over as two CSS variables; the toolbar can wrap to two rows or be kept on one), not a thin strip at the frame's
 * edge: a hidden toolbar is 40px or more tall, and the pointer brought to where it was did not show it. It covers only the toolbar's place (the room stays when hidden, A1h), never the body.
 * While the setting is off nothing is added to the elements (no class, no hot zone): the toolbar is as it was. Classes only: no style is written from here.
 */

import { windowDomHelpers } from "../../shared/dom-helpers";
export interface ToolbarAutoHideTargets {
	/** The element that holds the toolbar and the body (the hot zone is laid over its top edge while the setting is on). */
	frame: HTMLElement;
	toolbar: HTMLElement;
	/** What typing and pressing hide the toolbar for: the display and the input in it. */
	body: HTMLElement;
}

export const AUTO_HIDE_FRAME_CLASS = "is-toolbar-auto-hide";
export const AUTO_HIDE_TOOLBAR_CLASS = "tategaki-auto-hide-toolbar";
export const AUTO_HIDE_HIDDEN_CLASS = "is-toolbar-hidden";
export const AUTO_HIDE_HOT_ZONE_CLASS = "tategaki-toolbar-hot-zone";
export const AUTO_HIDE_HOT_ZONE_ARMED_CLASS = "is-armed";

/** A key that starts text: a character (not with Ctrl or Cmd), Enter, Backspace, Delete, or the IME's key. Arrow keys, Tab, Escape, the modifiers and the function keys do not. */
export function isTextStartingKey(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "isComposing">): boolean {
	if (event.isComposing || event.key === "Process") return true;
	if (event.ctrlKey || event.metaKey) return false;
	return event.key.length === 1 || event.key === "Enter" || event.key === "Backspace" || event.key === "Delete";
}

export class ToolbarAutoHide {
	private enabled = false;
	private hidden = false;
	private hotZone: HTMLElement | null = null;
	private disposers: (() => void)[] = [];

	constructor(private readonly targets: ToolbarAutoHideTargets) {}

	isEnabled(): boolean { return this.enabled; }
	isHidden(): boolean { return this.enabled && this.hidden; }

	/** The setting changed (or the view was made): on starts listening (and hides the toolbar's look when typing), off puts everything back. A repeated call with the same value does nothing. */
	setEnabled(enabled: boolean): void {
		if (enabled === this.enabled) return;
		this.enabled = enabled;
		if (enabled) this.attach(); else this.detach();
	}

	show(): void { if (this.enabled) this.setHidden(false); }
	hide(): void { if (this.enabled) this.setHidden(true); }
	destroy(): void { this.setEnabled(false); }

	private attach(): void {
		const { frame, toolbar, body } = this.targets;
		const doc = frame.ownerDocument;
		frame.classList.add(AUTO_HIDE_FRAME_CLASS);
		toolbar.classList.add(AUTO_HIDE_TOOLBAR_CLASS);
		const hotZone = windowDomHelpers(doc).createDiv();
		hotZone.className = AUTO_HIDE_HOT_ZONE_CLASS;
		frame.appendChild(hotZone);
		this.hotZone = hotZone;
		// D-A5-6: the zone is where the toolbar is (measured again when the toolbar's size changes: a second row, the window's width)
		const measure = (): void => this.placeHotZone();
		const win = doc.defaultView;
		if (win && typeof win.ResizeObserver === "function") {
			const observer = new win.ResizeObserver(measure);
			observer.observe(toolbar);
			this.disposers.push(() => observer.disconnect());
		}
		measure();
		const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handler: (event: HTMLElementEventMap[K]) => void, capture = false): void => {
			target.addEventListener(type, handler, capture);
			this.disposers.push(() => target.removeEventListener(type, handler, capture));
		};
		// Starting to type, or pressing the pointer in the body: hidden. (Capture: the display may stop the event itself.)
		listen(body, "keydown", event => { if (isTextStartingKey(event)) this.hide(); }, true);
		listen(body, "beforeinput", event => { if (/^(insert|delete)/.test(event.inputType)) this.hide(); }, true);
		listen(body, "compositionstart", () => this.hide(), true);
		listen(body, "pointerdown", () => this.hide(), true);
		// The pointer over the strip at the top edge, or the focus coming into the toolbar (Tab): shown.
		// (D-A5-6: a pointer that rests where the toolbar was does not bring it back at once: the browser sends a move with no movement when the zone starts to take the pointer, and that is not a move; the next small move shows it)
		const moved = (event: PointerEvent): boolean => event.movementX !== 0 || event.movementY !== 0;
		listen(hotZone, "pointerenter", event => { if (moved(event)) this.show(); });
		listen(hotZone, "pointermove", event => { if (moved(event)) this.show(); });
		listen(toolbar, "focusin", () => this.show());
		this.setHidden(false);
	}

	private detach(): void {
		const { frame, toolbar } = this.targets;
		for (const dispose of this.disposers.splice(0)) dispose();
		this.hotZone?.remove();
		this.hotZone = null;
		this.hidden = false;
		toolbar.classList.remove(AUTO_HIDE_TOOLBAR_CLASS, AUTO_HIDE_HIDDEN_CLASS);
		frame.classList.remove(AUTO_HIDE_FRAME_CLASS);
	}

	/** D-A5-6: the hot zone's top and height are the toolbar's (as variables on the zone; the rule in styles.css has 8px and 0 for where nothing was measured). */
	private placeHotZone(): void {
		const { toolbar } = this.targets;
		const height = toolbar.offsetHeight;
		if (!this.hotZone || !(height > 0)) return;
		this.hotZone.setCssProps({ "--tategaki-hot-zone-top": `${toolbar.offsetTop}px`, "--tategaki-hot-zone-height": `${height}px` });
	}

	private setHidden(hidden: boolean): void {
		this.hidden = hidden;
		this.targets.toolbar.classList.toggle(AUTO_HIDE_HIDDEN_CLASS, hidden);
		// The strip takes the pointer only while the toolbar is hidden (it would take the clicks on the top of the body otherwise)
		this.hotZone?.classList.toggle(AUTO_HIDE_HOT_ZONE_ARMED_CLASS, hidden);
	}
}
