import { ItemView, TFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import type TategakiV2Plugin from "./plugin";

/**
 * 1.6.0 S1 (D-S1-2): the tabs of the views that are gone. The legacy writing mode (until 1.5.1) and the compat mode (until 1.3.5) left their view types in the workspace of whoever quit Obsidian with such a tab open;
 * without a view for the type, Obsidian shows an empty "plugin no longer active" tab. This receiver is registered for the three types and is replaced by the writing mode's view of the same note (the page viewer where
 * the writing mode cannot run). It shows nothing itself.
 *
 * Which note: the legacy writing mode saved `{ filePath, writingMode }`; a tab whose note is not in the vault is closed (no other note is opened instead). The compat mode saved nothing (its `getState()` was `{}`), so
 * the last active note is opened, as 1.4.0 did; with none, the tab is closed.
 *
 * The replacement itself is the mode manager's (`replaceLeafWith`, the manners of 1.5.0 A4): not from inside the leaf's own `setViewState`, to the front only where the old tab was in front, and no empty tab is left.
 * The single-view rule does not count the receiver (`getAllEditorLeaves` does not know its types).
 */
export const RETIRED_LEGACY_WRITING_VIEW_TYPE = "tategaki-sot-wysiwyg-view";
export const RETIRED_COMPAT_VIEW_TYPE = "tategaki-tiptap-compat-view";
export const RETIRED_COMPAT_DEV_VIEW_TYPE = "tategaki-tiptap-dev-view";
export const RETIRED_VIEW_TYPES = [
	RETIRED_LEGACY_WRITING_VIEW_TYPE,
	RETIRED_COMPAT_VIEW_TYPE,
	RETIRED_COMPAT_DEV_VIEW_TYPE,
] as const;
export type RetiredViewType = (typeof RETIRED_VIEW_TYPES)[number];

export class RetiredViewRedirect extends ItemView {
	/** The saved state, as it was given: Obsidian may save the layout before the replacement runs, and the note's path must not be lost then. */
	private savedState: Record<string, unknown> = {};

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: TategakiV2Plugin,
		private readonly viewType: RetiredViewType,
	) {
		super(leaf);
	}

	getViewType(): string {
		return this.viewType;
	}

	getDisplayText(): string {
		return "Tategaki";
	}

	getIcon(): string {
		return "tally-4";
	}

	getState(): Record<string, unknown> {
		return this.savedState;
	}

	setState(state: unknown, _result: ViewStateResult): Promise<void> {
		if (typeof state === "object" && state !== null) this.savedState = state as Record<string, unknown>;
		return Promise.resolve();
	}

	onOpen(): Promise<void> {
		// Only reserved here: `onOpen` and `setState` run inside the leaf's own `setViewState`, and the notes are known once the layout is ready (its callback is called at once where it is).
		this.app.workspace.onLayoutReady(() => {
			this.plugin.modeManager.replaceLeafWith(this, () => this.resolveFile(), this.leaf, "pm");
		});
		return Promise.resolve();
	}

	private resolveFile(): TFile | null {
		const byPath = (path: unknown): TFile | null => {
			if (typeof path !== "string" || path === "") return null;
			const found = this.app.vault.getAbstractFileByPath(path);
			return found instanceof TFile ? found : null;
		};
		const saved = byPath(this.savedState.filePath ?? this.savedState.file);
		if (saved || this.viewType === RETIRED_LEGACY_WRITING_VIEW_TYPE) return saved;
		return this.app.workspace.getActiveFile() ?? byPath(this.app.workspace.getLastOpenFiles()[0]);
	}
}
