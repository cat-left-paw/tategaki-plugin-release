/**
 * 1.5.0 A3a round 2 (R13): Obsidian's editor numbers the numbered items of a list again after a change to the document while the vault's `smartIndentList` setting is on (the default): the changes it adds to a write (the
 * number of the line that was changed, and of the numbered lines under it, set to the number after the one before) are part of Obsidian's rules for the note, and the new writing mode's write accepts them where they
 * are only that: the digits of the markers of numbered items. Pure: the two documents are given as text.
 */

/** A numbered item's marker: the quote's marks and blanks, the digits, the delimiter and a blank. */
const MARKER = /^([>\s]*)(\d+)([.)] )/;

/**
 * Whether `actual` is `expected` with nothing changed but the numbers of numbered items: the same lines in the same order, and a line that differs differs only in the digits of its marker (its quote's marks, indent,
 * delimiter and text the same).
 */
export function differsOnlyInNumbers(expected: string, actual: string): boolean {
	if (expected === actual) return true;
	const a = expected.split("\n"), b = actual.split("\n");
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		if (a[i] === b[i]) continue;
		const x = MARKER.exec(a[i]), y = MARKER.exec(b[i]);
		if (!x || !y || x[1] !== y[1] || x[3] !== y[3] || a[i].slice(x[0].length) !== b[i].slice(y[0].length)) return false;
	}
	return true;
}

/**
 * Where an offset of `expected` may be in `actual`, which has the same lines but other numbers: the places the offset can have after the numbers were set again, `[from, to]` (the same place for an offset that is not in a
 * marker). The filter replaces the whole marker (digits, delimiter, blank), so an offset inside a marker is anywhere in the new marker (CodeMirror maps it to one end); an offset after the marker moves with the digits
 * that got longer or shorter, and one before it stays.
 */
export function placesThroughNumbers(expected: string, actual: string, offset: number): readonly [number, number] {
	const a = expected.split("\n"), b = actual.split("\n");
	let from = 0, to = 0;
	for (let i = 0; i < a.length; i++) {
		const end = from + a[i].length;
		if (offset <= end) {
			const column = offset - from, x = MARKER.exec(a[i]), y = MARKER.exec(b[i] ?? "");
			if (!x || !y) return [to + column, to + column];
			const start = x[1].length;
			if (column <= start) return [to + column, to + column];
			if (column < x[0].length) return [to + start, to + y[0].length];
			const place = to + column + (y[0].length - x[0].length);
			return [place, place];
		}
		from = end + 1; to += (b[i] ?? "").length + 1;
	}
	return [actual.length, actual.length];
}
