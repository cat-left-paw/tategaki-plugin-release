// Reference: V's `getCollapsedContentPreview`, src/wysiwyg/sot-wysiwyg-view.ts (V:636-674). No import from V.
// Local changes (A1e, E1): it reads the model's lines (`state.lines`, which are the source's lines) instead of V's `sotEditor.getDoc()` and `lineRanges`; the display model is unchanged.
// A line is cut by UTF-16 units as V does, but a pair of surrogates is never cut in the middle (V would leave a lone surrogate, which is drawn as a replacement character).
import type { PmModeDocumentState } from "./document-state";

/** V's numbers: three lines, fifty characters each. */
export const COLLAPSE_PREVIEW_MAX_LINES = 3;
export const COLLAPSE_PREVIEW_MAX_CHARS = 50;

function cut(line: string): string {
	if (line.length <= COLLAPSE_PREVIEW_MAX_CHARS) return line;
	let end = COLLAPSE_PREVIEW_MAX_CHARS;
	// (a high surrogate at the cut belongs to the pair that goes on after it)
	const last = line.charCodeAt(end - 1);
	if (last >= 0xd800 && last <= 0xdbff) end--;
	return line.slice(0, end) + "...";
}

/**
 * The first lines of what the folded heading at `headingLine` hides, for the tooltip of its balloon icon: up to three of the lines it hides that are not empty (the source's characters,
 * without the blanks at both ends), each of up to 50 characters and `...` after a longer one, joined by newlines. Null when the heading has no section, hides nothing or only blank lines.
 * A line of an inner heading's section that is folded too belongs to the inner heading (the same line is hidden by one heading), so it is not in the outer heading's preview.
 */
export function collapsedPreviewText(state: PmModeDocumentState, headingLine: number): string | null {
	const model = state.lineModel;
	const end = model.lineHeadingSectionEnd[headingLine];
	if (end === null || end === undefined || end <= headingLine) return null;
	const out: string[] = [];
	for (let i = headingLine + 1; i <= end && out.length < COLLAPSE_PREVIEW_MAX_LINES; i++) {
		if (model.lineHeadingHiddenBy[i] !== headingLine) continue;
		const text = (state.lines[i] ?? "").trim();
		if (text.length > 0) out.push(cut(text));
	}
	return out.length ? out.join("\n") : null;
}

/**
 * 1.5.0 A5 (D-A5-10): the opening of the text under a heading in the outline list (the lines from `from` up to, not including, `to`: the heading's next line to the next heading's line, of any level), for the preview
 * of the list's balloon button. The same cut as the folded heading's preview (up to three lines that are not empty, each of up to 50 characters with `...` after a longer one, a pair of surrogates never cut, the source's characters
 * without the blanks at both ends, joined by newlines), whether the note folds the heading or not. Null when there is nothing but blank lines.
 */
export function openingPreviewText(lines: readonly string[], from: number, to: number): string | null {
	const out: string[] = [], end = Math.min(to, lines.length);
	for (let i = Math.max(0, from); i < end && out.length < COLLAPSE_PREVIEW_MAX_LINES; i++) {
		const text = (lines[i] ?? "").trim();
		if (text.length > 0) out.push(cut(text));
	}
	return out.length ? out.join("\n") : null;
}

/** Whether `openingPreviewText` has something to show for the same lines (it stops at the first line that is not blank: the list asks it of every heading when it is made). */
export function hasOpeningText(lines: readonly string[], from: number, to: number): boolean {
	const end = Math.min(to, lines.length);
	for (let i = Math.max(0, from); i < end; i++) if ((lines[i] ?? "").trim().length > 0) return true;
	return false;
}
