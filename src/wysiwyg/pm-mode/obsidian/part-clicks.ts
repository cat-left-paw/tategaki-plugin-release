// New for 1.5.0 A3d (D-A3d-1 to D-A3d-5). The clicks of the display that are not a caret's: a Mod+click on a link opens it. (A click on the title of a collapsible callout is Obsidian's: its renderer folds and unfolds it, and
// switches what the fold shows; the first version of this file folded it itself, with a class only, which Obsidian's own handler then did not follow: A3d round 2, D-A3d-42.)
// Not in the legacy writing mode's way (it listens in its own pointer handler: `sot-pointer.ts`); here one listener of the view's element, in the capture phase. Nothing here selects or writes:
// the pointer lending does not lend a press with Mod (`lendsPointer`), so the selection is where CodeMirror has it.
import { Keymap, Notice, type App } from "obsidian";
import { t } from "../../../shared/i18n";
import { openExternalUrl } from "../../../shared/open-external-url";
import { resolveLinkTarget } from "../input/link-target";
import { asElement, containsComposed, eventOrigin } from "./composed-tree";
import type { SurfaceRecord } from "./input-surface";

/** A link of the display's text (a `link` mark of the model: a wikilink, a Markdown link, an autolink, a reference link, the text of an image or an embed that is a line's). */
const TEXT_LINK = ".tategaki-md-link[data-href]";
/** An `a` that Obsidian drew inside a part (an embed, a callout, a table, a definition list): its own markup. */
const PART_LINK = ".tategaki-md-embed-widget-content a, .tategaki-md-callout-widget-content a, .tategaki-md-table-widget-content a, .tategaki-md-deflist-widget-content a";
export interface PartClicksOptions {
	/** The view's element: the clicks are those that begin inside it. */
	container: HTMLElement;
	app: App;
	/** The path of the note the display shows (what a link text is looked up from). */
	sourcePath(): string;
	/** Why a link cannot be opened now (the surface composes or holds text), in words for a notice; null when it can. The reading view is not a reason: opening writes nothing. */
	blockedReason(): string | null;
	/** An event of the paragraph plain editing's field (a textarea: it has no link, nothing to fold). */
	ignore?(event: Event): boolean;
	/** A callout was folded or unfolded (by Obsidian's own handler: its class, or what its content shows, changed): its size changed with no change of the note, so where the caret, the range and the field are is read again. */
	layoutChanged(): void;
	record?: SurfaceRecord;
}

/** The link an element is part of: its `data-href` (or an `a`'s `href`), or null. */
export function linkHrefAt(origin: Element): string | null {
	const text = origin.closest(TEXT_LINK);
	if (text) return text.getAttribute("data-href");
	const anchor = origin.closest(PART_LINK);
	return anchor ? anchor.getAttribute("data-href") || anchor.getAttribute("href") : null;
}

export function createPartClicks(options: PartClicksOptions) {
	const { container, app } = options;
	const record: SurfaceRecord = options.record ?? (() => {});
	const originOf = (event: Event): Element | null => {
		const origin = asElement(eventOrigin(event));
		return origin && containsComposed(container, origin) ? origin : null;
	};
	/** An address outside Obsidian goes to the system (the app's own `openExternal`, else Electron's `shell`); where it cannot, a notice says so. */
	const openOutside = async (url: string): Promise<void> => {
		if (!(await openExternalUrl(app, url))) new Notice(t("settings.notice.linkOpenFailed"), 2500);
	};
	const openLink = (event: MouseEvent, origin: Element): boolean => {
		const where = Keymap.isModEvent(event);
		if (!where) return false;
		const href = linkHrefAt(origin);
		if (href === null) return false;
		// the click is the link's: the browser's own handling of an `a` in a part (and Obsidian's) must not open it a second time
		event.preventDefault(); event.stopPropagation();
		const blocked = options.blockedReason();
		if (blocked) { record("link-open", { opened: false, blocked: true }); new Notice(blocked, 2500); return true; }
		const target = resolveLinkTarget(href);
		if (!target) { record("link-open", { opened: false, empty: true }); return true; }
		if (target.kind === "external") {
			record("link-open", { opened: true, external: true });
			void openOutside(target.url);
		} else {
			// Obsidian's own rule for where it opens (Mod: a new tab; Mod+Alt: a split; Mod+Alt+Shift: a window): the answer of `Keymap.isModEvent` is the `newLeaf` it takes
			record("link-open", { opened: true, external: false, where: where === true ? "tab" : where });
			void app.workspace.openLinkText(target.linktext, options.sourcePath(), where);
		}
		return true;
	};
	const onClick = (event: MouseEvent): void => {
		if (options.ignore?.(event)) return;
		const origin = originOf(event);
		if (!origin) return;
		// (a click that is not a link's is left alone: a callout's title and arrow are Obsidian's; it folds only a click that was not default-prevented, so a link's click, which is, does not fold)
		openLink(event, origin);
	};
	container.addEventListener("click", onClick, true);
	// D-A3d-42: the fold is Obsidian's; this view is told by what it changes (the callout's class, the style of its content or arrow). No timer: the observer's callback is the one place the layout is read again from, once for a batch.
	const isFold = (record: MutationRecord): boolean => {
		const target = asElement(record.target);
		return !!target && !!target.closest(".tategaki-md-callout-widget-content") && (target.classList.contains("callout") || target.classList.contains("callout-content") || target.classList.contains("callout-fold"));
	};
	const foldWatch = new MutationObserver(records => { if (records.some(isFold)) options.layoutChanged(); });
	foldWatch.observe(container, { subtree: true, attributes: true, attributeFilter: ["class", "style"] });
	return {
		destroy(): void {
			container.removeEventListener("click", onClick, true);
			foldWatch.disconnect();
		},
	};
}
export type PartClicks = ReturnType<typeof createPartClicks>;
