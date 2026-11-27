// New for 1.5.0 A3c round 3 (R15). The paragraph plain editing's field has its own Undo and Redo: the browser's Undo list is ONE list for the whole document, so a field that has no step of its own (just opened, after the Tab,
// after it was made again for a changed note) would let Edit > Undo take back whatever is on top of that list: a character typed in the note's own editor. The field takes the keys and the edit menu's commands itself
// (`obsidian/plain-edit.ts`) and this is its list: the texts the field has had, the one it has now, and how far it can go either way. Pure: no DOM, no timer.
//
// A step is the field's whole text after a change. Where the caret goes with a step is not stored: it is where the change was (`planPlainEditHistoryStep`): Undo selects what the undone change had put there
// (the text that was replaced or deleted, selected again; nothing selected where it was an insertion), Redo puts the caret after what the redone change put there.
// Coalescing (the browser's own does it): characters typed one after the other at the caret are one step, so are Backspaces and Deletes one after the other; anything else (a paste, a cut, a Tab, a composition's
// confirmation, a caret that was moved) is a step of its own.

/** What made a change, for the steps that join: typing at the caret, Backspace, Delete; anything else is its own step. */
export type PlainEditChangeKind = "typing" | "backspace" | "delete" | "other";

/** What the field is put to by Undo or Redo: its text and the selection in it. */
export interface PlainEditRestore {
	readonly value: string;
	readonly start: number;
	readonly end: number;
}

interface Step {
	readonly value: string;
	readonly kind: PlainEditChangeKind;
	/** The caret after the change (where the next typing, Backspace or Delete of the same run would be). */
	readonly caret: number;
}

/** The region of `before` and of `after` that is not the same: the common start and the common end are taken away (the start first). */
export function plainEditChangedRegion(before: string, after: string): { readonly start: number; readonly beforeEnd: number; readonly afterEnd: number } {
	const limit = Math.min(before.length, after.length);
	let start = 0;
	while (start < limit && before.charCodeAt(start) === after.charCodeAt(start)) start++;
	let tail = 0;
	while (tail < limit - start && before.charCodeAt(before.length - 1 - tail) === after.charCodeAt(after.length - 1 - tail)) tail++;
	// (a surrogate pair is not cut in two: both ends move out of its middle)
	let beforeEnd = before.length - tail, afterEnd = after.length - tail;
	if (start > 0 && isHighSurrogate(before.charCodeAt(start - 1))) start--;
	if (beforeEnd < before.length && isLowSurrogate(before.charCodeAt(beforeEnd)) && beforeEnd > start) { beforeEnd++; afterEnd++; }
	return { start, beforeEnd, afterEnd };
}
function isHighSurrogate(code: number): boolean { return code >= 0xd800 && code <= 0xdbff; }
function isLowSurrogate(code: number): boolean { return code >= 0xdc00 && code <= 0xdfff; }

export class PlainEditHistory {
	private steps: Step[];
	private index = 0;

	constructor(value: string) { this.steps = [{ value, kind: "other", caret: value.length }]; }

	/** The text the list stands at (the field's, where nothing is waiting to be recorded). */
	get value(): string { return this.steps[this.index].value; }
	get canUndo(): boolean { return this.index > 0; }
	get canRedo(): boolean { return this.index < this.steps.length - 1; }
	/** How many steps there are (the first, the text the field was opened with, is one). */
	get length(): number { return this.steps.length; }

	/** The list starts again from `value` (the field was made again with the note's text). */
	reset(value: string): void { this.steps = [{ value, kind: "other", caret: value.length }]; this.index = 0; }

	/**
	 * The field's text is `value` now, the caret at `caret`, after a change of `kind`. A text that is the one the list stands at is nothing new. Else the steps that could be redone are dropped, and the change is a
	 * step of its own, or joins the step it follows where it is the next of a run (typing at the caret: the caret was where the run's last step left it, the text grew by what the caret moved by; Backspace: the text
	 * shrank by what the caret moved back by; Delete: the text shrank, the caret did not move) and nothing was undone in between. Whether anything was recorded.
	 */
	record(value: string, caret: number, kind: PlainEditChangeKind): boolean {
		const top = this.steps[this.index];
		if (value === top.value) return false;
		const joins = this.index === this.steps.length - 1 && kind !== "other" && top.kind === kind && this.joinsRun(top, value, caret, kind);
		if (joins) { this.steps[this.index] = { value, kind, caret }; return true; }
		this.steps.length = this.index + 1;
		this.steps.push({ value, kind, caret });
		this.index++;
		return true;
	}
	private joinsRun(top: Step, value: string, caret: number, kind: PlainEditChangeKind): boolean {
		const grown = value.length - top.value.length;
		if (kind === "typing") return grown > 0 && caret === top.caret + grown;
		const shrunk = -grown;
		if (kind === "backspace") return shrunk > 0 && caret === top.caret - shrunk;
		return shrunk > 0 && caret === top.caret;
	}

	/** Back one step; what the field is put to (null where there is no step before this one). */
	undo(): PlainEditRestore | null {
		if (this.index === 0) return null;
		const from = this.steps[this.index].value, to = this.steps[this.index - 1].value;
		this.index--;
		const region = plainEditChangedRegion(from, to);
		return { value: to, start: region.start, end: region.afterEnd };
	}

	/** Forward one step; what the field is put to (null where there is no step after this one). */
	redo(): PlainEditRestore | null {
		if (this.index >= this.steps.length - 1) return null;
		const from = this.steps[this.index].value, to = this.steps[this.index + 1].value;
		this.index++;
		const region = plainEditChangedRegion(from, to);
		return { value: to, start: region.afterEnd, end: region.afterEnd };
	}
}
