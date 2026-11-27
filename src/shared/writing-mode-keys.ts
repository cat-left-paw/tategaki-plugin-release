/**
 * 1.5.0 A5 (D-A5-13): the keys that are built into the writing mode (`src/wysiwyg/pm-mode/obsidian/`), for the read-only list in the settings tab. They do not appear in Obsidian's hotkey settings, so the list says them.
 * Each row is a key or a gesture the writing mode itself handles, in the spelling of the operating system the settings are open in (Cmd and Option on a Mac, Ctrl and Alt elsewhere). Where each comes from:
 *   listMove       `listMoveKey` of `key-router.ts` (Cmd on a Mac, Ctrl elsewhere, no Shift or Alt; vertical writing: right is before and left is after, horizontal: up and down)
 *   listIndent     the Tab handling of `createKeyRouter` (a Tab without Ctrl, Cmd or Alt is the list's indent, Shift+Tab its outdent, where there is an item)
 *   linkOpen       `openLink` of `part-clicks.ts` (Obsidian's `Keymap.isModEvent`: Mod is a new tab, Mod+Alt a split, Mod+Alt+Shift a new window)
 *   plainEditClose `handleEscape` of `plain-edit.ts` (Escape without Shift closes the paragraph plain editing's field, writing what it holds)
 *   rangeClose     the `escape` of the navigation port (`closeRange`, M3a R2-10: Escape closes a range to its head caret)
 */
import { t } from "./i18n";

export interface WritingModeKeyRow {
	readonly id: WritingModeKeyId;
	readonly name: string;
	readonly keys: string;
}

const ROWS = ["listMove", "listIndent", "linkOpen", "plainEditClose", "rangeClose"] as const;
export type WritingModeKeyId = typeof ROWS[number];

/** The rows of the list, with the keys spelled for a Mac (`mac`) or for Windows and Linux. */
export function writingModeKeyRows(mac: boolean): WritingModeKeyRow[] {
	const params = { mod: mac ? "Cmd" : "Ctrl", alt: mac ? "Option" : "Alt" };
	return ROWS.map(id => ({ id, name: t(`settings.writingModeKeys.${id}.name`), keys: t(`settings.writingModeKeys.${id}.keys`, params) }));
}
