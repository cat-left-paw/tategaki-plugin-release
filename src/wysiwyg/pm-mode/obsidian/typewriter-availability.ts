// Moved from src/wysiwyg/sot/sot-typewriter-availability.ts in 1.6.0 S2 (names and import paths only: SoT dropped from the exports).
/**
 * SoT の Typewriter 系機能（scroll / 編集ブロック / 現在行 / 非フォーカス減光）が
 * 「現在のモード状態で利用可能か」を判定する pure helper。
 *
 * 保存値（`sotTypewriterMode` など）は壊さず、UI 上の実効状態のみを扱う。
 * source mode / plain text view / 段落プレーン編集中は一時的に利用不可とする。
 */

export type TypewriterUnavailableReason =
	| "source-mode"
	| "plain-text-view"
	| "plain-edit";

export type TypewriterAvailability = {
	available: boolean;
	reason: TypewriterUnavailableReason | null;
};

export type ResolveTypewriterAvailabilityParams = {
	sourceModeEnabled: boolean;
	plainTextViewEnabled: boolean;
	plainEditActive: boolean;
};

export function resolveTypewriterAvailability(
	params: ResolveTypewriterAvailabilityParams,
): TypewriterAvailability {
	if (params.plainEditActive) {
		return { available: false, reason: "plain-edit" };
	}
	if (params.sourceModeEnabled) {
		return { available: false, reason: "source-mode" };
	}
	if (params.plainTextViewEnabled) {
		return { available: false, reason: "plain-text-view" };
	}
	return { available: true, reason: null };
}
