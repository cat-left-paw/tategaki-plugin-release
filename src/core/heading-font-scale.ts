export const DEFAULT_HEADING_FONT_SCALE = 100;
export const HEADING_FONT_SCALE_MIN = 50;
export const HEADING_FONT_SCALE_MAX = 200;
export const HEADING_FONT_SCALE_STEP = 5;

export function normalizeHeadingFontScale(value: unknown): number {
	if (typeof value !== "number" || !Number.isFinite(value) ||
		value < HEADING_FONT_SCALE_MIN || value > HEADING_FONT_SCALE_MAX) {
		return DEFAULT_HEADING_FONT_SCALE;
	}
	return Math.round(value / HEADING_FONT_SCALE_STEP) * HEADING_FONT_SCALE_STEP;
}

export function headingFontScaleToRatio(value: unknown): number {
	return normalizeHeadingFontScale(value) / 100;
}
