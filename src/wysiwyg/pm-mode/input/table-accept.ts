// New for 1.5.0 A3d round 2 (D-A3d-41). While the note's own editor is Obsidian's Live Preview, Obsidian puts a transaction filter on it for the tables it draws as parts. The new writing mode writes to that same editor, so the
// filter sees its writes. What the filter does (as the design side read it in Obsidian 1.15.1's `app.js`: the working only, no code is copied; `docs/tategaki-1.5.0-a3d-device-check.md`, F-1):
//   - a change made in front of a table (a change that ends where the table's header row starts, or one character before it) that leaves the line above the table not empty: it adds a line break in front of the header (the empty line
//     above the table stays); typing, a paste and a Delete in the empty line above a table are these;
//   - a Backspace (`delete.backward`) of one character: where the character is the line break that would leave the empty line above a table (the line above that is not empty), it does not delete, and puts the caret at the end of
//     the line above; where it is the line break right after a table's last row (Backspace at the start of the line under a table), it does not delete, and selects the table.
// Like Obsidian's renumbering of numbered items (A3a round 2, R13: `renumber-accept.ts`), these are Obsidian's rules for its own note, and the new writing mode follows what its editor made of the write instead of refusing it (the
// write is then read from the editor's document and selection: the display reads again). Only these three forms are accepted, and only for a table that the new mode's model of the note reads as one (the filter works on parts only).
// Pure: the documents are given as text, the tables as spans.
import type { PmModeDocumentState } from "../pm/document-state";
import { canonicalChanges, mapSourcePosition, type SourceChange } from "./source-change";

/** A table of the note: its header row's first character, and the end of its last row (the line break after it is not in it). */
export interface TableSpan { readonly from: number; readonly to: number }

/**
 * The tables of `state` (the note as it was before the write) that the changes reach the way the filter looks: the header starts where a change ends or one character after, or the table ends where a change starts (the line
 * break right after the table is the one the change takes).
 */
export function tablesNear(state: PmModeDocumentState, changes: readonly SourceChange[]): TableSpan[] {
	const map = state.sourceMap, length = state.source.length, found = new Map<number, TableSpan>();
	const tableAt = (index: number): TableSpan | null => {
		const local = map.locals[index], from = map.srcFrom[index];
		return local.type === "widget" && local.kind === "table" ? { from, to: from + local.srcLen } : null;
	};
	for (const change of changes) {
		for (const offset of [change.to, change.to + 1]) {
			if (offset > length) continue;
			const index = map.blockIndexAtSource(offset), table = map.srcFrom[index] === offset ? tableAt(index) : null;
			if (table) found.set(table.from, table);
		}
		if (change.from > 0) {
			const table = tableAt(map.blockIndexAtSource(change.from - 1));
			if (table && table.to === change.from) found.set(table.from, table);
		}
	}
	return [...found.values()].sort((a, b) => a.from - b.from);
}

/**
 * Form 1: `actual` is the plan's document (`expected`) with a line break put in front of the header row of each of some of the tables, and nothing else. For a table to count, a change of the plan ends at the start of its
 * header row or one character before it, and the line above the header row, in the plan's document, is not empty. Where it is, the places of the line breaks in `expected` (each once), else null.
 */
export function tableLineBreakPlaces(expected: string, actual: string, changes: readonly SourceChange[], length: number, tables: readonly TableSpan[]): readonly number[] | null {
	const extra = actual.length - expected.length;
	if (extra < 1 || extra > tables.length) return null;
	const canonical = canonicalChanges(changes, length), places: number[] = [];
	for (const table of tables) {
		if (!canonical.some(change => change.to === table.from || change.to === table.from - 1)) continue;
		const place = mapSourcePosition(canonical, table.from, 1, length);
		// (the line above the header is not empty: a character, then the line break that ends it)
		if (place < 2 || expected[place - 1] !== "\n" || expected[place - 2] === "\n") continue;
		if (!places.includes(place)) places.push(place);
	}
	places.sort((a, b) => a - b);
	if (places.length < extra) return null;
	// (which of the tables the filter put a line break before: every way of choosing `extra` of them is tried)
	const choose = (from: number, left: number, picked: number[]): readonly number[] | null => {
		if (left === 0) {
			let built = expected;
			for (let k = picked.length - 1; k >= 0; k--) built = built.slice(0, picked[k]) + "\n" + built.slice(picked[k]);
			return built === actual ? picked : null;
		}
		for (let i = from; i + left <= places.length; i++) { const found = choose(i + 1, left - 1, [...picked, places[i]]); if (found) return found; }
		return null;
	};
	return choose(0, extra, []);
}

/** Where a position of `expected` may be in the document that has the line breaks of `places` put in: `[from, to]` (a position at a place stays before the line break or goes after it). */
export function placesThroughLineBreaks(places: readonly number[], position: number): readonly [number, number] {
	let before = 0, at = 0;
	for (const place of places) { if (place < position) before++; else if (place === position) at++; }
	return [position + before, position + before + at];
}

export type HeldBackspace = "caret-up" | "table-selected";
/**
 * Forms 2 and 3: the plan is a Backspace (`delete.backward`) that took one line break, Obsidian put another transaction in its place (the new mode's own mark is gone), and the document is what it was (`actualDoc` is `startDoc`).
 *   - "caret-up": the line break is the end of a line that is not empty, the line under it is empty, and a table's header row starts right under that: the caret is at the line break's place (the end of the line above).
 *   - "table-selected": the line break is the one right after a table's last row: the selection is the table, from its first character to after that line break (either direction).
 * Null for anything else.
 */
export function heldBackspace(plan: { readonly userEvent: string; readonly changes: readonly SourceChange[]; readonly length: number }, tables: readonly TableSpan[], startDoc: string, actualDoc: string, selection: { readonly anchor: number; readonly head: number }): HeldBackspace | null {
	if (plan.userEvent !== "delete.backward" || actualDoc !== startDoc) return null;
	const changes = canonicalChanges(plan.changes, plan.length);
	if (changes.length !== 1) return null;
	const [change] = changes, q = change.from;
	if (change.to - change.from !== 1 || change.insert !== "" || startDoc[q] !== "\n") return null;
	if (tables.some(table => table.from === q + 2) && startDoc[q + 1] === "\n" && q > 0 && startDoc[q - 1] !== "\n" && selection.anchor === q && selection.head === q) return "caret-up";
	const below = tables.find(table => table.to === q);
	if (below && ((selection.anchor === below.from && selection.head === q + 1) || (selection.anchor === q + 1 && selection.head === below.from))) return "table-selected";
	return null;
}
