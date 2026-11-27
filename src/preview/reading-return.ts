/**
 * B3 (D-B3-1): where the page viewer's "back" goes. Pure (nothing of Obsidian runs), so the tests load it as it is.
 *
 * The mode the viewer was opened from is kept in the view's state as `returnViewMode`:
 *   - "pm": the new writing mode opened it
 *   - "sot": the current (old) writing mode opened it. Every state saved before B3 has "sot" (and the retired "edit" and "preview" read as "sot": 1.4.0 removed the compat mode), so a tab that comes back
 *     from a saved state goes back to the old writing mode, as it always did
 *   - nothing: opened with no mode to go back to (a command from a Markdown editor, a direct open): decided when "back" is pressed
 */
export type ReadingReturnMode = "sot" | "pm";

/** The mode a saved or given state names, or null when it names none. A string that is not "pm" is "sot" (the old names). */
export function normalizeReturnMode(raw: unknown): ReadingReturnMode | null {
	if (raw === "pm") return "pm";
	if (typeof raw === "string" && raw !== "") return "sot";
	return null;
}

/**
 * The mode "back" opens. A viewer opened from the legacy writing mode ("sot") goes back to it only while it may be used (the setting "use the legacy writing mode" is on, or the writing mode cannot run here):
 * otherwise to the writing mode. A viewer opened from the writing mode, or with no mode to go back to, goes to the writing mode when it can run, else to the legacy writing mode.
 * (1.5.0 A4, D-A4-4: until 1.4.x the legacy writing mode was the one that always could be used, and the writing mode needed its own setting.)
 */
export function resolveReturnTarget(mode: ReadingReturnMode | null, pmAvailable: boolean, legacyAvailable: boolean): ReadingReturnMode {
	if (mode === "sot" && (legacyAvailable || !pmAvailable)) return "sot";
	return pmAvailable ? "pm" : "sot";
}
