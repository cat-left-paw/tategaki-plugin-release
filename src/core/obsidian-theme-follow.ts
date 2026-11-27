import type { CommonSettings, TategakiV2Settings } from "../types/settings";

/**
 * 1.5.0 A0: the theme "Obsidian base" (`activeTheme === "obsidian-base"`) follows Obsidian's own theme and its light/dark.
 * The plugin takes the values from Obsidian's CSS when the theme is chosen (`loadTheme`, the "reapply" button); this follows Obsidian when it changes them afterwards.
 *
 * Nothing of Obsidian runs here (only its types are named), so the tests load it as it is: the calculation (D-A0-2, D-A0-3) is pure, and the follower (D-A0-1) gets its clock, its
 * reading of Obsidian and its way of writing settings from the plugin.
 */

/**
 * The `common` settings that "Obsidian base" takes from Obsidian by copying, and so the only ones a follow changes (D-A0-2): the colors. (A0b: the fonts are references to Obsidian's own
 * (`theme-apply.ts`), which CSS resolves, so nothing copies or follows them; the font size and the line height are the user's.)
 */
export const OBSIDIAN_BASE_FOLLOW_KEYS = [
	"textColor",
	"backgroundColor",
	"pageBackgroundColor",
	"accentColor",
	"headingTextColor",
] as const;
export type ObsidianBaseFollowKey = (typeof OBSIDIAN_BASE_FOLLOW_KEYS)[number];
export type ObsidianBaseValues = Pick<CommonSettings, ObsidianBaseFollowKey>;

/** What is read from Obsidian's CSS, as it is read (a failed reading is an empty text). The heading's is the computed color of an `h1` in the editor. */
export interface ObsidianBaseReading {
	textNormal: string;
	backgroundPrimary: string;
	backgroundSecondary: string;
	textAccent: string;
	headingColor: string;
}

/** The values the reapply writes when a reading fails (the same fallbacks as before the follow existed). */
const FALLBACK = { textColor: "#2e2e2e", backgroundColor: "#ffffff", pageBackgroundColor: "#f5f5f5", accentColor: "#1e90ff" } as const;

/**
 * The settings values for a reading of Obsidian (the reapply and the follow use this one): the fallbacks for a reading that failed, and a heading that is as the text is (the same color)
 * is "" (the plugin takes "" for "as the text").
 */
export function deriveObsidianBaseValues(reading: ObsidianBaseReading): ObsidianBaseValues {
	const textColor = reading.textNormal || FALLBACK.textColor;
	return {
		textColor,
		backgroundColor: reading.backgroundPrimary || FALLBACK.backgroundColor,
		pageBackgroundColor: reading.backgroundSecondary || FALLBACK.pageBackgroundColor,
		accentColor: reading.textAccent || FALLBACK.accentColor,
		headingTextColor: reading.headingColor === textColor ? "" : reading.headingColor,
	};
}

/** Only the theme "Obsidian base" follows Obsidian: any other theme (a preset of the user's, the plugin's own) keeps the values it was given. */
export function followsObsidianTheme(settings: Pick<TategakiV2Settings, "activeTheme">): boolean {
	return settings.activeTheme === "obsidian-base";
}

/**
 * D-A0-2, D-A0-3, A0b 7.2: what a follow writes. `null` when nothing is to be written: the theme is not "Obsidian base", there is no baseline yet, or no field is both in step and different.
 *
 * `baseline` is what Obsidian had when the follow (or the reapply) last looked. A field of `common` that is not what the baseline has was changed by the user by hand (the settings panel writes
 * `common` directly and leaves the theme "Obsidian base"), and is left alone. A field that still is what the baseline has follows: it is written when Obsidian's value now is another.
 * The patch holds only those fields: the others, `fontSize`, `lineHeight` and the rest of `common` are not named.
 */
export function planObsidianBaseFollow(settings: Pick<TategakiV2Settings, "activeTheme" | "common">, baseline: ObsidianBaseValues | null, fresh: ObsidianBaseValues): Partial<ObsidianBaseValues> | null {
	if (!followsObsidianTheme(settings) || !baseline) return null;
	const patch: Partial<ObsidianBaseValues> = {};
	let changed = false;
	for (const key of OBSIDIAN_BASE_FOLLOW_KEYS) {
		if (settings.common[key] === baseline[key] && settings.common[key] !== fresh[key]) { patch[key] = fresh[key]; changed = true; }
	}
	return changed ? patch : null;
}

/** D-A0-1: `css-change` comes several times for one change of theme (the theme, its mode, a snippet), so the work is done once, this long after the last one. */
export const THEME_FOLLOW_DELAY_MS = 200;

export interface ObsidianThemeFollowerHost {
	/** The plugin's window timer (`window.setTimeout`), and the one that stops it. */
	setTimeout(callback: () => void, ms: number): number;
	clearTimeout(id: number): void;
	/** Obsidian's values now (the main window's, D-A0-4). */
	read(): ObsidianBaseValues;
	/** The plugin's settings as they are now (read again for every run). */
	settings(): Pick<TategakiV2Settings, "activeTheme" | "common">;
	/** Write the patch the way a change of settings is written: one save, every open view told. */
	apply(patch: Partial<ObsidianBaseValues>): Promise<void>;
	/** A run that failed (the next `css-change` runs again). */
	onError?(error: unknown): void;
}

/**
 * `schedule()` is called for every `css-change`; the follow runs `THEME_FOLLOW_DELAY_MS` after the last call. A run reads Obsidian, plans, and writes only when the plan says so. A call that comes
 * while a write is going on is run after it (no two writes at once). `dispose()` stops the waiting timer and everything after it (the plugin unloads).
 *
 * The baseline (A0b 7.2) is what Obsidian had at the last look: `rebase()` takes it (the plugin calls it when the layout is ready, and after a theme is applied; it only reads), a run that wrote
 * (or had nothing to write) takes the new reading. A write that failed leaves it as it was, so the next run tries again. A run with no baseline writes nothing and takes the reading.
 */
export class ObsidianThemeFollower {
	private baseline: ObsidianBaseValues | null = null;
	private timer: number | null = null;
	private running = false;
	private again = false;
	private disposed = false;

	constructor(private readonly host: ObsidianThemeFollowerHost) {}

	isDisposed(): boolean { return this.disposed; }

	/** Take Obsidian's values as the baseline (the given ones, or a reading now). Writes nothing. */
	rebase(values?: ObsidianBaseValues): void {
		try { this.baseline = values ? { ...values } : this.host.read(); } catch (error) { this.host.onError?.(error); }
	}

	schedule(): void {
		if (this.disposed) return;
		if (this.timer !== null) this.host.clearTimeout(this.timer);
		this.timer = this.host.setTimeout(() => { this.timer = null; void this.run(); }, THEME_FOLLOW_DELAY_MS);
	}

	dispose(): void {
		this.disposed = true;
		if (this.timer !== null) { this.host.clearTimeout(this.timer); this.timer = null; }
	}

	private async run(): Promise<void> {
		if (this.disposed) return;
		if (this.running) { this.again = true; return; }
		this.running = true;
		try {
			do {
				this.again = false;
				const settings = this.host.settings();
				// (another theme: Obsidian is not even read)
				if (!followsObsidianTheme(settings)) break;
				const fresh = this.host.read();
				const patch = planObsidianBaseFollow(settings, this.baseline, fresh);
				if (patch) await this.host.apply(patch);
				this.baseline = fresh;
			} while (this.again && !this.disposed);
		} catch (error) {
			this.host.onError?.(error);
		} finally {
			this.running = false;
		}
	}
}
