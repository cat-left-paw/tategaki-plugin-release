// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 cat-left-paw
// Origin: Nyoze src/editor-core/io/{rescueOrphanDelimiters,fallbackEmphasis,escapedStarMask}.ts @ 0e4e68b3 (the same files the new writing mode's
// `src/wysiwyg/pm-mode/source/inline-reading.ts` was made from; the tests compare the two)
// Local changes: a markdown-it plugin (two core rules) over markdown-it's own tokens, as Nyoze's `rescueOrphanDelimiters` works on them; the fallback is
// Nyoze's regex without the ruby, tate-chu-yoko, highlight and underline branches (this viewer's Markdown step has already made those into HTML) and it makes tokens, not
// Nyoze's document nodes. An inline HTML element (any `html_inline` with what is inside it: the Ruby, the tate-chu-yoko, the highlight the Markdown step made, and
// the HTML the writer typed) is one private character in the text around it, as Nyoze's Ruby is read inside the same text, so `**「｜漢字《かんじ》」**です` is rescued too; a highlight
// (`<mark>`) is read inside first, as Nyoze reads inside `==…==`. The new writing mode reads the HTML the writer typed as an atom that splits the text, so a few lines with such HTML differ
// (tests/book-mode/B3-REPORT.md lists them). Only `\*` and `\~` are masked: they are the characters the regex reads (the new writing mode protects every escaped ASCII mark).

/**
 * B3 (D-B3-5): emphasis the way a Japanese writer means it. CommonMark does not take `**` as closing when it follows a punctuation mark (「 」 》 ） and so on) and comes before
 * a letter (`**「テスト」**です。`), so markdown-it leaves the whole span as text. The new writing mode and Nyoze read such a span as emphasis, and so does this.
 *
 *   1. `escaped_star_mask` (before markdown-it's `text_join`): the `\*` and `\~` that the file escaped become one private character each, so the regex below cannot see them as delimiters
 *   2. `emphasis_rescue` (after `text_join`), on the children of each inline token:
 *        a. `rescueOrphanDelimiters`: markdown-it understood an inner mark and left the outer delimiter as text (`これは***` + s + `***です。`), or read `**A**や**B**` as one nested
 *           bold or only the middle pair: the tokens are made into the pairs the writer meant
 *        b. the fallback regex on what is still text: `***…***`, `**…**`, `*…*`, `~~…~~`
 *      and the private characters become `*` and `~` again.
 *
 * Nothing changes for an inline token whose text has no `*` or `~`.
 */
interface MdToken {
	type: string;
	tag: string;
	nesting: number;
	content: string;
	markup: string;
	level: number;
	block: boolean;
	children: MdToken[] | null;
}
type TokenCtor = new (type: string, tag: string, nesting: number) => MdToken;
interface MdCoreState {
	src: string;
	tokens: MdToken[];
	Token: TokenCtor;
}
type CoreRule = (state: MdCoreState) => void;
/** What the plugin needs of markdown-it (so the module does not depend on its typings' shape). */
export interface MdWithCoreRuler {
	core: { ruler: { before(name: string, ruleName: string, fn: CoreRule): void; after(name: string, ruleName: string, fn: CoreRule): void } };
}

type Mark = "strong" | "em" | "s";
interface Spec {
	delimiter: string;
	/** the marks, from the outer one to the inner one (`***` is strong outside, em inside) */
	marks: Mark[];
}
const TAG_OF: Record<Mark, string> = { strong: "strong", em: "em", s: "s" };
const SPECS: Spec[] = [
	{ delimiter: "***", marks: ["strong", "em"] },
	{ delimiter: "**", marks: ["strong"] },
	{ delimiter: "~~", marks: ["s"] },
	{ delimiter: "*", marks: ["em"] },
];
const OPEN_TYPES = new Set(["strong_open", "em_open", "s_open"]);
const markOfOpen = (type: string): Mark | null => (type === "strong_open" ? "strong" : type === "em_open" ? "em" : type === "s_open" ? "s" : null);
const specOfMark = (mark: Mark): Spec | undefined => SPECS.find((spec) => spec.marks.length === 1 && spec.marks[0] === mark);

// ---- escapedStarMask

const NONCHARACTER_FIRST = 0xfdd0;
const NONCHARACTER_LAST = 0xfdef;
/** A private character the file does not have (and that is not `reserved`), or null when there is none. */
function choosePlaceholder(source: string, reserved: ReadonlySet<string>): string | null {
	for (let code = NONCHARACTER_FIRST; code <= NONCHARACTER_LAST; code += 1) {
		const candidate = String.fromCharCode(code);
		if (!reserved.has(candidate) && !source.includes(candidate)) return candidate;
	}
	return null;
}
interface Masks {
	/** the characters the masks stand for, by the private character */
	restore: Map<string, string>;
}
function maskTokens(tokens: MdToken[] | null, placeholders: Map<string, string | null>, source: string, masks: Masks): void {
	if (!tokens) return;
	for (const token of tokens) {
		if (token.type === "text_special" && (token.markup === "\\*" || token.markup === "\\~")) {
			const original = token.markup.slice(1);
			let placeholder = placeholders.get(original);
			if (placeholder === undefined) {
				placeholder = choosePlaceholder(source, new Set([...placeholders.values()].filter((p): p is string => p !== null)));
				placeholders.set(original, placeholder);
				if (placeholder !== null) masks.restore.set(placeholder, original);
			}
			if (placeholder !== null) token.content = placeholder;
		}
		if (token.children) maskTokens(token.children, placeholders, source, masks);
	}
}
function unmaskTokens(tokens: MdToken[] | null, masks: Masks, pattern: RegExp): void {
	if (!tokens) return;
	for (const token of tokens) {
		if (token.type === "text") token.content = token.content.replace(pattern, (ch) => masks.restore.get(ch) ?? ch);
		if (token.children) unmaskTokens(token.children, masks, pattern);
	}
}

// ---- rescueOrphanDelimiters

function createTokenLike(Ctor: TokenCtor, base: MdToken, type: string, tag: string, nesting: number): MdToken {
	const token = new Ctor(type, tag, nesting);
	token.level = base.level;
	token.block = false;
	return token;
}
function cloneTextToken(Ctor: TokenCtor, base: MdToken, content: string): MdToken {
	const token = createTokenLike(Ctor, base, "text", "", 0);
	token.content = content;
	return token;
}
function createMarkToken(Ctor: TokenCtor, base: MdToken, mark: Mark, nesting: 1 | -1, markup: string): MdToken {
	const token = createTokenLike(Ctor, base, `${mark}_${nesting === 1 ? "open" : "close"}`, TAG_OF[mark], nesting);
	token.markup = markup;
	return token;
}

const isSafeSideBody = (text: string, delimiter: string): boolean => text.length > 0 && !text.includes("\n") && !text.includes(delimiter[0]) && !text.startsWith(" ") && !text.endsWith(" ");
const isSafeMiddleBody = (text: string, delimiter: string): boolean => text.length > 0 && !text.includes("\n") && !text.includes(delimiter[0]);

function findTrailingOrphanDelimiter(text: string, delimiter: string): { prefix: string; body: string } | null {
	if (text.length === 0) return null;
	const first = text.indexOf(delimiter);
	if (first < 0 || first !== text.lastIndexOf(delimiter)) return null;
	const prefix = text.slice(0, first);
	const body = text.slice(first + delimiter.length);
	return body.length === 0 ? null : { prefix, body };
}
function findLeadingOrphanDelimiter(text: string, delimiter: string): { body: string; suffix: string } | null {
	if (text.length === 0) return null;
	const first = text.indexOf(delimiter);
	if (first < 0 || first !== text.lastIndexOf(delimiter)) return null;
	const body = text.slice(0, first);
	const suffix = text.slice(first + delimiter.length);
	return body.length === 0 ? null : { body, suffix };
}

interface CollapseMatch {
	collapsedText: string;
	endIndexExclusive: number;
}
function matchNestedSameDelimiter(tokens: MdToken[], index: number): CollapseMatch | null {
	const outerOpen = tokens[index];
	if (!outerOpen || !OPEN_TYPES.has(outerOpen.type)) return null;
	const mark = markOfOpen(outerOpen.type);
	const spec = mark ? specOfMark(mark) : undefined;
	if (!spec) return null;
	const [textA, innerOpen, textB, innerClose, textC, outerClose] = [tokens[index + 1], tokens[index + 2], tokens[index + 3], tokens[index + 4], tokens[index + 5], tokens[index + 6]];
	const closeType = outerOpen.type.replace(/_open$/, "_close");
	if (!textA || textA.type !== "text" || !innerOpen || innerOpen.type !== outerOpen.type || !textB || textB.type !== "text") return null;
	if (!innerClose || innerClose.type !== closeType || !textC || textC.type !== "text" || !outerClose || outerClose.type !== closeType) return null;
	if (!isSafeSideBody(textA.content, spec.delimiter) || !isSafeMiddleBody(textB.content, spec.delimiter) || !isSafeSideBody(textC.content, spec.delimiter)) return null;
	const d = spec.delimiter;
	return { collapsedText: d + textA.content + d + textB.content + d + textC.content + d, endIndexExclusive: index + 7 };
}
function matchTwoSidedOrphan(tokens: MdToken[], index: number): CollapseMatch | null {
	const leading = tokens[index];
	if (!leading || leading.type !== "text" || leading.content.length === 0) return null;
	const [innerOpen, textB, innerClose, trailing] = [tokens[index + 1], tokens[index + 2], tokens[index + 3], tokens[index + 4]];
	if (!innerOpen || !OPEN_TYPES.has(innerOpen.type)) return null;
	const mark = markOfOpen(innerOpen.type);
	const spec = mark ? specOfMark(mark) : undefined;
	if (!spec) return null;
	if (!textB || textB.type !== "text" || !innerClose || innerClose.type !== innerOpen.type.replace(/_open$/, "_close") || !trailing || trailing.type !== "text") return null;
	const left = findTrailingOrphanDelimiter(leading.content, spec.delimiter);
	const right = findLeadingOrphanDelimiter(trailing.content, spec.delimiter);
	if (!left || !right) return null;
	if (!isSafeSideBody(left.body, spec.delimiter) || !isSafeMiddleBody(textB.content, spec.delimiter) || !isSafeSideBody(right.body, spec.delimiter)) return null;
	const d = spec.delimiter;
	return { collapsedText: left.prefix + d + left.body + d + textB.content + d + right.body + d + right.suffix, endIndexExclusive: index + 5 };
}

/** Same-delimiter shapes (`X A X B X C X` nested, `…DA X B X CD…` with the outer two as text) back into one text token, for the fallback regex to read as two pairs. */
function collapseSameDelimiterAdjacentPairs(Ctor: TokenCtor, tokens: MdToken[]): MdToken[] {
	let current = tokens;
	let changed = true;
	while (changed) {
		changed = false;
		const next: MdToken[] = [];
		let index = 0;
		while (index < current.length) {
			const nested = matchNestedSameDelimiter(current, index);
			if (nested) {
				next.push(cloneTextToken(Ctor, current[index], nested.collapsedText));
				index = nested.endIndexExclusive;
				changed = true;
				continue;
			}
			const orphan = matchTwoSidedOrphan(current, index);
			if (orphan) {
				next.push(cloneTextToken(Ctor, current[index], orphan.collapsedText));
				index = orphan.endIndexExclusive;
				changed = true;
				continue;
			}
			next.push(current[index]);
			index++;
		}
		current = next;
	}
	return current;
}

function findMatchingCloseIndex(tokens: MdToken[], openIndex: number): number {
	const openType = tokens[openIndex]?.type;
	if (!openType || !openType.endsWith("_open")) return -1;
	const closeType = openType.replace(/_open$/, "_close");
	let depth = 1;
	for (let index = openIndex + 1; index < tokens.length; index++) {
		if (tokens[index].type === openType) depth++;
		else if (tokens[index].type === closeType && --depth === 0) return index;
	}
	return -1;
}

export function rescueOrphanDelimiters(Ctor: TokenCtor, tokens: MdToken[]): MdToken[] {
	let current = collapseSameDelimiterAdjacentPairs(Ctor, tokens);
	let changed = true;
	while (changed) {
		changed = false;
		const next: MdToken[] = [];
		for (let index = 0; index < current.length; ) {
			const openText = current[index];
			const spec = openText.type === "text" && openText.content.length > 0 ? SPECS.find((s) => openText.content.endsWith(s.delimiter)) : undefined;
			const innerOpen = current[index + 1];
			// Only when markdown-it clearly parsed a different inner mark and left the outer delimiter as text.
			if (spec && innerOpen && OPEN_TYPES.has(innerOpen.type) && !spec.marks.some((mark) => `${mark}_open` === innerOpen.type)) {
				const closeIndex = findMatchingCloseIndex(current, index + 1);
				const closeText = closeIndex >= 0 ? current[closeIndex + 1] : undefined;
				if (closeText && closeText.type === "text" && closeText.content.startsWith(spec.delimiter)) {
					const n = spec.delimiter.length;
					const leadingText = openText.content.slice(0, -n);
					if (leadingText.length > 0) next.push(cloneTextToken(Ctor, openText, leadingText));
					for (const mark of spec.marks) next.push(createMarkToken(Ctor, openText, mark, 1, spec.delimiter));
					for (let k = index + 1; k <= closeIndex; k++) next.push(current[k]);
					for (const mark of [...spec.marks].reverse()) next.push(createMarkToken(Ctor, closeText, mark, -1, spec.delimiter));
					const trailingText = closeText.content.slice(n);
					if (trailingText.length > 0) next.push(cloneTextToken(Ctor, closeText, trailingText));
					index = closeIndex + 2;
					changed = true;
					continue;
				}
			}
			next.push(current[index]);
			index++;
		}
		if (changed) current = collapseSameDelimiterAdjacentPairs(Ctor, next);
	}
	return current;
}

// ---- fallbackEmphasis

/** Nyoze's `INLINE_PATTERN_WITH_EMPHASIS_REGEX` without its ruby (1, 2, 3), tate-chu-yoko (4), highlight (5) and underline (10) branches. */
const FALLBACK_SOURCE =
	"\\*\\*\\*([^ *\\n][^*\\n]*[^ *\\n]|[^ *\\n])\\*\\*\\*|\\*\\*([^ *\\n][^*\\n]*[^ *\\n]|[^ *\\n])\\*\\*|(?<!\\*)\\*([^ *\\n][^*\\n]*[^ *\\n]|[^ *\\n])\\*(?!\\*)|~~([^ ~\\n][^~\\n]*[^ ~\\n]|[^ ~\\n])~~";
/** the group that matched -> the width of the delimiter and the marks */
const FALLBACK_BRANCHES: ReadonlyArray<readonly [number, number, readonly Mark[]]> = [
	[1, 3, ["strong", "em"]],
	[2, 2, ["strong"]],
	[3, 1, ["em"]],
	[4, 2, ["s"]],
];
function htmlTagName(content: string): { name: string; kind: "open" | "close" | "single" } | null {
	const match = /^<(\/?)([A-Za-z][A-Za-z0-9-]*)\b[^>]*?(\/?)>$/.exec(content.trim());
	if (!match) return null;
	const name = match[2].toLowerCase();
	if (match[1]) return { name, kind: "close" };
	const voidTag = /^(?:br|hr|img|input|wbr|area|base|col|embed|link|meta|source|track)$/.test(name);
	return { name, kind: match[3] || voidTag ? "single" : "open" };
}

/** The end (exclusive) of the inline HTML element that opens at `start` (an `html_inline` token): its closing tag's token, or the token itself when it does not open one. */
function atomEnd(tokens: MdToken[], start: number): number {
	const first = htmlTagName(tokens[start].content);
	if (!first || first.kind !== "open") return start + 1;
	let depth = 1;
	for (let k = start + 1; k < tokens.length; k++) {
		if (tokens[k].type !== "html_inline") continue;
		const tag = htmlTagName(tokens[k].content);
		if (!tag || tag.name !== first.name) continue;
		if (tag.kind === "open") depth++;
		else if (tag.kind === "close" && --depth === 0) return pureBetween(tokens, start, k) ? k + 1 : start + 1;
	}
	return start + 1;
}
/** Only text and inline HTML are between the two tags: an element with a mark of markdown-it's own half inside it (`<mark>**「x」<strong>です</mark>と</strong>`) is not one element. */
function pureBetween(tokens: MdToken[], open: number, close: number): boolean {
	for (let k = open + 1; k < close; k++) if (tokens[k].type !== "text" && tokens[k].type !== "html_inline") return false;
	return true;
}

/**
 * Inline HTML elements (any `html_inline` with what is inside it: the Ruby and tate-chu-yoko the Markdown step made, its highlight, and the HTML the writer typed) are one private character
 * each in the text around them, as they are in the text Nyoze reads (its Ruby is read inside the same text): `**「｜漢字《かんじ》」**です` is one text for the rescue and the regex.
 * A highlight (`<mark>…</mark>`) has its inside read first (the same rescue and regex), and is then one character: Nyoze reads inside `==…==` the same way, and a span of emphasis
 * cannot start inside a highlight and end outside it. `atoms` has each element's tokens, in order.
 */
function mergeAtoms(Ctor: TokenCtor, tokens: MdToken[], placeholder: string): { merged: MdToken[]; atoms: MdToken[][] } {
	const merged: MdToken[] = [];
	const atoms: MdToken[][] = [];
	let base: MdToken | null = null;
	let text = "";
	const flush = (): void => {
		if (base) merged.push(text === base.content ? base : cloneTextToken(Ctor, base, text));
		base = null;
		text = "";
	};
	for (let i = 0; i < tokens.length; ) {
		const token = tokens[i];
		if (token.type === "text") {
			if (!base) base = token;
			text += token.content;
			i++;
		} else if (token.type === "html_inline") {
			const end = atomEnd(tokens, i);
			if (!base) base = token;
			text += placeholder;
			atoms.push(rescueInsideHighlight(Ctor, tokens, i, end, placeholder));
			i = end;
		} else {
			flush();
			merged.push(token);
			i++;
		}
	}
	flush();
	return { merged, atoms };
}
/** The tokens of the element at [start, end): for a highlight (`<mark>` … `</mark>`), the tokens inside it go through the rescue and the regex first. */
function rescueInsideHighlight(Ctor: TokenCtor, tokens: MdToken[], start: number, end: number, placeholder: string): MdToken[] {
	const group = tokens.slice(start, end);
	const open = htmlTagName(group[0].content);
	if (group.length < 3 || !open || open.kind !== "open" || open.name !== "mark") return group;
	const inner = group.slice(1, -1);
	return hasDelimiterText(inner) ? [group[0], ...rescueTokens(Ctor, inner, placeholder), group[group.length - 1]] : group;
}

/** The rescue and the regex on a list of inline tokens, the inline HTML elements being one character each. */
function rescueTokens(Ctor: TokenCtor, tokens: MdToken[], placeholder: string): MdToken[] {
	const { merged, atoms } = mergeAtoms(Ctor, tokens, placeholder);
	return restoreAtoms(Ctor, fallbackEmphasis(Ctor, rescueOrphanDelimiters(Ctor, merged)), placeholder, atoms);
}

/** The elements back where their private characters are (in order: the rescue and the regex keep the order of the text). */
function restoreAtoms(Ctor: TokenCtor, tokens: MdToken[], placeholder: string, atoms: MdToken[][]): MdToken[] {
	const out: MdToken[] = [];
	let next = 0;
	for (const token of tokens) {
		if (token.type !== "text" || !token.content.includes(placeholder)) {
			out.push(token);
			continue;
		}
		const pieces = token.content.split(placeholder);
		pieces.forEach((piece, k) => {
			if (piece.length > 0) out.push(piece === token.content ? token : cloneTextToken(Ctor, token, piece));
			if (k < pieces.length - 1) out.push(...(atoms[next++] ?? []));
		});
	}
	return out;
}

/** Nyoze's `addTextWithAozora` for one text token: the regex's marks, and the same again inside each match. */
function fallbackEmphasisText(Ctor: TokenCtor, token: MdToken, out: MdToken[]): void {
	const text = token.content;
	if (!/[*~]/.test(text)) {
		out.push(token);
		return;
	}
	const regex = new RegExp(FALLBACK_SOURCE, "g");
	let last = 0;
	let match: RegExpExecArray | null;
	while ((match = regex.exec(text))) {
		const branch = FALLBACK_BRANCHES.find(([group]) => match?.[group] !== undefined);
		if (!branch) continue;
		const [, width, marks] = branch;
		const start = match.index;
		const end = start + match[0].length;
		if (start > last) out.push(cloneTextToken(Ctor, token, text.slice(last, start)));
		const delimiter = text.slice(start, start + width);
		for (const mark of marks) out.push(createMarkToken(Ctor, token, mark, 1, delimiter));
		fallbackEmphasisText(Ctor, cloneTextToken(Ctor, token, text.slice(start + width, end - width)), out);
		for (const mark of [...marks].reverse()) out.push(createMarkToken(Ctor, token, mark, -1, delimiter));
		last = end;
	}
	if (last === 0) out.push(token);
	else if (last < text.length) out.push(cloneTextToken(Ctor, token, text.slice(last)));
}

/** The fallback on the text tokens among `tokens` (code, links, images, breaks and the marks are not text). */
function fallbackEmphasis(Ctor: TokenCtor, tokens: MdToken[]): MdToken[] {
	const out: MdToken[] = [];
	for (const token of tokens) {
		if (token.type === "text") fallbackEmphasisText(Ctor, token, out);
		else out.push(token);
	}
	return out;
}

// ---- the plugin

const hasDelimiterText = (tokens: MdToken[]): boolean => tokens.some((child) => child.type === "text" && /[*~]/.test(child.content));

export function emphasisRescuePlugin(md: MdWithCoreRuler): void {
	// the masks of one parse (a parse is one `render` call: one line or one block)
	let masks: Masks | null = null;
	md.core.ruler.before("text_join", "tategaki_escaped_star_mask", (state) => {
		masks = { restore: new Map() };
		maskTokens(state.tokens, new Map(), state.src, masks);
	});
	md.core.ruler.after("text_join", "tategaki_emphasis_rescue", (state) => {
		const used = masks ?? { restore: new Map<string, string>() };
		masks = null;
		// (the file and the masks do not change while the rule runs: the private character is chosen once, not for each inline token: a list or a quote is one parse of many tokens)
		let chosen: string | null | undefined;
		for (const token of state.tokens) {
			if (token.type !== "inline" || !token.children || !hasDelimiterText(token.children)) continue;
			if (chosen === undefined) chosen = choosePlaceholder(state.src, new Set(used.restore.keys()));
			const placeholder = chosen;
			if (placeholder === null) {
				// (no private character is free: the elements stay what they are for the rescue, as markdown-it has them)
				token.children = fallbackEmphasis(state.Token, rescueOrphanDelimiters(state.Token, token.children));
				continue;
			}
			token.children = rescueTokens(state.Token, token.children, placeholder);
		}
		if (used.restore.size > 0) unmaskTokens(state.tokens, used, new RegExp(`[${[...used.restore.keys()].join("")}]`, "g"));
	});
}
