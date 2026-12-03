import { Modal, Notice, type App } from "obsidian";
import { t } from "../../../shared/i18n";
import type { InputSurface } from "./input-surface";
import { windowDomHelpers } from "../../../shared/dom-helpers";

/** K4 / E4: only the second request for the same cycle may ask to discard it. No elapsed-time inference. */
export class PmModeCompositionRecovery {
	private warned: { surface: InputSurface; cycle: number } | null = null;
	private retainedNotice: { surface: InputSurface; cycle: number } | null = null;
	private modal: DiscardCompositionModal | null = null;
	private destroyed = false;
	/** `restoreFocus`: gives the focus back to the input surface (the button of a notice takes it, and goes with the notice); the view's. */
	constructor(private readonly app: App, private readonly surface: () => InputSurface | null, private readonly eligible: () => boolean, private readonly restoreFocus?: () => void) {}
	request(): void {
		if (this.destroyed || !this.eligible()) return;
		const surface = this.surface(), state = surface?.compositionState();
		if (!surface || !state) { this.warned = this.retainedNotice = null; return; }
		if (!state.discardable) {
			if (this.retainedNotice?.surface !== surface || this.retainedNotice.cycle !== state.cycle) new Notice(t("pm.notice.discardCompositionRetained"));
			this.retainedNotice = { surface, cycle: state.cycle };
			this.warned = null;
			return;
		}
		this.retainedNotice = null;
		if (this.warned?.surface !== surface || this.warned.cycle !== state.cycle) {
			this.warned = { surface, cycle: state.cycle };
			new Notice(t("pm.notice.discardCompositionFirst"));
			return;
		}
		this.openModal(surface, state.cycle, false);
	}
	/**
	 * 1.5.0 A5 (D-A5-11): the way out that the notice of a stopped operation offers (a button "Discard composition"). Called when the notice is made: it remembers the input surface and the composition's cycle, and gives
	 * back the function the button runs, or null where there is nothing to discard (no composition, or one that cannot be discarded: retained text, a commit being written). The first-warning step of `request()` is
	 * skipped (the notice already said the operation was stopped for the composition), and its `warned` is not touched. The function checks again when the button is pressed (the view closed or not the active one,
	 * another surface, the composition ended or is another one, not discardable, the confirmation already open): any of them, and it does nothing.
	 */
	offerFromNotice(): (() => void) | null {
		if (this.destroyed) return null;
		const surface = this.surface(), state = surface?.compositionState();
		if (!surface || !state || !state.discardable) return null;
		const cycle = state.cycle;
		return () => {
			if (this.destroyed || !this.eligible() || this.surface() !== surface || this.modal) return;
			const current = surface.compositionState();
			if (!current || current.cycle !== cycle || !current.discardable) return;
			this.openModal(surface, cycle, true);
		};
	}
	private openModal(surface: InputSurface, cycle: number, restoreFocus: boolean): void {
		if (this.modal) return;
		const modal = new DiscardCompositionModal(this.app, confirmed => {
			if (this.modal === modal) this.modal = null;
			const current = surface.compositionState();
			if (confirmed && !this.destroyed && this.eligible() && this.surface() === surface && current?.cycle === cycle && current.discardable) {
				surface.discardComposition();
				this.warned = null;
			}
			// (the notice's button had the focus and went with the notice: the surface has it again, whether the composition was discarded or not, while the view is the active one)
			if (restoreFocus && !this.destroyed && this.eligible() && this.surface() === surface) this.restoreFocus?.();
		});
		this.modal = modal;
		modal.open();
	}
	destroy(): void { this.destroyed = true; this.warned = this.retainedNotice = null; this.modal?.close(); this.modal = null; }
}

class DiscardCompositionModal extends Modal {
	private confirmed = false;
	constructor(app: App, private readonly decide: (confirmed: boolean) => void) { super(app); }
	onOpen(): void {
		this.titleEl.textContent = t("pm.recovery.title");
		const doc = this.contentEl.ownerDocument, message = windowDomHelpers(doc).createEl("p"), actions = windowDomHelpers(doc).createDiv();
		message.textContent = t("pm.recovery.message");
		const cancel = windowDomHelpers(doc).createEl("button"), discard = windowDomHelpers(doc).createEl("button");
		cancel.textContent = t("pm.recovery.cancel");
		discard.textContent = t("pm.recovery.discard"); discard.className = "mod-warning";
		cancel.addEventListener("click", () => this.close());
		discard.addEventListener("click", () => { this.confirmed = true; this.close(); });
		actions.append(cancel, discard); this.contentEl.append(message, actions);
	}
	onClose(): void { this.contentEl.replaceChildren(); this.decide(this.confirmed); }
}
