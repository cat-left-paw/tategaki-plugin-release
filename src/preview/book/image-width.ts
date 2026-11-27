/**
 * The size an image asks for (`![[x.png|200]]`, `![[x.png|200x100]]`): `book-markdown.ts` writes the first number as `data-tategaki-width` (px). As in the
 * writing modes (`pm-mode/obsidian/parts.ts` `renderImage`: max-width and max-height both N px), it is an upper limit on the image's physical width AND
 * height, the same in both writing modes; the frame's own limits (`--tategaki-book-image-inline / -block`) still hold, and the aspect ratio stays. A small
 * image is not enlarged. The value goes to the element as a custom property (`setCssProps`), not as a style. (The writing modes read only `|N`: for
 * `|NxM` they set no limit at all; the book uses N.)
 */

export const IMAGE_WIDTH_ATTR = "data-tategaki-width";
export const IMAGE_WIDTH_VAR = "--tategaki-book-image-width";
/** A width beyond this is not a width somebody wrote on purpose. */
export const IMAGE_WIDTH_MAX_PX = 100_000;

/** A positive whole number of px from the attribute text; null for anything else (empty, 0, negative, a fraction, text, a size like `200x100`). */
export function parseImageWidthPx(value: string | null | undefined): number | null {
	if (typeof value !== "string") return null;
	const text = value.trim();
	if (!/^\d{1,6}$/.test(text)) return null;
	const width = Number(text);
	return width >= 1 && width <= IMAGE_WIDTH_MAX_PX ? width : null;
}

/** Give each image under `nodes` (elements) that asks for a width its variable. Returns how many were set. */
export function applyImageWidths(nodes: readonly Node[]): number {
	let count = 0;
	for (const node of nodes) {
		if (node.nodeType !== 1) continue;
		const root = node as Element;
		const images: Element[] = root.matches("img") ? [root] : [];
		images.push(...Array.from(root.querySelectorAll("img")));
		for (const image of images) {
			const width = parseImageWidthPx(image.getAttribute(IMAGE_WIDTH_ATTR));
			if (width === null) continue;
			(image as HTMLElement).setCssProps({ [IMAGE_WIDTH_VAR]: `${width}px` });
			count += 1;
		}
	}
	return count;
}
