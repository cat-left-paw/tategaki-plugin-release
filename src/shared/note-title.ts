import type { MetadataCache, TFile } from "obsidian";

/**
 * 1.5.0 A0 (D-A0-5): the title a Tategaki tab shows for a note. The frontmatter `title` if it has one, otherwise the file's name.
 * The current writing mode (`sot-wysiwyg-view.ts`) and the new writing mode (`pm-mode-view.ts`) both read it here; what the current one shows is as it was.
 * Only Obsidian's types are imported (nothing of Obsidian runs), so the tests load it as it is.
 */

/** What the tab shows when a view has no note yet (the current writing mode's own fallback). */
export const NOTE_TITLE_FALLBACK = "Tategaki";

/** `frontmatter.title` as text: a string or a number as it is written, trimmed; nothing, or only white space, is no title (null). */
export function frontmatterTitleText(raw: unknown): string | null {
	if (raw === null || raw === undefined) return null;
	const text = String(raw).trim();
	return text.length > 0 ? text : null;
}

/** The title in the note's frontmatter (the metadata cache's), or null. A view that has no note, or a vault with no cache, has none. */
export function getFrontmatterTitle(metadataCache: Pick<MetadataCache, "getFileCache"> | null | undefined, file: TFile | null): string | null {
	if (!file || !metadataCache) return null;
	return frontmatterTitleText(metadataCache.getFileCache(file)?.frontmatter?.title);
}

/** The tab's title: the frontmatter title, else the file's name, else `fallback`. */
export function getNoteDisplayTitle(metadataCache: Pick<MetadataCache, "getFileCache"> | null | undefined, file: TFile | null, fallback: string = NOTE_TITLE_FALLBACK): string {
	return getFrontmatterTitle(metadataCache, file) ?? file?.basename ?? fallback;
}
