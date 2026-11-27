import { DEFAULT_V2_SETTINGS } from "../types/settings";

/**
 * B3 round 3 (R8): the display setting "Show page frame" (`common.pageScale`) in the page viewer. Pure (nothing of Obsidian runs), so the tests load it as it is.
 *
 * The same threshold as the writing modes' (`sot-wysiwyg-view.ts` `applyPageLayout`, the new writing mode's `computePmModeStyle`): a `pageScale` of 1 or less is a page with its frame (the settings panel's "on"
 * sets 1.0), more than 1 is the whole view (its "off" sets 1.05). The writing modes also scale the framed page by 0.7 to 1; the page viewer does not (it would break the measure of its pages): it has two
 * looks, framed and whole. A `pageScale` that is not there reads as the default (1.05 since 1.5.0: the whole view).
 */
export function hasPageFrame(pageScale: unknown): boolean {
	return !(Number(pageScale ?? DEFAULT_V2_SETTINGS.common.pageScale) > 1);
}

/** The class the view's root has while the page has its frame (its rules are in styles.css). */
export const PAGE_FRAME_CLASS = "tategaki-reading-framed";
