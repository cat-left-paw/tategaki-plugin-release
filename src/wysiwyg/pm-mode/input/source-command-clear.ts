import { newTransform, blockEndingAt, blocked, refusedRange, type Plan } from "./edit-plan";
import { firstFormatted, htmlBlockLines, planInlineFormat, type InlineFormat } from "./source-command-inline";
import { anyMark, boxesIn, clearSplits, rubyFollower } from "./source-command-notation";
import { describeLine } from "./source-command-block";
import { joinRefusal } from "./source-command-joins";
import type { CheckedEdit } from "./edit-check";
import { resolveEditTarget, type EditContext } from "./edit-target";
import { CLEAR_POLICY } from "./command-policy";
import { applySourceChanges, type SourceChange } from "./source-change";
import { sameDisplay } from "./display-signature";
import { PmModeDocumentState } from "../pm/document-state";
import type { SourceModelOptions } from "../source/source-model";

/**
 * 1.5.0 A1d (D-A1d-6; not in Nyoze): the format clearing as a pure plan. It takes off, from the selected characters of every line the selection touches, what `CLEAR_POLICY` names (the inline formats' marks, ruby and
 * its dots, tate-chu-yoko) and nothing else (links keep their text and target, math, footnotes, the markers at a line's start stay). It is made of the plans the other commands are made of, so each step is
 * checked as they are: a line's boxes (ruby, tate-chu-yoko) are unwrapped first, then each format that the selected part of the line has is taken off by the inline formats' own removal (`planInlineFormat`
 * with the mode `remove`); lines are done from the last to the first, so that the model positions of the lines before stay what they were. Where a step cannot be written (the marks taken off would
 * make the characters read as another notation: `` `**x**` ``), nothing of the whole is written. The lines the commands do not go on (a code block, a part, a rule, the frontmatter, HTML, a definition, a folded
 * line) are left as they are; a note with nothing to take off is a `noop`.
 */
interface Step { state: PmModeDocumentState; options: SourceModelOptions }

/** The one change that makes `oldText` into `newText` in a line starting at `from`: the middle that differs. */
function lineDiff(from: number, oldText: string, newText: string): SourceChange | null {
	if (oldText === newText) return null;
	const most = Math.min(oldText.length, newText.length);
	let head = 0;
	while (head < most && oldText[head] === newText[head]) head++;
	let tail = 0;
	while (tail < most - head && oldText[oldText.length - 1 - tail] === newText[newText.length - 1 - tail]) tail++;
	return { from: from + head, to: from + oldText.length - tail, insert: newText.slice(head, newText.length - tail) };
}

export function planClearFormatting(ctx: EditContext): Plan {
	const { state } = ctx;
	if (ctx.options.settings.plainTextView === true) return blocked("structure");
	const target = resolveEditTarget(ctx);
	if (target.kind === "blocked") return blocked(target.reason);
	if (target.kind === "caret" || target.kind === "block") return { kind: "noop", reason: "nothing-selected" };
	const from = target.from, to = target.kind === "all" ? state.doc.content.size : target.to;
	// an end inside a ruby's base or a tate-chu-yoko (D14), or a range from one into another
	for (const pos of [from, to]) { const parent = state.doc.resolve(pos).parent.type.name; if (parent === "ruby" || parent === "tcy") return blocked("inside-inline"); }
	const refusal = target.kind === "range" ? refusedRange(state, from, to, "kept") : null;
	if (refusal) return blocked(refusal);
	// an end that cuts a comment, a wikilink's text, a tag, a URL, an HTML tag or a table's cell is refused as the button says (R3)
	if (clearSplits(ctx)) return blocked("structure");
	const map = state.sourceMap, firstIndex = map.blockIndexAtPm(from), lastBlock = blockEndingAt(state, to), lastIndex = map.blockIndexAtSource(lastBlock.from);
	const html = htmlBlockLines(state, map.startLine[firstIndex], lastBlock.endLine);
	let current: Step = { state, options: ctx.options }, unwrapped = 0;
	for (let index = Math.min(lastIndex, state.blocks.length - 1); index >= firstIndex; index--) {
		const block = map.blockAtPm(map.pmFrom[index]);
		if (block.type !== "line" || describeLine(state, block.startLine, html).tag !== "text") continue;
		const start = block.pmFrom + 1, end = block.pmTo - 1, segFrom = Math.max(from, start);
		let segTo = Math.min(to, end);
		if (segFrom >= segTo) continue;
		// 1. the boxes of the segment: ruby and tate-chu-yoko, unwrapped (their marks and the reading go; the base text stays)
		const live = (step: Step) => { const b = step.state.sourceMap.blockAtPm(step.state.sourceMap.pmFrom[index]); return { block: b, line: step.state.doc.child(index), lineStart: b.pmFrom + 1 }; };
		const boxes = boxesIn(live(current), segFrom, segTo).filter(box => box.kind === "ruby" ? CLEAR_POLICY.ruby : CLEAR_POLICY.tcy);
		if (boxes.length) {
			const tr = newTransform(current.state);
			for (const box of [...boxes].reverse()) tr.replaceWith(box.from, box.to, box.node.content);
			// the marks and the reading go; where a ruby that stays follows a ruby that goes with no `｜` of its own, it gets the `｜` (`東京《とうきょう》都《と》`: R9), as a second candidate
			const inlines = boxes.map(box => box.inline), lineBlock = live(current).block;
			const build = (delimiters: boolean): SourceChange[] => {
				const out: SourceChange[] = [];
				for (const box of boxes) {
					if (box.inline.baseFrom > box.inline.from) out.push({ from: box.inline.from, to: box.inline.baseFrom, insert: "" });
					out.push({ from: box.inline.baseTo, to: box.inline.to, insert: delimiters && box.kind === "ruby" && rubyFollower(lineBlock, box.inline, inlines) ? "｜" : "" });
				}
				return out;
			};
			const candidates = [{ changes: build(false), note: "clear:boxes" }];
			if (boxes.some(box => box.kind === "ruby" && rubyFollower(lineBlock, box.inline, inlines))) candidates.push({ changes: build(true), note: "clear:boxes+delimiter" });
			const first = boxes[0].inline.from;
			const checked = firstFormatted(current.state, current.options, candidates, { doc: tr.doc }, { from: first, to: first, insert: false }, index, true);
			if (!checked) return blocked("structure");
			current = { state: checked.after, options: checked.options };
			segTo -= 2 * boxes.length; unwrapped += boxes.length;
		}
		// 2. the formats the segment has, each taken off by the inline formats' own removal. A format whose removal is refused (`**あ**_い_`: with the bold's marks off, the `_` is between two Japanese characters and is
		// no italic) waits while the others go on, and is tried again after them (the italic first makes the bold's removal read as it should); only a round in which none is done refuses the whole (R4).
		let pending: readonly InlineFormat[] = CLEAR_POLICY.formats;
		while (pending.length) {
			const waiting: InlineFormat[] = [];
			let done = false;
			for (const format of pending) {
				if (!anyMark(live(current), segFrom, segTo, format)) continue;
				const a = current.state.sourceMap.point(segFrom), b = current.state.sourceMap.point(segTo);
				const step = planInlineFormat({ state: current.state, options: current.options, selection: { anchor: a.offset, head: b.offset }, anchorHint: a, headHint: b }, format, "remove");
				if (step.kind === "blocked") { waiting.push(format); continue; }
				if (step.kind === "edit") current = { state: step.checked.after, options: step.checked.options };
				done = true;
			}
			if (waiting.length && !done) return blocked("structure");
			pending = waiting;
		}
	}
	if (current.state === state) return { kind: "noop", reason: "nothing-to-clear" };
	// one change for each line that changed (in the coordinates of the note before)
	const changes: SourceChange[] = [];
	for (let line = 0; line < state.lines.length; line++) {
		const change = lineDiff(state.lineRanges[line].from, state.lines[line] ?? "", current.state.lines[line] ?? "");
		if (change) changes.push(change);
	}
	if (!changes.length || applySourceChanges(state.source, changes) !== current.state.source) return blocked("structure");
	// one check of the whole (R13): the display of the final source read anew is the one the steps built on each other
	const rebuilt = PmModeDocumentState.build(current.state.source, current.options);
	if (!sameDisplay({ doc: rebuilt.doc }, current.state.doc)) return blocked("structure");
	// what Markdown reads of the lines the clearing made (a `---` that was a bold text under a line of text; an HTML block's start) must not be new (R2, R6)
	const join = joinRefusal(state, current.state);
	if (join) return blocked(join);
	const checked: CheckedEdit = { changes, note: "clear", source: current.state.source, options: current.options, after: current.state };
	const forward = ctx.selection.anchor <= ctx.selection.head;
	const start = current.state.sourceMap.point(from), endPoint = current.state.sourceMap.point(to - 2 * unwrapped);
	const anchor = forward ? start : endPoint, head = forward ? endPoint : start;
	return { kind: "edit", changes, selection: { anchor: anchor.offset, head: head.offset }, hint: null, hints: { anchor, head }, userEvent: "input.format", note: "clear", checked };
}
