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
 * 1.5.0 A4 (D-A4-4): the legacy writing mode (what was the writing and reading mode until 1.4.x) is used while the setting "use the legacy writing mode" is on. Where the writing mode cannot run
 * (the feature detection says no), the legacy writing mode is used whatever the setting says: it is where an entry falls back to.
 */
export function canOpenLegacyWritingMode(legacyEnabled: boolean, capabilities: PmModeCapabilities): boolean {
	return legacyEnabled || !capabilities.available;
}
/**
 * 1.5.0 A4 (D-A4-4): the mode an entry opens for a saved or asked-for preference. The page viewer ("reading") is kept. The writing mode ("pm") goes to the legacy writing mode ("edit") where it cannot run;
 * the legacy writing mode ("edit", and the retired "preview") goes to the writing mode where it may not be used (the setting is off). The saved preference itself is not changed.
 */
export function resolvePmModePreference<T extends ViewModePreference>(mode: T, legacyEnabled: boolean, capabilities: PmModeCapabilities): "pm" | "edit" | "reading" {
	if (mode === "reading") return "reading";
	if (mode === "pm") return canOpenPmMode(capabilities) ? "pm" : "edit";
	return canOpenLegacyWritingMode(legacyEnabled, capabilities) ? "edit" : "pm";
}
