import { Notice } from "obsidian";
import { t } from "../../../shared/i18n";
import type { SourceOwnerBinding } from "./source-owner";
import type { KeylessReason } from "./input-surface";
import type { CommitTargetRestriction } from "./commit-target-restriction";
import { excerptForNotice, type DocumentActionStatus } from "./document-action";
import type { DeletedDisplay } from "../input/source-raw";

/** J16's wording of a write that was refused and kept on the surface. The notices of leaving a view (M4a, D-M4-11 and D-M4-12) are below. */
export const showPmModeInputNotice: SourceOwnerBinding["notice"] = reason => {
	if (reason === "mismatch") { new Notice(t("pm.notice.inputMismatch"), 6000); return; }
	const key = reason === "partial-atom" || reason === "atom-neighbor" || reason === "gap" || reason === "protected-target" ? "location" : reason;
	new Notice(t("pm.notice.inputRetained", { reason: t(`pm.notice.input.${key}`) }), 4000);
};

/**
 * BLOCK-WARN1 (D-W-4): said before a text is typed where a commit is refused by where it goes: a direct input is stopped (`direct`), a composition is not (`composition`: what is confirmed stays on the
 * input surface and is not written). The reason is the commit's own (`pm.notice.input.*`: the refusal's wording is the same before and after).
 */
export function showPmModeBlockWarnNotice(reason: CommitTargetRestriction, via: "direct" | "composition"): void {
	new Notice(t(via === "direct" ? "pm.notice.inputBlocked" : "pm.notice.inputBlockedComposition", { reason: t(`pm.notice.input.${reason === "partial-atom" ? "location" : reason}`) }), 4000);
}

/**
 * 1.5.0 A2 (D-A2-6): said once after a write took away what the display did not show as text: the lines of a folded section, and notations that show nothing (an image without alt text, a link without text, ...).
 * Nothing is said for an ordinary range. Both are told in one notice; Undo takes it all back.
 */
export function showPmModeDeletedNotice(info: DeletedDisplay): void {
	const parts = [info.foldedLines > 0 ? t("pm.notice.deleted.folded", { n: info.foldedLines }) : "", info.silentNotations > 0 ? t("pm.notice.deleted.silent", { n: info.silentNotations }) : ""].filter(Boolean);
	new Notice(t("pm.notice.deleted", { parts: parts.join("") }), 6000);
}

/** How long a notice that has the discard button stays (the notices without it keep their own seconds). */
const DISCARD_NOTICE_MS = 8000;

/**
 * 1.5.0 A5 (D-A5-11): the message of a notice that stopped an operation because a composition is going on, with a sentence that says what to do when it does not end and the button that offers to discard it
 * (`discard` is `PmModeCompositionRecovery.offerFromNotice()`'s: it checks again when the button is pressed). A fragment made with Obsidian's element helpers (`createEl`), not `messageEl`: the notice is outside
 * the Shadow DOM, its classes are in `styles.css`, and no style is written here.
 */
function noticeWithDiscard(message: string, discard: () => void): DocumentFragment {
	return createFragment(fragment => {
		fragment.append(createDiv({ cls: "tategaki-pm-notice-message", text: message }), createDiv({ cls: "tategaki-pm-notice-hint", text: t("pm.notice.discardHint") }));
		const button = createEl("button", { cls: "tategaki-pm-notice-discard mod-warning", text: t("pm.recovery.discard"), attr: { type: "button" } });
		button.addEventListener("click", event => { event.preventDefault(); discard(); });
		fragment.append(button);
	});
}

/**
 * The clipboard stage (D-C-6; round 2, P3-5, P3-6): a paste or a menu's cut that was not written because the surface is composing or holds text. The clipboard keeps the text. 1.5.0 A5 (D-A5-11): for a composition
 * the notice has the button to discard it, when `discard` is given (the retained text is not discarded: no button for it).
 */
export function showPmModeClipboardBusyNotice(reason: "composing" | "retained", discard: (() => void) | null = null): void {
	const message = t("pm.notice.keyBlocked", { reason: t(`pm.notice.clipboard.${reason}`) });
	if (reason === "composing" && discard) new Notice(noticeWithDiscard(message, discard), DISCARD_NOTICE_MS);
	else new Notice(message, 4000);
}

/**
 * J20: a composition no typed key began (over a selection, or right after an input at the same place) is kept on the
 * surface and not written. The same sentence as the owner's, with its own reason; once per retention (the surface asks).
 */
export function showPmModeKeylessNotice(reason: KeylessReason): void {
	new Notice(t("pm.notice.inputRetained", { reason: t(`pm.notice.input.${reason}`) }), 4000);
}

/**
 * M4a (D-M4-11): a stoppable entry (Tategaki's own opening, replacing or closing of its views) did nothing because the surface is composing, is committing or holds text.
 * The sentence says what to do first: finish the composition, or delete or copy the retained text, then do it again.
 */
export function showPmModeLeaveBlockedNotice(status: Exclude<DocumentActionStatus, "ready">, discard: (() => void) | null = null): void {
	const message = t(status === "recovery-required" ? "pm.notice.leaveBlocked.retained" : "pm.notice.leaveBlocked.composing");
	// 1.5.0 A5 (D-A5-11): a composition that is going on (not the text that is held, and not the commit that is being written) has the button to discard it
	if (status === "wait-for-composition" && discard) new Notice(noticeWithDiscard(message, discard), DISCARD_NOTICE_MS);
	else new Notice(message, 6000);
}

/**
 * M4a (D-M4-12, D10): the view went away with text still on its input surface (retained text, or a composition that did not end). The notice shows the first characters
 * (`excerptForNotice`) so that they can be typed again; the text is not written to the clipboard.
 */
export function showPmModeLostTextNotice(text: string): void {
	new Notice(t("pm.notice.lostText", { text: excerptForNotice(text) }), 15000);
}

/** 1.5.0 A3c (§4.2, §4.4): the paragraph plain editing's notices: the note changed under the field (nothing is written, the field's text stays), the text that is discarded at the second close, a write that was refused, and why the field was not opened. */
export function showPmModePlainEditNotice(kind: "target-changed" | "leave-blocked"): void {
	new Notice(t(kind === "target-changed" ? "pm.notice.plainEdit.targetChanged" : "pm.notice.plainEdit.leaveBlocked"), 8000);
}
export function showPmModePlainEditDiscardedNotice(text: string): void {
	new Notice(t("pm.notice.plainEdit.discarded", { text: excerptForNotice(text) }), 15000);
}
export function showPmModePlainEditUnavailableNotice(reason: "plain-text-view" | "busy" | "read-only" | "no-block"): void {
	new Notice(t(`pm.notice.plainEdit.unavailable.${reason}`), 4000);
}

/** 1.5.0 A3d (D-A3d-8): a press on a task's checkbox that was not written, in the words the commands use (`pm.command.disabled.*`): the surface is composing or holds text, or the paragraph plain editing's field is open. */
export function showPmModeCommandBlockedNotice(reason: "composing" | "retained" | "plainEdit", discard: (() => void) | null = null): void {
	// 1.5.0 A5 (D-A5-11): a composition has the button to discard it (the notice stays longer then)
	if (reason === "composing" && discard) new Notice(noticeWithDiscard(t("pm.command.disabled.composing"), discard), DISCARD_NOTICE_MS);
	else new Notice(t(`pm.command.disabled.${reason}`), 2500);
}
