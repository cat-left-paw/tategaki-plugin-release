// Moved from src/wysiwyg/sot/sot-typewriter-suppression.ts in 1.6.0 S2 (names and import paths only: SoT dropped from the exports).
export const TYPEWRITER_NAVIGATION_KEYS = [
	"Home",
	"End",
	"PageUp",
	"PageDown",
] as const;

export interface TypewriterSuppressionState {
	suppressAfterNavigation: boolean;
	suppressAfterJumpOrCollapse: boolean;
	isPointerSelecting: boolean;
	autoScrollSelecting: boolean;
	isScrolling: boolean;
	hasPendingScrollSettle: boolean;
	hasPendingNavigationCommit: boolean;
	isFastScrollActive: boolean;
	isOutlineJumpInProgress: boolean;
}

export interface TypewriterSuppressionDecision {
	suppress: boolean;
	consumeNavigationSuppression: boolean;
	consumeJumpOrCollapseSuppression: boolean;
}

export function isTypewriterSuppressedNavigationKey(
	key: string,
): key is (typeof TYPEWRITER_NAVIGATION_KEYS)[number] {
	return (TYPEWRITER_NAVIGATION_KEYS as readonly string[]).includes(key);
}

export function resolveTypewriterSuppressionDecision(
	state: TypewriterSuppressionState,
): TypewriterSuppressionDecision {
	const suppress =
		state.suppressAfterNavigation ||
		state.suppressAfterJumpOrCollapse ||
		state.isPointerSelecting ||
		state.autoScrollSelecting ||
		state.isScrolling ||
		state.hasPendingScrollSettle ||
		state.hasPendingNavigationCommit ||
		state.isFastScrollActive ||
		state.isOutlineJumpInProgress;
	return {
		suppress,
		consumeNavigationSuppression:
			state.suppressAfterNavigation && !state.hasPendingNavigationCommit,
		consumeJumpOrCollapseSuppression: state.suppressAfterJumpOrCollapse,
	};
}
