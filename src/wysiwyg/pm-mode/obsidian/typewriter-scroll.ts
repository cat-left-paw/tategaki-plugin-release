// Moved from src/wysiwyg/sot/sot-typewriter-scroll.ts in 1.6.0 S2 (names and import paths only: SoT dropped from the exports).
export type TypewriterWritingMode =
	| "vertical-rl"
	| "vertical-lr"
	| "horizontal-tb";

export type TypewriterScrollAxis = "x" | "y";

export type TypewriterFollowBand = {
	target: number;
	bandStart: number;
	bandEnd: number;
};

export type TypewriterRectLike = {
	left: number;
	top: number;
	width: number;
	height: number;
};

export type TypewriterScrollPlan = TypewriterFollowBand & {
	caretMainAxisPosition: number;
	scrollDelta: number;
	scrollAxis: TypewriterScrollAxis;
};

export function resolveTypewriterTarget(
	viewportExtent: number,
	writingMode: TypewriterWritingMode,
	offsetRatio: number,
): number {
	const extent = normalizeViewportExtent(viewportExtent);
	if (extent <= 0) {
		return 0;
	}
	const center = extent / 2;
	const direction = resolveSoTTypewriterMainAxisDirection(writingMode);
	return clampToExtent(center + extent * offsetRatio * direction, extent);
}

export function resolveTypewriterFollowBand(
	viewportExtent: number,
	target: number,
	followBandRatio: number,
): TypewriterFollowBand {
	const extent = normalizeViewportExtent(viewportExtent);
	if (extent <= 0) {
		return {
			target: 0,
			bandStart: 0,
			bandEnd: 0,
		};
	}
	const safeTarget = clampToExtent(target, extent);
	const bandWidth = clampBandWidth(extent * followBandRatio, extent);
	const halfBand = bandWidth / 2;
	return {
		target: safeTarget,
		bandStart: clampToExtent(safeTarget - halfBand, extent),
		bandEnd: clampToExtent(safeTarget + halfBand, extent),
	};
}

export function isTypewriterCaretWithinBand(
	caretMainAxisPosition: number,
	band: Pick<TypewriterFollowBand, "bandStart" | "bandEnd">,
): boolean {
	if (!Number.isFinite(caretMainAxisPosition)) {
		return false;
	}
	return (
		caretMainAxisPosition >= band.bandStart &&
		caretMainAxisPosition <= band.bandEnd
	);
}

export function resolveTypewriterScrollDeltaToBand(
	caretMainAxisPosition: number,
	band: Pick<TypewriterFollowBand, "bandStart" | "bandEnd">,
	_writingMode: TypewriterWritingMode,
): number {
	if (!Number.isFinite(caretMainAxisPosition)) {
		return 0;
	}
	let caretViewportDelta = 0;
	if (caretMainAxisPosition < band.bandStart) {
		caretViewportDelta = band.bandStart - caretMainAxisPosition;
	} else if (caretMainAxisPosition > band.bandEnd) {
		caretViewportDelta = band.bandEnd - caretMainAxisPosition;
	}
	if (caretViewportDelta === 0) {
		return 0;
	}
	return -caretViewportDelta;
}

export function resolveTypewriterScrollPlan(input: {
	viewportRect: TypewriterRectLike;
	caretRect: TypewriterRectLike;
	writingMode: TypewriterWritingMode;
	offsetRatio: number;
	followBandRatio: number;
}): TypewriterScrollPlan | null {
	if (!isFiniteRect(input.viewportRect) || !isFiniteRect(input.caretRect)) {
		return null;
	}
	const scrollAxis = resolveTypewriterScrollAxis(input.writingMode);
	const viewportExtent = resolveTypewriterViewportExtent(
		input.viewportRect,
		scrollAxis,
	);
	if (viewportExtent <= 0) {
		return null;
	}
	const target = resolveTypewriterTarget(
		viewportExtent,
		input.writingMode,
		input.offsetRatio,
	);
	const band = resolveTypewriterFollowBand(
		viewportExtent,
		target,
		input.followBandRatio,
	);
	const caretMainAxisPosition = resolveTypewriterCaretMainAxisPosition(
		input.viewportRect,
		input.caretRect,
		scrollAxis,
	);
	return {
		...band,
		caretMainAxisPosition,
		scrollDelta: resolveTypewriterScrollDeltaToBand(
			caretMainAxisPosition,
			band,
			input.writingMode,
		),
		scrollAxis,
	};
}

export function resolveTypewriterCaretMainAxisPosition(
	viewportRect: TypewriterRectLike,
	caretRect: TypewriterRectLike,
	scrollAxis: TypewriterScrollAxis = "x",
): number {
	if (scrollAxis === "y") {
		return caretRect.top + caretRect.height / 2 - viewportRect.top;
	}
	return caretRect.left + caretRect.width / 2 - viewportRect.left;
}

export function resolveTypewriterScrollAxis(
	writingMode: TypewriterWritingMode,
): TypewriterScrollAxis {
	return writingMode === "horizontal-tb" ? "y" : "x";
}

export function resolveTypewriterViewportExtent(
	viewportRect: TypewriterRectLike,
	scrollAxis: TypewriterScrollAxis,
): number {
	return scrollAxis === "y" ? viewportRect.height : viewportRect.width;
}

function resolveSoTTypewriterMainAxisDirection(
	writingMode: TypewriterWritingMode,
): number {
	if (writingMode === "vertical-rl") {
		return -1;
	}
	return 1;
}

function normalizeViewportExtent(viewportExtent: number): number {
	if (!Number.isFinite(viewportExtent) || viewportExtent <= 0) {
		return 0;
	}
	return viewportExtent;
}

function clampToExtent(value: number, viewportExtent: number): number {
	if (!Number.isFinite(value) || viewportExtent <= 0) {
		return 0;
	}
	return Math.max(0, Math.min(viewportExtent, value));
}

function clampBandWidth(width: number, viewportExtent: number): number {
	if (!Number.isFinite(width) || width <= 0) {
		return 0;
	}
	return Math.min(width, viewportExtent);
}

function isFiniteRect(rect: TypewriterRectLike): boolean {
	return (
		Number.isFinite(rect.left) &&
		Number.isFinite(rect.top) &&
		Number.isFinite(rect.width) &&
		Number.isFinite(rect.height)
	);
}
