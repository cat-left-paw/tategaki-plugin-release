import type { CommonSettings, ThemePreset, TategakiV2Settings } from "../types/settings";

/**
 * 1.5.0 A0b: what applying a theme writes into `common`. Pure (Obsidian is not named), so the tests load it as it is.
 *
 * A theme keeps colors and typography together (the saved shape is unchanged). Applying one is decided by the setting `themeAppliesTypography`:
 * ON writes both, OFF writes the colors only (the typography of the settings stays, and what the theme saved is kept for later), and the button "apply the typography" writes the typography only.
 * "Obsidian base" has nothing saved: it reads colors from Obsidian, and (ON) points the fonts at Obsidian's own by a CSS reference, so it needs no copying and no following for them.
 */

/** The body font "as Obsidian's": the reference is kept in `common.fontFamily` as it is, and every view puts it into `--tategaki-font-family`, where CSS resolves it. */
export const OBSIDIAN_BODY_FONT = "var(--font-text)";
/**
 * The heading font "as Obsidian's", kept in `common.headingFontFamily`. The setting is one value for all levels, so a view that knows this value (`usesObsidianHeadingFont`, `HEADING_FONT_OBSIDIAN_CLASS`) gives
 * each level its own variable (h2 gets h2's font, not h1's); a view that does not know it puts the value into `--tategaki-heading-font-family` as it is, and every level gets h1's font (Obsidian's `--h1-font`
 * is `inherit`, the body font, unless the theme says otherwise), which is a fair fallback. Where Obsidian has no such variable the CSS falls back to the body font.
 */
export const OBSIDIAN_HEADING_FONT = "var(--h1-font)";
export const HEADING_LEVELS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];

/** The `common` keys a theme's colors write, and the ones its typography writes (A0b spec 3.1). `paragraphSpacing` is saved with a theme but nothing applies it, as before. */
export const THEME_COLOR_KEYS = ["textColor", "backgroundColor", "pageBackgroundColor", "accentColor", "headingTextColor"] as const;
export const THEME_TYPOGRAPHY_KEYS = [
	"fontFamily", "fontSize", "lineHeight", "letterSpacing", "rubySize", "headingFontFamily", "headingMarginAfter", "headingDividerLevels", "headingAlign", "headingSpacing",
] as const;

/** What a theme writes: both (the switch is ON), the colors only (OFF), or the typography only (the button). */
export type ThemeApplyScope = "all" | "colors" | "typography";

/** The patch for applying a saved theme. Typography the theme did not save (older themes) keeps what `current` has, as before; a missing heading font or heading color is "" (as the body). */
export function planThemeApply(theme: ThemePreset, scope: ThemeApplyScope, current: CommonSettings): Partial<CommonSettings> {
	const patch: Partial<CommonSettings> = {};
	if (scope !== "typography") {
		patch.textColor = theme.settings.colors.text;
		patch.backgroundColor = theme.settings.colors.background;
		patch.pageBackgroundColor = theme.settings.colors.pageBackground;
		patch.accentColor = theme.settings.colors.accent;
		patch.headingTextColor = theme.settings.colors?.headingText ?? "";
	}
	if (scope !== "colors" && theme.colorsOnly !== true) {
		patch.fontFamily = theme.settings.fontFamily;
		patch.fontSize = theme.settings.fontSize;
		patch.lineHeight = theme.settings.lineHeight;
		patch.letterSpacing = theme.settings.letterSpacing ?? current.letterSpacing;
		patch.rubySize = theme.settings.rubySize ?? current.rubySize;
		patch.headingFontFamily = theme.settings.headingFontFamily ?? "";
		patch.headingSpacing = theme.settings.spacing.headingSpacing;
		patch.headingMarginAfter = theme.settings.headingMarginAfter ?? current.headingMarginAfter;
		patch.headingDividerLevels = theme.settings.headingDividerLevels ?? current.headingDividerLevels;
		patch.headingAlign = theme.settings.headingAlign ?? current.headingAlign;
	}
	return patch;
}

/**
 * The patch for applying "Obsidian base": the colors read from Obsidian (always), and, with the typography switch ON, the two fonts as references. Nothing else of the typography is written
 * (the font size, the line height and the rest stay as they are: "Obsidian base" has none saved, and the old fixed 16 and 1.6 are gone).
 */
export function planObsidianBaseApply(colors: Pick<CommonSettings, (typeof THEME_COLOR_KEYS)[number]>, applyTypography: boolean): Partial<CommonSettings> {
	return applyTypography ? { ...colors, fontFamily: OBSIDIAN_BODY_FONT, headingFontFamily: OBSIDIAN_HEADING_FONT } : { ...colors };
}

/** The setting as a boolean (the data file of an older version has none: OFF). */
export function appliesTypography(settings: Pick<TategakiV2Settings, "themeAppliesTypography">): boolean {
	return settings.themeAppliesTypography === true;
}

/** The two font values as the plugin used to copy them out of Obsidian (before the references): the body's computed font, and the heading's unless it is the body's ("" for as the body). */
export interface ObsidianFontReading {
	/** The computed `font-family` of `var(--font-text)`, as read ("" when the reading failed). */
	bodyFont: string;
	/** The computed `font-family` of an `h1` in the editor. */
	headingFont: string;
}
export function deriveObsidianFontCopy(reading: ObsidianFontReading): { fontFamily: string; headingFontFamily: string } {
	const fontFamily = reading.bodyFont || "inherit";
	return { fontFamily, headingFontFamily: reading.headingFont === fontFamily ? "" : reading.headingFont };
}

/**
 * A0b spec 3.5: a user of "Obsidian base" has the fonts that were copied from Obsidian (the follow of A0 kept them copied). When they are still what Obsidian has now, they become references, so the
 * fonts follow Obsidian by themselves; when they are anything else (the user chose a font) they stay as they are. Another theme is not touched. A value that already is a reference is not
 * what is read from Obsidian, so a second run changes nothing.
 */
export function planObsidianFontMigration(settings: Pick<TategakiV2Settings, "activeTheme" | "common">, reading: ObsidianFontReading): Partial<CommonSettings> | null {
	if (settings.activeTheme !== "obsidian-base") return null;
	const copy = deriveObsidianFontCopy(reading), patch: Partial<CommonSettings> = {};
	if (settings.common.fontFamily === copy.fontFamily) patch.fontFamily = OBSIDIAN_BODY_FONT;
	if (settings.common.headingFontFamily !== "" && settings.common.headingFontFamily === copy.headingFontFamily) patch.headingFontFamily = OBSIDIAN_HEADING_FONT;
	return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * The name to show for a computed `font-family`: the first real family. Obsidian's own `--font-text` starts with placeholders (`'??'`, for the theme's font and the user's font when none is set),
 * which are skipped. Quotes are taken off. "" when there is none.
 */
export function firstRealFontName(computedFontFamily: string): string {
	for (const part of splitFontList(computedFontFamily)) {
		const name = part.trim().replace(/^["']|["']$/g, "").trim();
		if (name && !/^\?+$/.test(name)) return name;
	}
	return "";
}
function splitFontList(list: string): string[] {
	const parts: string[] = [];
	let current = "", quote = "";
	for (const ch of list) {
		if (quote) { current += ch; if (ch === quote) quote = ""; }
		else if (ch === '"' || ch === "'") { current += ch; quote = ch; }
		else if (ch === ",") { parts.push(current); current = ""; }
		else current += ch;
	}
	parts.push(current);
	return parts;
}

/**
 * The class a view puts on its root while the heading font is "as Obsidian's" (`OBSIDIAN_HEADING_FONT`): the rules for the heading lines (styles.css for the old writing mode, the stylesheet of the new
 * writing mode) then give each level its own variable, `font-family: var(--hN-font, <the body font>)`: h2 gets Obsidian's h2 font, and a level whose `--hN-font` is `inherit` (Obsidian's default) gets
 * the body font. (A custom property in between would not do: an `inherit` in it is taken as the CSS keyword for the custom property itself, and the level would fall back to h1's font.)
 */
export const HEADING_FONT_OBSIDIAN_CLASS = "tategaki-heading-font-obsidian";
export function usesObsidianHeadingFont(common: Pick<CommonSettings, "headingFontFamily">): boolean {
	return common.headingFontFamily === OBSIDIAN_HEADING_FONT;
}
