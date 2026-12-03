import type { ViewModePreference } from "../../../types/settings";
import type { PmModeCapabilities } from "./capabilities";

export const TATEGAKI_PM_VIEW_TYPE = "tategaki-pm-view";
/**
 * 1.5.0 A4 (D-A4-4): the writing mode (the new writing mode until 1.4.x) is decided by the environment alone (the feature detection). There is no setting to turn it on any more.
 */
export function canOpenPmMode(capabilities: PmModeCapabilities): boolean {
	return capabilities.available;
}
/**
 * 1.5.0 A4 (D-A4-4), 1.6.0 S1 (D-S1-5): the mode an entry opens for a saved or asked-for preference. The page viewer ("reading") is kept. The writing mode ("pm") goes to the page viewer where it cannot run.
 * The saved preference itself is not changed.
 */
export function resolvePmModePreference(mode: ViewModePreference, capabilities: PmModeCapabilities): "pm" | "reading" {
	return mode === "pm" && canOpenPmMode(capabilities) ? "pm" : "reading";
}
