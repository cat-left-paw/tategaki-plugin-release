import type { App, EventRef, TFile, WorkspaceLeaf } from "obsidian";

/**
 * 1.5.0 A0 (D-A0-6): the new writing mode's tab shows the note's title (the frontmatter `title`, else the file's name: `shared/note-title.ts`, as the current writing mode's tab does),
 * so the tab's header is made again when the title can have changed: the frontmatter of the note changed (the metadata cache's `changed`), or the note was renamed (the vault's `rename`;
 * Obsidian changes the same `TFile`). Nothing else changes it. The view's note is the one it was opened for and does not change (a view for another note is a new view, and Obsidian reads
 * `getDisplayText()` for it as it opens), so the open is not an event here. The header is made again only when the title is another text than the one it shows.
 *
 * Obsidian's `leaf.updateHeader()` writes the title into the tab header's text element, where the view's own badge sits (`pm-workspace.ts`): `afterUpdate` puts the badge back (it does nothing
 * for a badge that is still there).
 */
export interface PmModeTabTitleHost {
	readonly app: App;
	readonly leaf: WorkspaceLeaf;
	readonly containerEl: HTMLElement;
	/** The note the view is for (Obsidian changes this `TFile` itself when the note is renamed). */
	readonly currentFile: TFile | null;
	getDisplayText(): string;
	registerEvent(ref: EventRef): void;
}

export interface PmModeTabTitle {
	/** The title the header was last made with (or the one the view opened with). */
	shown(): string;
	/** Make the header again if the title is another text than the one shown (or always: `force`). */
	refresh(force?: boolean): void;
}

export function createPmModeTabTitle(host: PmModeTabTitleHost, afterUpdate?: () => void): PmModeTabTitle {
	let shown = host.getDisplayText();
	const refresh = (force = false): void => {
		const title = host.getDisplayText();
		if (!force && title === shown) return;
		shown = title;
		// (an Obsidian leaf has `updateHeader`; it is not in the public typings, as the current writing mode's tab says too)
		const leaf = host.leaf as WorkspaceLeaf & { updateHeader?: () => void };
		if (typeof leaf.updateHeader === "function") leaf.updateHeader();
		// The view's own header shows the same title (the current writing mode writes it there as well).
		const headerTitle = host.containerEl.querySelector<HTMLElement>(".view-header-title");
		if (headerTitle && headerTitle.textContent !== title) headerTitle.textContent = title;
		afterUpdate?.();
	};
	const { metadataCache, vault } = host.app;
	if (metadataCache) host.registerEvent(metadataCache.on("changed", file => { if (file === host.currentFile) refresh(); }));
	if (vault) host.registerEvent(vault.on("rename", () => refresh()));
	return { shown: () => shown, refresh };
}
