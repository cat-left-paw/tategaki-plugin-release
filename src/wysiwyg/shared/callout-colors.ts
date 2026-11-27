// 1.5.0 A5 (D-A5-18). New; not in Nyoze. The form of Obsidian's callout colours. Obsidian 1.15 (and the themes made for it) defines `--callout-*` as colours (`var(--color-blue)`, `#9e9e9e`); the versions before it, and the
// themes that follow them, define them as the three numbers of an RGB colour (`8, 109, 221`) that the rules put in `rgb()` / `rgba()`. The stylesheet takes the colours as they are (`--tategaki-callout-accent: var(--callout-color)`); for the
// second form the display's host gets a mark and the stylesheet puts the numbers in `rgb()`. The form is read from the body's computed `--callout-default`, when the display is mounted and when its settings change.

/** The attribute of the display's host that says the callout colours are RGB numbers (the stylesheet reads it). */
export const CALLOUT_CHANNELS_ATTRIBUTE = "data-tategaki-callout-channels";

/** Whether a computed value of a callout colour variable is the three numbers of an RGB colour (`8, 109, 221`, or with spaces only). */
export function isCalloutChannelList(value: string): boolean {
	return /^\s*\d+(\.\d+)?\s*(,\s*|\s+)\d+(\.\d+)?\s*(,\s*|\s+)\d+(\.\d+)?\s*$/.test(value);
}

/** Puts the mark on `host`, or takes it away, by the form of the `--callout-default` the body has now. Whether the mark is on. */
export function markCalloutColorForm(host: HTMLElement): boolean {
	const doc = host.ownerDocument, win = doc.defaultView;
	const channels = !!win && !!doc.body && isCalloutChannelList(win.getComputedStyle(doc.body).getPropertyValue("--callout-default"));
	if (channels) host.setAttribute(CALLOUT_CHANNELS_ATTRIBUTE, ""); else host.removeAttribute(CALLOUT_CHANNELS_ATTRIBUTE);
	return channels;
}
