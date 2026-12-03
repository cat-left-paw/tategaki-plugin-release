// New for 1.5.0 A3d round 1 (D-A3d-34, D-A3d-35). Two things the display of a line depends on are not in the line: whether a table's rows are a table (D-A3d-33: not where the line right before them is a line of a paragraph) and
// the depth of a list line (the count of the items above it that it belongs to). An edit that writes a line can therefore change how the lines BELOW it read, with no character of them written: a letter typed in the empty line
// above a table makes the table plain lines (Obsidian reads it so), a marker taken off an item makes the items under it show one level less. The planner's display check compares the new note's display with what the edit
// was meant to leave (the old display, the written lines changed), so it took such an edit for a change of what was not written and refused it. This module tells the check which of those changes are the notation's own.
//
// `displayAfterRereads(before, after, changes)` is the display of the new note (`after`) with these two kinds of change taken back to what the old note showed, for the blocks after the written lines only:
//   - a table (a part) that reads as plain lines now, or plain lines that read as a table now, where the lines' source is the same and the cause is D-A3d-33's rule on the line before the header (it was a line of a paragraph
//     and is not now, or the other way): the block as the old note had it;
//   - a list line whose characters, marks, kind and every level are the same and only its depth (`listDepth`, `listBullet`) is another: the line as the old note had it.
// Everything else stays as it is: the written lines and the lines before them are compared as before, so is any change of the characters, the kind, the marker or a mark of a line below. The checks then compare this document with
// the expected one in the place of the new display; the new display itself is what is written. Where the blocks after the written lines cannot be matched one to one (the new note groups them in another way than this reads),
// nothing is taken back.
import type { PMNode } from "../pm/prosemirror";
import { Fragment } from "../pm/prosemirror";
import type { PmModeDocumentState } from "../pm/document-state";
import { followsParagraphLine } from "../source/line-block-kinds";
import { sameBesidesListDepth } from "./display-signature";
import { canonicalChanges, type SourceChange } from "./source-change";

export function displayAfterRereads(before: PmModeDocumentState, after: PmModeDocumentState, changes: readonly SourceChange[]): PMNode {
	const canonical = canonicalChanges(changes, before.source.length);
	if (!canonical.length) return after.doc;
	const last = canonical[canonical.length - 1], delta = after.source.length - before.source.length;
	const bm = before.sourceMap, am = after.sourceMap, total = before.doc.childCount, newTotal = after.doc.childCount;
	// the first block after the written text: the block that holds the end of the last change is written, except where the change only puts whole lines before the block (it starts where the change ends and the text ends with a line break)
	const held = bm.blockIndexAtSource(last.to);
	let j = bm.srcFrom[held] === last.to && last.from === last.to && last.insert.endsWith("\n") ? held : held + 1;
	if (j >= total) return after.doc;
	let n = am.blockIndexAtSource(Math.min(bm.srcFrom[j] + delta, after.source.length));
	if (am.srcFrom[n] !== bm.srcFrom[j] + delta) return after.doc;
	const replaced: { at: number; count: number; nodes: PMNode[] }[] = [];
	// (the block of the new note that has the same lines as the old block `k`, and its end: where each new line starts and ends is the same)
	const plainLines = (index: number, count: number, from: number, length: number): boolean => {
		if (index + count > newTotal) return false;
		let at = from;
		for (let k = 0; k < count; k++) {
			const local = am.locals[index + k];
			if (local.type !== "line" || local.kind !== "normal" || local.lineCount !== 1 || am.srcFrom[index + k] !== at) return false;
			at += local.srcLen + 1;
		}
		return at - 1 === from + length;
	};
	while (j < total) {
		const from = bm.srcFrom[j], oldLocal = bm.locals[j], newFrom = from + delta;
		if (n >= newTotal || am.srcFrom[n] !== newFrom) return after.doc;
		const oldNode = before.doc.child(j), newNode = after.doc.child(n), newLocal = am.locals[n];
		if (oldNode === newNode || oldNode.eq(newNode)) { j++; n++; continue; }
		// a table that reads as plain lines now
		if (oldLocal.type === "widget" && oldLocal.kind === "table" && !(newLocal.type === "widget" && newLocal.kind === "table")) {
			const count = oldLocal.lineCount;
			if (!plainLines(n, count, newFrom, oldLocal.srcLen) || after.source.slice(newFrom, newFrom + oldLocal.srcLen) !== oldLocal.markdown) return after.doc;
			if (!rereadByTheLineBefore(before, bm.startLine[j], after, am.startLine[n])) return after.doc;
			replaced.push({ at: n, count, nodes: [oldNode] });
			j++; n += count;
			continue;
		}
		// plain lines that read as a table now
		if (oldLocal.type === "line" && oldLocal.kind === "normal" && newLocal.type === "widget" && newLocal.kind === "table") {
			const count = newLocal.lineCount;
			if (j + count > total) return after.doc;
			let at = from;
			for (let k = 0; k < count; k++) {
				const local = bm.locals[j + k];
				if (local.type !== "line" || local.kind !== "normal" || local.lineCount !== 1 || bm.srcFrom[j + k] !== at) return after.doc;
				at += local.srcLen + 1;
			}
			if (at - 1 - from !== newLocal.srcLen || before.source.slice(from, at - 1) !== newLocal.markdown) return after.doc;
			if (!rereadByTheLineBefore(before, bm.startLine[j], after, am.startLine[n])) return after.doc;
			replaced.push({ at: n, count: 1, nodes: Array.from({ length: count }, (_, k) => before.doc.child(j + k)) });
			j += count; n++;
			continue;
		}
		// a list line that shows another depth with the same text
		if (oldLocal.type === "line" && newLocal.type === "line" && oldLocal.srcLen === newLocal.srcLen && oldLocal.markdown === newLocal.markdown && sameBesidesListDepth(oldNode, newNode)) replaced.push({ at: n, count: 1, nodes: [oldNode] });
		j++; n++;
	}
	if (!replaced.length) return after.doc;
	const children: PMNode[] = [];
	after.doc.forEach(child => children.push(child));
	for (let k = replaced.length - 1; k >= 0; k--) children.splice(replaced[k].at, replaced[k].count, ...replaced[k].nodes);
	return after.doc.copy(Fragment.fromArray(children));
}

/** Whether the lines of a table (the header at line `oldHeader` of `before`, at `newHeader` of `after`) read the other way because of the line before the header: it was a line of a paragraph and is not now, or the other way. */
function rereadByTheLineBefore(before: PmModeDocumentState, oldHeader: number, after: PmModeDocumentState, newHeader: number): boolean {
	return followsParagraphLine(before.lines, before.lineModel.lineBlockKinds, oldHeader) !== followsParagraphLine(after.lines, after.lineModel.lineBlockKinds, newHeader);
}
