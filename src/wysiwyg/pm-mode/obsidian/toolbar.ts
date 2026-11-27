// 1.5.0 A1a (D-A1-1). The new writing mode's toolbar is the shared `CommandToolbar` (`src/wysiwyg/shared/command-toolbar.ts`, the current writing mode's: the same buttons, icons, labels, order and separators) made with the new
// mode's adapter (`command-adapter.ts`), which has only the commands the new mode has: the shared toolbar makes a button only for those. Before A1a (the clipboard stage's C-d, D-T-1 to D-T-4) this file made three buttons of
// its own. What stays of that: the look is the same classes (`contenteditable-toolbar`: `styles.css`; the frame is `tategaki-pm-frame` / `tategaki-pm-toolbar` / `tategaki-pm-body`), nothing is written as a style, and a press does not take
// the focus from the input surface (`mousedown` is cancelled), so a composition goes on under the button and the caret stays; the button's action runs on `click`.
import { CommandToolbar } from "../../shared/command-toolbar";
import type { CommandUiAdapter } from "../../shared/command-adapter";
import type { WritingMode } from "../../../types/settings";

export interface PmModeToolbar {
	/** The state of the buttons (the writing direction, can-undo, the reasons) may have changed: read it again. */
	update(): void;
	destroy(): void;
}

/**
 * `container` is an element the view made for the toolbar, outside the display's shadow root and above the display.
 * A1e (E2): `writingMode` is the direction the note is shown in now. The toolbar takes the rule button's icon (`separator-vertical` for vertical writing) from the adapter's `getWritingMode`, but makes the
 * writing direction button of its own where there is one, so an adapter without the button (the header has it, `createPmModeCommandAdapter`'s `viewActions: false`) must not have it while the toolbar is made.
 * It is given after, to the adapter this toolbar owns: it is read at each `update`, as the old writing mode's adapter is.
 */
export function createPmModeToolbar(container: HTMLElement, adapter: CommandUiAdapter, writingMode?: () => WritingMode): PmModeToolbar {
	container.classList.add("tategaki-pm-toolbar");
	const toolbar = new CommandToolbar(container, adapter);
	if (writingMode && !adapter.getWritingMode) { adapter.getWritingMode = writingMode; toolbar.update(); }
	const onMouseDown = (event: MouseEvent): void => { event.preventDefault(); };
	// A press on a DISABLED button sends no `mousedown` (Chromium sends `pointerdown` and the `mouseover`s only), and its default moves the focus off the input surface, which ends a composition.
	// Cancelling the `pointerdown` keeps the focus where it is for such a press too (checked in Chromium 147); the label of the disabled button (the reason) still shows on hover.
	const onPointerDown = (event: PointerEvent): void => { event.preventDefault(); };
	container.addEventListener("mousedown", onMouseDown);
	container.addEventListener("pointerdown", onPointerDown);
	return {
		update: () => toolbar.update(),
		destroy(): void {
			container.removeEventListener("mousedown", onMouseDown);
			container.removeEventListener("pointerdown", onPointerDown);
			toolbar.destroy();
			container.classList.remove("tategaki-pm-toolbar");
		},
	};
}
