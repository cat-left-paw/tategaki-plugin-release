// Reference: V's `showCollapsePreviewTooltip` and `hideCollapsePreviewTooltip`, src/wysiwyg/sot-wysiwyg-view.ts (V:676-712). The two pure functions that say where the tooltip goes and how it is placed
// (src/wysiwyg/sot/sot-collapse-preview-tooltip.ts) are V's own, imported; the class `tategaki-collapse-preview-tooltip` and its CSS (styles.css) are V's.
// Local changes (A1e, E1): the position is written with Obsidian's `setCssStyles` (the 1.3.4 rule: no direct style write). Only one preview can be on show, and `hide(element)` takes away
// only the one that belongs to `element` (an icon that is taken away must not remove the preview of the icon the pointer has gone to).
import type { PmModeCollapsePreview } from "../pm/view";
import { computeCollapsePreviewTooltipPosition, resolveCollapsePreviewTooltipHost } from "./collapse-preview-tooltip";
import { windowDomHelpers } from "../../../shared/dom-helpers";

/** The class of the tooltip (V's). */
export const COLLAPSE_PREVIEW_CLASS = "tategaki-collapse-preview-tooltip";

export function createCollapsePreview(): PmModeCollapsePreview & { readonly shown: HTMLElement | null } {
	let tooltip: HTMLElement | null = null, owner: HTMLElement | null = null;
	const remove = (): void => { tooltip?.remove(); tooltip = null; owner = null; };
	return {
		get shown() { return tooltip; },
		show(element, text) {
			remove();
			// The tooltip belongs to the document of the icon (a popout window has its own).
			const host = resolveCollapsePreviewTooltipHost(element);
			const next = windowDomHelpers(host.doc).createDiv();
			next.className = COLLAPSE_PREVIEW_CLASS;
			next.textContent = text;
			host.containerEl.appendChild(next);
			tooltip = next; owner = element;
			const { left, top } = computeCollapsePreviewTooltipPosition({
				targetRect: element.getBoundingClientRect(), tooltipRect: next.getBoundingClientRect(),
				viewportWidth: host.viewportWidth, viewportHeight: host.viewportHeight,
			});
			next.setCssStyles({ left: `${left}px`, top: `${top}px` });
		},
		hide(element) {
			if (element && element !== owner) return;
			remove();
		},
	};
}
