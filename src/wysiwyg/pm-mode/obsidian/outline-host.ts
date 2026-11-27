// 1.5.0 A3e (D-A3e-4, D-A3e-5). New; not in Nyoze. What the outline panel (`outline-panel.ts`) asks of the view: the note's state and the caret to read, and the jump to a heading. The jump is one function
// (`jumpToOutlineHeading`): the sections of the note that fold the heading away are opened, the caret goes to the heading's first shown character and the display is moved to show it, and the input surface has
// the focus. The caret is put as the note's own editor puts a selection that another part asked to be shown (`scrollIntoView`: the display's reveal step shows it, `caret-reveal.ts`, D-T-5): no edit is made, so
// the edit guard has nothing to audit. A composition, a commit or text held on the surface (the surface owns the selection then) stops the jump: the view's gate says so (`pmModeCommandDisabledReason`).
import { Notice } from "obsidian";
import type { EditorView as CmView } from "@codemirror/view";
import { t } from "../../../shared/i18n";
import { collectOutlineItems, type OutlineItem, type OutlineState } from "./outline-model";
import type { PmModeOutlineHost } from "./outline-panel";
import { showPmModePlainEditNotice } from "./input-notice";

/** The part of the session the jump uses. */
export interface OutlineSession {
	readonly cm: Pick<CmView, "state" | "dispatch">;
	readonly display: { readonly state: OutlineState };
	/** The note's own fold of a heading line (the display is made again). */
	toggleFold(line: number): void;
	focusInput(reason: "command"): boolean;
}

/**
 * Moves the caret to `item` (D-A3e-5): the sections that hide the heading are opened first (the heading's line is hidden by a folded heading above it, and that one by another), then the selection is put at the
 * heading's first shown character with the request to show it, and the input surface takes the focus. "gone": the heading is not at that line any more (the list was read before a change), nothing is done.
 */
export function jumpToOutlineHeading(session: OutlineSession, item: OutlineItem): "jumped" | "gone" {
	const now = session.display.state;
	const heading = now.lineModel.lineHeadingSectionEnd[item.line];
	if (heading === null || heading === undefined || now.lineRanges[item.line]?.from !== item.from || item.textFrom > session.cm.state.doc.length) return "gone";
	// (a folded heading above hides the line; opening it can leave a folded heading above that one hiding it too: at most one fold per level)
	for (let step = 0; step < 8; step++) {
		const hiddenBy = session.display.state.lineModel.lineHeadingHiddenBy[item.line];
		if (hiddenBy === null || hiddenBy === undefined) break;
		session.toggleFold(hiddenBy);
	}
	session.cm.dispatch({ selection: { anchor: item.textFrom }, scrollIntoView: true, userEvent: "select" });
	session.focusInput("command");
	return "jumped";
}

/**
 * A3c round 2 (R11): the write the paragraph plain editing's field made before the jump moved the lines after it (and the offsets), so the item the list was read with is not where it was: the same heading (its text and its level,
 * the nearest to the line it had) is found in the note as it is now; null where there is none (the field's text took the heading away).
 */
export function findOutlineItemAgain(state: OutlineState, item: OutlineItem): OutlineItem | null {
	let best: OutlineItem | null = null;
	for (const candidate of collectOutlineItems(state)) {
		if (candidate.text !== item.text || candidate.level !== item.level) continue;
		if (best === null || Math.abs(candidate.line - item.line) < Math.abs(best.line - item.line)) best = candidate;
	}
	return best;
}

export interface PmModeOutlineHostDeps {
	session(): OutlineSession | null;
	/** Why the caret cannot be moved now (a composition, a commit going on, text held on the surface), or null: the view's gate (A1c's). */
	blockedReason(): string | null;
	isClosed(): boolean;
	/** The panel opened or closed. */
	changed?(): void;
	/** 1.5.0 A5 (D-A5-17): the panel's size or place may have changed (the view was resized). */
	placed?(): void;
	/**
	 * A3c round 2 (R11, A3c §4.4, A3e D-A3e-5): the paragraph plain editing's field is written and closed before the caret goes to a heading (true: nothing is left in it, or there was none), or it cannot be (the note changed
	 * under it, the write was refused, a composition: false): the jump is not made and the field and its text stay. Optional: a view without the plain editing has nothing to settle.
	 */
	settlePlainEdit?(): boolean;
}
export function createPmModeOutlineHost(deps: PmModeOutlineHostDeps): PmModeOutlineHost {
	return {
		read() {
			const session = deps.session();
			return !session || deps.isClosed() ? null : { state: session.display.state, caret: session.cm.state.selection.main.head };
		},
		jump(item) {
			const session = deps.session();
			if (!session || deps.isClosed()) return;
			const reason = deps.blockedReason();
			if (reason !== null) { new Notice(t("pm.outline.jumpBlocked", { reason }), 3000); return; }
			// (R11: the field is written first, so the jump is the one move of the caret there is: the field does not open again at the heading)
			let target = item;
			if (deps.settlePlainEdit) {
				const before = session.cm.state.doc;
				if (!deps.settlePlainEdit()) { showPmModePlainEditNotice("leave-blocked"); return; }
				if (session.cm.state.doc !== before) { const again = findOutlineItemAgain(session.display.state, item); if (!again) return; target = again; }
			}
			jumpToOutlineHeading(session, target);
		},
		returnFocus() { if (!deps.isClosed()) deps.session()?.focusInput("command"); },
		changed: () => deps.changed?.(),
		placed: () => deps.placed?.(),
	};
}
