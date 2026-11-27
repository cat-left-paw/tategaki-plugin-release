// New for 1.5.0 A1b (J1). Not in Nyoze. The file switcher's "create a new note" for the new writing mode: the same rules as the current writing mode's (`sot-workspace-controller.ts` `createNewNote`): the name is trimmed, a leading
// slash or `./` is dropped, `.md` is added, the note goes in the folder of the note that is open; a note that is already there is opened instead (a notice says so); the folders on the way are made. It only makes the file
// (nothing is written in it): the caller opens it in this leaf's new writing mode (`PmModeView.switchToFile`, the stoppable entry).
import { Notice, normalizePath, TFile, TFolder, type App } from "obsidian";
import { t } from "../../../shared/i18n";
import { debugError } from "../../../shared/logger";

/** The vault path of a new note named `name` in `baseFolder`, or null when there is no name. */
export function newNotePath(name: string, baseFolder: string): string | null {
	const trimmed = name.trim();
	if (!trimmed) return null;
	const cleaned = trimmed.replace(/^[\\/]+/, "").replace(/^\.\//, "");
	// (`.MD` is made `.md`: the new writing mode writes a note whose path ends in `.md`, `isPmModeWritablePath`)
	const fileName = /\.md$/i.test(cleaned) ? `${cleaned.slice(0, -3)}.md` : `${cleaned}.md`;
	return normalizePath(baseFolder ? `${baseFolder}/${fileName}` : fileName);
}

/** The note to open: the one that is already at the path, or the empty one made there; null when nothing could be made (a notice says why). */
export async function ensureNewNote(app: App, name: string, baseFolder: string): Promise<TFile | null> {
	const path = newNotePath(name, baseFolder);
	if (path === null) { new Notice(t("notice.fileNameRequired"), 2000); return null; }
	// A path that goes up out of the folder (`../x`) is not a note of the folder: nothing is made (the note would be outside what the new writing mode writes).
	if (path.split("/").includes("..")) { new Notice(t("notice.invalidFolderName"), 2500); return null; }
	const existing = app.vault.getAbstractFileByPath(path);
	if (existing instanceof TFile) { new Notice(t("notice.openExistingNote"), 2000); return existing; }
	const folderPath = path.split("/").slice(0, -1).join("/");
	if (folderPath) {
		const folder = app.vault.getAbstractFileByPath(folderPath);
		if (!folder) {
			try { await app.vault.createFolder(folderPath); } catch (error) { debugError("[Tategaki PM] Failed to create folder", error); new Notice(t("notice.createFolderFailed"), 2500); return null; }
		} else if (!(folder instanceof TFolder)) { new Notice(t("notice.invalidFolderName"), 2500); return null; }
	}
	try { return await app.vault.create(path, ""); } catch (error) { debugError("[Tategaki PM] Failed to create note", error); new Notice(t("notice.createNoteFailed"), 2500); return null; }
}
