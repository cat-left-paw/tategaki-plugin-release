// New for 1.5.0 A3d (D-A3d-3). Where a link of the display goes: the `data-href` of a link's text (`.tategaki-md-link`) or of an `a` that Obsidian drew in a part. Pure: a string in, what to open out.
// An address with a scheme (`scheme://`), `mailto:` and `tel:` go to the system (as the legacy writing mode's `openHref`); anything else is a link text for Obsidian's own `openLinkText` (a note, a heading, a block).
// A Markdown link's destination keeps its `%XX` as written (`[a](my%20note.md)`): that is decoded for Obsidian, which looks the note up by its name; where it cannot be decoded the text is used as it is.

export type LinkTarget = { readonly kind: "external"; readonly url: string } | { readonly kind: "internal"; readonly linktext: string };

/** The address that is not a note: a scheme with `//`, `mailto:` and `tel:` (the legacy writing mode's rule). */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|tel:)/i;

export function resolveLinkTarget(raw: string): LinkTarget | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	if (EXTERNAL.test(trimmed)) return { kind: "external", url: trimmed };
	if (/%[0-9a-f]{2}/i.test(trimmed)) {
		try { return { kind: "internal", linktext: decodeURI(trimmed) }; } catch { return { kind: "internal", linktext: trimmed }; }
	}
	return { kind: "internal", linktext: trimmed };
}
