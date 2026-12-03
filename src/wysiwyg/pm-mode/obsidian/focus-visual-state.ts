// Moved from src/wysiwyg/sot/sot-focus-visual-state.ts in 1.6.0 S2 (names and import paths only: SoT dropped from the exports).
import {
	resolveFocusBlockAtSelectionHead,
	type FocusBlockResolution,
	type FocusBlockResolverState,
} from "../source/focus-block-resolver";

export type FocusVisualSelection = {
	anchor: number;
	head: number;
};

export type FocusVisualInactiveReason =
	| "visual-focus-disabled"
	| "source-mode"
	| "plain-text-view"
	| "ce-ime"
	| "selection-range"
	| "missing-selection"
	| "missing-block";

export type FocusVisualState = {
	active: boolean;
	reason: FocusVisualInactiveReason | null;
	block: FocusBlockResolution | null;
	focusLineStart: number | null;
	focusLineEnd: number | null;
	currentLineIndex: number | null;
	blockHighlightEnabled: boolean;
	currentLineHighlightEnabled: boolean;
	nonFocusDimEnabled: boolean;
};

export type ResolveFocusVisualStateParams = {
	sourceModeEnabled: boolean;
	plainTextViewEnabled: boolean;
	ceImeMode: boolean;
	suppressCurrentLineHighlight?: boolean;
	blockHighlightEnabled?: boolean;
	currentLineHighlightEnabled?: boolean;
	nonFocusDimEnabled?: boolean;
	selection: FocusVisualSelection | null;
	findLineIndex: (offset: number) => number | null;
	blockResolverState: FocusBlockResolverState;
};

export function createInactiveFocusVisualState(
	reason: FocusVisualInactiveReason,
): FocusVisualState {
	return {
		active: false,
		reason,
		block: null,
		focusLineStart: null,
		focusLineEnd: null,
		currentLineIndex: null,
		blockHighlightEnabled: false,
		currentLineHighlightEnabled: false,
		nonFocusDimEnabled: false,
	};
}

export function resolveFocusVisualState(
	params: ResolveFocusVisualStateParams,
): FocusVisualState {
	const blockHighlightEnabled = params.blockHighlightEnabled !== false;
	const currentLineHighlightEnabled =
		params.currentLineHighlightEnabled !== false;
	const nonFocusDimEnabled = params.nonFocusDimEnabled !== false;
	if (
		!blockHighlightEnabled &&
		!currentLineHighlightEnabled &&
		!nonFocusDimEnabled
	) {
		return createInactiveFocusVisualState("visual-focus-disabled");
	}
	if (params.sourceModeEnabled) {
		return createInactiveFocusVisualState("source-mode");
	}
	if (params.plainTextViewEnabled) {
		return createInactiveFocusVisualState("plain-text-view");
	}
	if (params.ceImeMode) {
		return createInactiveFocusVisualState("ce-ime");
	}
	if (!params.selection) {
		return createInactiveFocusVisualState("missing-selection");
	}
	if (params.selection.anchor !== params.selection.head) {
		return createInactiveFocusVisualState("selection-range");
	}

	const block = resolveFocusBlockAtSelectionHead({
		selectionHead: params.selection.head,
		findLineIndex: params.findLineIndex,
		state: params.blockResolverState,
	});
	if (!block) {
		return createInactiveFocusVisualState("missing-block");
	}

	const focusLineStart =
		block.kind === "paragraph" ? block.lineIndex : block.blockStartLine;
	const focusLineEnd =
		block.kind === "paragraph" ? block.lineIndex : block.blockEndLine;
	const currentLineIndex =
		!currentLineHighlightEnabled || params.suppressCurrentLineHighlight
		? null
		: block.lineIndex;

	return {
		active: true,
		reason: null,
		block,
		focusLineStart,
		focusLineEnd,
		currentLineIndex,
		blockHighlightEnabled,
		currentLineHighlightEnabled,
		nonFocusDimEnabled,
	};
}

export function isFocusVisualLineInBlock(
	state: FocusVisualState,
	lineIndex: number | null | undefined,
): boolean {
	if (!state.active) return false;
	if (typeof lineIndex !== "number" || !Number.isInteger(lineIndex)) return false;
	if (state.focusLineStart === null || state.focusLineEnd === null) return false;
	return lineIndex >= state.focusLineStart && lineIndex <= state.focusLineEnd;
}

export function isFocusVisualCurrentLine(
	state: FocusVisualState,
	lineIndex: number | null | undefined,
): boolean {
	if (!state.active) return false;
	if (typeof lineIndex !== "number" || !Number.isInteger(lineIndex)) return false;
	return state.currentLineIndex === lineIndex;
}
