/**
 * 1.5.0 A5 (D-A5-7): keeping the toolbar on one row (the setting "Keep the toolbar on one row", off by default). The toolbar wraps to two rows or more where the width is not enough; with the setting on it stays on one row and the
 * buttons that do not fit are reached by scrolling it sideways (a thin scrollbar under it, only while it overflows; a vertical wheel over it scrolls it sideways, only while it overflows). For both writing modes' toolbars (the same component).
 * While the setting is off nothing is added to the elements. A class on the frame and a wheel listener: no style is written from here (the rules are in `styles.css`). The body's top moves with the toolbar's height as it does when
 * the toolbar wraps (the frame is a column; nothing is measured here).
 */
export interface ToolbarSingleRowTargets {
	/** The element that holds the toolbar and the body (the class is put on it). */
	frame: HTMLElement;
	/** The element that holds the toolbar's rows (the wheel is listened to here; the element that scrolls is found from the target of the event). */
	toolbar: HTMLElement;
}

export const SINGLE_ROW_FRAME_CLASS = "is-toolbar-single-row";
/** The element of the toolbar that scrolls sideways (the shared toolbar's desktop row). */
export const TOOLBAR_ROW_SELECTOR = ".tategaki-toolbar-desktop";

/** The sideways scroll that a wheel turn makes over a toolbar that overflows: the vertical turn (when it is the larger) moves the toolbar sideways. null: leave the wheel alone (nothing overflows, or the turn is sideways already). */
export function wheelToScrollLeft(row: Pick<HTMLElement, "scrollWidth" | "clientWidth" | "scrollLeft">, event: Pick<WheelEvent, "deltaX" | "deltaY">): number | null {
	if (row.scrollWidth <= row.clientWidth) return null;
	if (event.deltaY === 0 || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return null;
	return row.scrollLeft + event.deltaY;
}

export class ToolbarSingleRow {
	private enabled = false;
	private dispose: (() => void) | null = null;

	constructor(private readonly targets: ToolbarSingleRowTargets) {}

	isEnabled(): boolean { return this.enabled; }

	/** The setting changed (or the view was made). A repeated call with the same value does nothing. */
	setEnabled(enabled: boolean): void {
		if (enabled === this.enabled) return;
		this.enabled = enabled;
		const { frame, toolbar } = this.targets;
		if (!enabled) {
			this.dispose?.(); this.dispose = null;
			frame.classList.remove(SINGLE_ROW_FRAME_CLASS);
			return;
		}
		frame.classList.add(SINGLE_ROW_FRAME_CLASS);
		const onWheel = (event: WheelEvent): void => {
			const target = event.target;
			// (1.6.0 Y1, D-Y-1: a popout window is another realm, where `instanceof Element` is false, so look at nodeType, as pm-mode's asElement does; written here, shared/ imports nothing from pm-mode/)
			const row = target && (target as Node).nodeType === 1 ? (target as Element).closest<HTMLElement>(TOOLBAR_ROW_SELECTOR) : null;
			if (!row) return;
			const next = wheelToScrollLeft(row, event);
			if (next === null) return;
			event.preventDefault();
			row.scrollLeft = next;
		};
		// (not passive: the vertical wheel's default, scrolling the page, is cancelled only while the toolbar overflows)
		toolbar.addEventListener("wheel", onWheel, { passive: false });
		this.dispose = () => toolbar.removeEventListener("wheel", onWheel);
	}

	destroy(): void { this.setEnabled(false); }
}
