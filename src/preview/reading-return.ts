/**
 * B3 (D-B3-1): where the page viewer's "back" goes. Pure (nothing of Obsidian runs), so the tests load it as it is.
 *
 * The mode the viewer was opened from is kept in the view's state as `returnViewMode`:
 *   - "pm": the writing mode opened it. A state saved by an earlier version may name a mode that is gone ("sot", "edit", "preview", "compat"): every name reads as "pm" (1.6.0 S1, D-S1-5)
 *   - nothing: opened with no mode to go back to (a command from a Markdown editor, a direct open): decided when "back" is pressed
 */
export type ReadingReturnMode = "pm";

/** The mode a saved or given state names, or null when it names none. Any name is the writing mode. */
export function normalizeReturnMode(raw: unknown): ReadingReturnMode | null {
	return typeof raw === "string" && raw !== "" ? "pm" : null;
}

/**
 * The mode "back" opens: the writing mode where it can run, else none (the viewer has no "back" then). A viewer opened from the writing mode and one with no mode to go back to have the same answer
 * (1.6.0 S1, D-S1-5: until 1.5.1 the other answer was V, the mode that went then).
 */
export function resolveReturnTarget(_mode: ReadingReturnMode | null, pmAvailable: boolean): ReadingReturnMode | null {
	return pmAvailable ? "pm" : null;
}
