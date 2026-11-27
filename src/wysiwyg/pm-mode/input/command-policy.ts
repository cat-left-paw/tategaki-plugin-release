import type { InlineFormat } from "./source-command-inline";

/**
 * 1.5.0 A1d: the decisions of the ruby, link and format-clearing commands that the brief (`docs/tategaki-1.5.0-a1d-brief.md`) made in the author's absence (2026-11-15, "recommended, awaiting the author's
 * confirmation": D-A1d-4 1, D-A1d-6 1, D-A1d-8 1). They are in this one place, so that an answer of the author that differs is a change of a line here (and the tests that name it), not a search through the planners.
 */
export interface NotationPolicy {
	/** D-A1d-4 1: the ruby command is not available while the ruby display is off (the notation shows as it is: it is typed). */
	readonly rubyNeedsRubyDisplay: boolean;
	/** D-A1d-8 1: the link command is not available where the selection touches a link, a wikilink, an embed or a footnote (or the caret is inside a link's text): no link is edited, nor made in another. */
	readonly linkRefusesWhereALinkIs: boolean;
}
export const NOTATION_POLICY: NotationPolicy = { rubyNeedsRubyDisplay: true, linkRefusesWhereALinkIs: true };

/**
 * D-A1d-6 1: what the format clearing takes off a selection: the inline formats' marks (bold `**`/`__`, italic `*`/`_`, strikethrough, highlight, inline code), ruby and its emphasis dots (the marks and the
 * reading go, the base text stays), and tate-chu-yoko (`｟｠`). It leaves links and wikilinks (their text and target stay; the formats inside their text go), inline math, footnotes, embeds, comments, tags, and the
 * markers at the start of a heading, a list item and a quote (the block commands of A1c do those). The old writing mode takes the link's marks, math's marks and the line markers off too (the report names the difference).
 */
export interface ClearPolicy {
	readonly formats: readonly InlineFormat[];
	readonly ruby: boolean;
	readonly tcy: boolean;
}
export const CLEAR_POLICY: ClearPolicy = { formats: ["strong", "em", "strike", "highlight", "code"], ruby: true, tcy: true };
