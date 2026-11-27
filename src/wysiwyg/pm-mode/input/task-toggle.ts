// New for 1.5.0 A3d (D-A3d-6, D-A3d-7). The checkbox of a task line: a press on the box writes ONE character of the note, the one between the brackets (`[ ]` becomes `[x]`, `[x]` and `[X]` become `[ ]`), as the legacy
// writing mode does (`sot-wysiwyg-view.ts` `toggleTaskForLineElement`). The line is a task line, and has a box, by the display's own rule (`source/line-decoration.ts`: `^([ \t]*)([-+*])[ \t]+\[([ xX])\][ \t]+`);
// the same pattern is read here, so a press on a box that is drawn always finds its character, and a line that has no box has none to find. Pure: it reads the note's text and plans the one replacement.
import type { EditContext } from "./edit-target";
import type { PlannedEdit } from "./edit-plan";
import { planRawEdit } from "./source-raw";

/** The display's rule of a task line (`line-decoration.ts`): the box is drawn for a line that matches. */
export const TASK_LINE_PATTERN = /^([ \t]*)([-+*])[ \t]+\[([ xX])\][ \t]+/;

/** The character between the brackets of a task line (its offset in the line and what it becomes), or null where the line is not one the display draws a box for. */
export function taskStateOf(line: string): { readonly index: number; readonly current: string; readonly next: " " | "x" } | null {
	const match = TASK_LINE_PATTERN.exec(line);
	if (!match) return null;
	const index = line.indexOf("[", match[1].length) + 1, current = line[index];
	return { index, current, next: current === " " ? "x" : " " };
}

/**
 * The plan of a press on the box of the task line `[lineFrom, lineTo)` of the note: that one character replaced by the other (the plain replacement, `planRawEdit`: nothing else is read of the display, and the
 * document that comes of it is the same but for that character). The selection stays as CodeMirror has it (the caret does not move: the replacement is one character for one, so no offset changes). Null where the
 * line is not a task line (nothing to write).
 */
export function planTaskToggle(ctx: EditContext, lineFrom: number, lineTo: number): PlannedEdit | null {
	const source = ctx.state.source;
	if (!Number.isInteger(lineFrom) || !Number.isInteger(lineTo) || lineFrom < 0 || lineTo < lineFrom || lineTo > source.length) return null;
	const state = taskStateOf(source.slice(lineFrom, lineTo));
	if (!state) return null;
	const at = lineFrom + state.index;
	const planned = planRawEdit(ctx, at, at + 1, state.next, "input", "task-toggle");
	return { ...planned, selection: { anchor: ctx.selection.anchor, head: ctx.selection.head } };
}
