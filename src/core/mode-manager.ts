import { PmModeView } from "../wysiwyg/pm-mode/obsidian/pm-mode-view";
import type { PmModeCapabilities } from "../wysiwyg/pm-mode/obsidian/capabilities";
import { TATEGAKI_PM_VIEW_TYPE, canOpenPmMode, resolvePmModePreference } from "../wysiwyg/pm-mode/obsidian/entry";
import { App, WorkspaceLeaf, EventRef, Notice, TFile } from "obsidian";
import { t } from "../shared/i18n";
import type { TategakiV2Settings } from "../types/settings";
import { RETIRED_VIEW_TYPES, RetiredViewRedirect } from "./retired-view-redirect";
import {
	TategakiReadingView,
	TATEGAKI_READING_VIEW_TYPE,
} from "../preview/reading-view";
import { resolveReturnTarget, type ReadingReturnMode } from "../preview/reading-return";
import TategakiV2Plugin from "./plugin";
import {
	ViewModeSelectionModal,
	type ViewModeSelectionType,
} from "../shared/ui/view-mode-selection-modal";
import { ViewAlreadyOpenModal } from "../shared/ui/view-already-open-modal";
import { debugWarn } from "../shared/logger";

const REPLACE_RETRY_LIMIT = 20;
const REPLACE_RETRY_DELAY_MS = 50;

type SyncStateLike = {
	dirty?: boolean;
};

type SyncManagerLike = {
	getState?: () => SyncStateLike | null | undefined;
	flush?: () => Promise<void> | void;
};

type ManagedLeafView = {
	handleAppQuit?: (action: "save") => Promise<void> | void;
	syncManager?: SyncManagerLike;
	getCurrentFilePath?: () => string | null;
};

type ViewRegistryLike = {
	viewByType?: Record<string, unknown>;
};

type AppWithViewRegistry = App & {
	viewRegistry?: ViewRegistryLike;
};

type WorkspaceWithLeafEvents = App["workspace"] & {
	on: (
		name: "leaf-open" | "leaf-detach",
		callback: () => void,
	) => EventRef;
};

type ManagedLeaf = WorkspaceLeaf & {
	__tategakiManaged?: boolean;
	__tategakiPopout?: boolean;
	containerEl?: HTMLElement;
	[key: string]: unknown;
};

function getManagedLeafView(view: unknown): ManagedLeafView {
	return typeof view === "object" && view !== null
		? (view)
		: {};
}

/**
 * Tategaki のビュー（執筆モード・ページビューア）の管理クラス
 */
export class ModeManager {
	private readonly app: App;
	private settings: TategakiV2Settings;
	private readonly plugin: TategakiV2Plugin;
	private openInNewWindow = false;
	private openOnRightSide = true; // デフォルトで右側に開く
	private readonly managedLeaves = new Set<WorkspaceLeaf>();
	private readonly workspaceGuards: EventRef[] = [];
	private primaryLeaf: WorkspaceLeaf | null = null;
	private enforceTimer: number | null = null;
	private static readonly INITIAL_FILE_PROP = "__tategakiInitialFile";
	private nextViewMode: ViewModeSelectionType | null = null;

	constructor(app: App, settings: TategakiV2Settings, plugin: TategakiV2Plugin) {
		this.app = app;
		this.settings = settings;
		this.plugin = plugin;
	}

	private unavailableNoticeShown = false;

	/**
	 * 1.6.0 S1 (D-S1-5; 1.5.0 A4 D-A4-14): the writing mode cannot run in this environment and an entry of it opens the page viewer instead: told once in this session, with the reason. `capabilities` are the ones of
	 * the window the view is in (a popout has its own), where they are not the plugin's.
	 */
	noteWritingModeUnavailable(capabilities: PmModeCapabilities = this.plugin.pmModeCapabilities): void {
		if (canOpenPmMode(capabilities) || this.unavailableNoticeShown) return;
		this.unavailableNoticeShown = true;
		new Notice(t("pm.notice.unavailable") + (capabilities.unavailableReason ?? ""), 8000);
	}

	/** 1.5.0 A4 (D-A4-4), 1.6.0 S1 (D-S1-5): the mode that opens for a saved preference: the page viewer, or the writing mode (the page viewer where it cannot run). */
	private resolveOpeningMode(mode: TategakiV2Settings["lastViewMode"] | undefined): ViewModeSelectionType {
		return resolvePmModePreference(mode ?? "pm", this.plugin.pmModeCapabilities);
	}

	private getViewRegistry(): ViewRegistryLike | null {
		return (this.app as AppWithViewRegistry).viewRegistry ?? null;
	}

	private getManagedLeaf(leaf: WorkspaceLeaf): ManagedLeaf {
		return leaf as ManagedLeaf;
	}

	/** M4a: the open views of the new writing mode. */
	private pmViews(): PmModeView[] {
		const views: PmModeView[] = [];
		for (const leaf of this.app.workspace.getLeavesOfType(TATEGAKI_PM_VIEW_TYPE)) if (leaf.view instanceof PmModeView) views.push(leaf.view);
		return views;
	}

	/**
	 * M4a (D-M4-11, a stoppable entry): opening, replacing or closing Tategaki's views would close a new writing mode view (a view is reused, or the single-view constraint closes the
	 * others). While one is composing, committing or holds text (a write that was refused), nothing is done: it tells why in one notice (`PmModeView.requestLeave`).
	 */
	private mayLeavePmViews(): boolean {
		return this.pmViews().every(view => view.requestLeave());
	}

	/** M4a (D-M4-12, a way out that cannot be stopped): every new writing mode view ends its composition while it is shown and tells what it still holds, before its leaf is detached. */
	private settlePmViews(): void {
		for (const view of this.pmViews()) view.settleBeforeClose();
	}

	/**
	 * ビューを登録
	 */
	registerViews(): void {
		// ビューが既に登録されているかチェック
		const viewRegistry = this.getViewRegistry();
		// 1.6.0 S1 (D-S1-2): 廃止したビュー（旧執筆モード・互換モード）のタブが workspace に残っているときの受け口。執筆モードで開き直す。
		for (const retiredType of RETIRED_VIEW_TYPES) {
			if (!viewRegistry?.viewByType?.[retiredType]) {
				this.plugin.registerView(
					retiredType,
					(leaf) =>
						new RetiredViewRedirect(leaf, this.plugin, retiredType),
				);
			}
		}
		if (!viewRegistry?.viewByType?.[TATEGAKI_READING_VIEW_TYPE]) {
			this.plugin.registerView(
				TATEGAKI_READING_VIEW_TYPE,
				(leaf) => new TategakiReadingView(leaf, this.plugin)
			);
		}
		if (!viewRegistry?.viewByType?.[TATEGAKI_PM_VIEW_TYPE]) {
			this.plugin.registerView(TATEGAKI_PM_VIEW_TYPE, leaf => new PmModeView(leaf, this.plugin));
		}

		this.setupWorkspaceGuards();
		this.applySingleViewConstraints();
	}

	/**
	 * ビューを開く
	 */
	async openView(options?: { openInNewWindow?: boolean; openOnRightSide?: boolean }): Promise<void> {
		// 既にビューが開かれているかチェック
		const editorLeaves = this.getAllEditorLeaves();
		const readingLeaves = this.getAllReadingLeaves();
		if (editorLeaves.length > 0 || readingLeaves.length > 0) {
			const modal = new ViewAlreadyOpenModal(this.app);
			modal.open();
			return;
		}

		// 保存された配置設定から初期値を計算
		const storedPlacement = this.settings.lastViewOpenPlacement ?? "right";

		if (this.settings.showModeDialog) {
			const modal = new ViewModeSelectionModal(this.app, {
				defaultMode: this.resolveOpeningMode(this.settings.lastViewMode),
				showPm: canOpenPmMode(this.plugin.pmModeCapabilities),
				placement: storedPlacement,
			});
			const result = await modal.openAndWait();
			if (!result.mode) {
				return;
			}
			this.openInNewWindow = result.openInNewWindow;
			this.openOnRightSide = result.openOnRightSide;
			this.nextViewMode = result.mode;

			// 配置設定とモード設定を保存（執筆モードを使えない環境では選べるのがページビューアだけなので、保存されたモードは変えない）
			await this.plugin.updateSettings({
				lastViewMode: canOpenPmMode(this.plugin.pmModeCapabilities) ? result.mode : this.settings.lastViewMode,
				lastViewOpenPlacement: result.placement,
			});
		} else {
			this.openInNewWindow = storedPlacement === "window";
			this.openOnRightSide = storedPlacement === "right";
			this.nextViewMode = this.resolveOpeningMode(this.settings.lastViewMode);
		}
		// 1.6.0 S1 (D-S1-5): where the writing mode cannot run, the entry opens the page viewer instead: said once in this session (not to who asked for the page viewer: the saved mode, with the dialog off)
		if (this.settings.showModeDialog || this.settings.lastViewMode !== "reading") this.noteWritingModeUnavailable();

		try {
			// 書籍モードの場合は toggleReadingView を呼び出す
			if (this.nextViewMode === "reading") {
				const file = this.app.workspace.getActiveFile();
				if (file) {
					await this.toggleReadingView(file, {
						openInNewWindow: this.openInNewWindow,
						openOnRightSide: this.openOnRightSide,
					});
				}
			} else {
				const file = this.resolveRetainedFile();
				if (file) {
					await this.openPmModeView(file, { openInNewWindow: this.openInNewWindow, openOnRightSide: this.openOnRightSide });
				}
			}
		} finally {
			this.nextViewMode = null;
		}
	}

	/**
	 * 設定変更時の処理
	 */
	async onSettingsChanged(settings: TategakiV2Settings): Promise<void> {
		this.settings = settings;
		const leaves = this.getAllEditorLeaves();
		for (const leaf of leaves) {
			const view = leaf.view as unknown as { updateSettings?: (s: TategakiV2Settings) => Promise<void> };
			await view.updateSettings?.(settings);
		}
		const readingLeaves = this.getAllReadingLeaves();
		for (const leaf of readingLeaves) {
			const view = leaf.view as unknown as { updateSettings?: (s: TategakiV2Settings) => Promise<void> };
			await view.updateSettings?.(settings);
		}
	}

	/**
	 * クリーンアップ
	 */
	cleanup(): void {
		// M4a (D-M4-12): the plugin unloads (or is reloaded): the views settle before any leaf is detached.
		this.settlePmViews();
		for (const leaf of this.managedLeaves) {
			try {
				const managedLeaf = this.getManagedLeaf(leaf);
				if (managedLeaf.__tategakiManaged) {
					void leaf.detach();
					delete managedLeaf.__tategakiManaged;
				}
			} catch (error) {
				debugWarn("Tategaki: failed to detach managed leaf", error);
			}
		}
		this.managedLeaves.clear();
		this.primaryLeaf = null;
		this.openInNewWindow = false;
		this.clearEnforcementTimer();
		this.disposeWorkspaceGuards();
		
		// ビューの登録を解除
		this.unregisterViews();
	}

	private unregisterViews(): void {
		this.settlePmViews();
		try {
			// すべてのTategakiビューを閉じる
			const editorLeaves = this.getAllEditorLeaves();
			editorLeaves.forEach(leaf => leaf.detach());
			const readingLeaves = this.getAllReadingLeaves();
			readingLeaves.forEach(leaf => leaf.detach());
		} catch (error) {
			debugWarn("Tategaki: failed to close views", error);
		}
	}

	async toggleReadingView(
		file: TFile | null,
		options?: {
			openInNewWindow?: boolean;
			openOnRightSide?: boolean;
			targetLeaf?: WorkspaceLeaf | null;
			returnViewMode?: ReadingReturnMode;
		}
	): Promise<boolean> {
		if (!file) {
			return false;
		}

		// 既に執筆モードのビューが開かれているかチェック
		const editorLeaves = this.getAllEditorLeaves();
		if (editorLeaves.length > 0 && !options?.targetLeaf) {
			const modal = new ViewAlreadyOpenModal(this.app);
			modal.open();
			return false;
		}

		const targetLeaf = options?.targetLeaf ?? null;
		if (targetLeaf) {
			// M4a (D-M4-11): the target leaf's view is replaced by this entry.
			if (targetLeaf.view instanceof PmModeView && !targetLeaf.view.requestLeave()) return false;
			const currentType = targetLeaf.view?.getViewType?.();
			if (currentType === TATEGAKI_READING_VIEW_TYPE) {
				const readingView = targetLeaf.view instanceof TategakiReadingView ? targetLeaf.view : null;
				await this.returnFromReadingView(file, targetLeaf, readingView?.getReturnViewMode() ?? null);
				return false;
			}
			if (await this.openReadingViewInLeaf(file, targetLeaf, options?.returnViewMode)) this.plugin.noteLegacyModeRetired();
			return true;
		}

		const existing = this.findReadingLeafForFile(file.path);
		if (existing) {
			try {
				existing.detach();
			} catch (error) {
				debugWarn("Tategaki: failed to close reading view", error);
			}
			return false;
		}
		await this.openReadingView(file, options);
		return true;
	}

	isReadingViewOpenForFile(filePath: string | null): boolean {
		if (!filePath) {
			return false;
		}
		return Boolean(this.findReadingLeafForFile(filePath));
	}

	async openReadingViewInLeaf(
		file: TFile,
		leaf: WorkspaceLeaf,
		returnViewMode?: ReadingReturnMode | null,
		options?: { front?: boolean }
	): Promise<boolean> {
		// M4a (D-M4-11): a new writing mode view in this leaf is replaced by this entry.
		if (leaf.view instanceof PmModeView && !leaf.view.requestLeave()) return false;
		// 1.5.0 A4 (D-A4-19): `front: false` replaces the view without making the tab the active one (a tab that came back with the layout stays where it was)
		const front = options?.front !== false;
		await leaf.setViewState({
			type: TATEGAKI_READING_VIEW_TYPE,
			// (no mode to go back to: the state has none, and "back" decides when it is pressed, `resolveReturnTarget`)
			state: returnViewMode ? { filePath: file.path, returnViewMode } : { filePath: file.path },
			active: front,
		});
		if (front) this.app.workspace.setActiveLeaf(leaf);
		return true;
	}

	/**
	 * B3 (D-B3-1): the writing mode in this leaf (the page viewer's "back", and a tab that is replaced by it): the views that may not be left are asked first, the leaf gets the note, the one-view rule is applied.
	 * 1.6.0 S1 (D-S1-5): where the environment cannot run the writing mode, the page viewer opens here instead.
	 */
	async openPmModeViewInLeaf(file: TFile, leaf: WorkspaceLeaf, options?: { front?: boolean }): Promise<boolean> {
		if (!canOpenPmMode(this.plugin.pmModeCapabilities)) {
			this.noteWritingModeUnavailable();
			return await this.openReadingViewInLeaf(file, leaf, null, options);
		}
		if (!this.mayLeavePmViews()) return false;
		const front = options?.front !== false;
		this.prepareLeafInitialFile(leaf, file);
		await leaf.setViewState({
			type: TATEGAKI_PM_VIEW_TYPE,
			active: front,
		});
		if (front) this.app.workspace.setActiveLeaf(leaf);
		this.trackManagedLeaf(leaf);
		this.applySingleViewConstraints();
		return true;
	}

	/**
	 * 1.5.0 A4 (D-A4-5), 1.6.0 S1 (D-S1-2, D-S1-5): a leaf whose view cannot go on (a tab of a retired view, `retired-view-redirect.ts`; a restored writing mode tab where it cannot run) gets another view for the same
	 * note: the writing mode ("pm"; the page viewer where it cannot run) or the page viewer ("reading"). The note may be a function: it is asked when the leaf is free (a retired tab's saved state is known then), and where
	 * it has none the tab is closed.
	 * Obsidian calls a view's `onOpen` and `setState` from inside the leaf's own `setViewState`, and a `setViewState` called from there is ignored (the leaf is "working"): so the replacement is reserved for the next task, and
	 * tried again a limited number of times while the leaf is still working. A leaf that was closed or replaced before the reservation ran is left alone; one that cannot be replaced is closed (never an empty tab).
	 */
	replaceLeafWith(owner: unknown, note: TFile | (() => TFile | null), leaf: WorkspaceLeaf, target: "pm" | "reading", attempt = 0): void {
		window.setTimeout(() => {
			if (leaf.view !== owner) return;
			if ((leaf as { working?: boolean }).working === true && attempt < REPLACE_RETRY_LIMIT) {
				this.replaceLeafWith(owner, note, leaf, target, attempt + 1);
				return;
			}
			void (async () => {
				// D-A4-19: the new tab comes to the front only where the tab it replaces was the one in front
				const front = this.app.workspace.getMostRecentLeaf() === leaf;
				try {
					const file = typeof note === "function" ? note() : note;
					if (file && target === "pm") await this.openPmModeViewInLeaf(file, leaf, { front });
					else if (file) await this.openReadingViewInLeaf(file, leaf, null, { front });
				} catch (error) {
					debugWarn("Tategaki: failed to replace a leaf's view", error);
				}
				// D-A4-20: a leaf that still shows the view it was to replace (there was no note, the open was ignored, or stopped by a view that holds text) is closed: no empty tab is left
				if (leaf.view === owner) {
					try {
						leaf.detach();
					} catch (_) {
						// noop
					}
				} else {
					// 1.6.0 S1 (D-S1-4): once the note is open (a retired tab that was replaced is told whatever the mark says)
					this.plugin.noteLegacyModeRetired({ replacedTab: owner instanceof RetiredViewRedirect });
				}
			})();
		}, attempt === 0 ? 0 : REPLACE_RETRY_DELAY_MS);
	}

	/** B3 (D-B3-1), 1.6.0 S1 (D-S1-5): the mode a page viewer goes back to now: the writing mode, or null where it cannot run (the viewer has no "back" then). */
	getReadingReturnTarget(mode: ReadingReturnMode | null): ReadingReturnMode | null {
		return resolveReturnTarget(mode, canOpenPmMode(this.plugin.pmModeCapabilities));
	}

	/** B3 (D-B3-1): the mode a page viewer goes back to, opened in the viewer's leaf (where it cannot run, the viewer stays). */
	async returnFromReadingView(file: TFile, leaf: WorkspaceLeaf, mode: ReadingReturnMode | null): Promise<void> {
		if (this.getReadingReturnTarget(mode) === null) {
			this.noteWritingModeUnavailable();
			return;
		}
		if (await this.openPmModeViewInLeaf(file, leaf)) this.plugin.noteLegacyModeRetired();
	}

	async openPmModeView(file: TFile, options?: { openInNewWindow?: boolean; openOnRightSide?: boolean }): Promise<void> {
		if (!canOpenPmMode(this.plugin.pmModeCapabilities)) {
			// 1.6.0 S1 (D-S1-5): the page viewer instead
			this.noteWritingModeUnavailable();
			await this.openReadingView(file, options);
			return;
		}
		// M4a (D-M4-11): opening a view reuses a Tategaki leaf or lets the single-view constraint close the others.
		if (!this.mayLeavePmViews()) return;
		this.openInNewWindow = options?.openInNewWindow ?? false;
		this.openOnRightSide = options?.openOnRightSide ?? true;
		try {
			if (this.openInNewWindow) await this.openInPopout(TATEGAKI_PM_VIEW_TYPE, file);
			else await this.openInPane(TATEGAKI_PM_VIEW_TYPE, file);
		} finally {
			this.openInNewWindow = false;
			this.openOnRightSide = true;
		}
		this.applySingleViewConstraints();
		this.plugin.noteLegacyModeRetired();
	}

	private async openReadingView(
		file: TFile,
		options?: {
			openInNewWindow?: boolean;
			openOnRightSide?: boolean;
			returnViewMode?: ReadingReturnMode;
		}
	): Promise<void> {
		const openInNewWindow = options?.openInNewWindow ?? false;
		const openOnRightSide = options?.openOnRightSide ?? true;

		let leaf: WorkspaceLeaf;
		if (openInNewWindow) {
			leaf = this.app.workspace.getLeaf("window");
		} else if (openOnRightSide) {
			const activeLeaf = this.app.workspace.getLeaf(false);
			leaf = this.app.workspace.createLeafBySplit(
				activeLeaf,
				"vertical",
				false
			);
		} else {
			leaf = this.app.workspace.getLeaf("tab");
		}
		if (await this.openReadingViewInLeaf(file, leaf, options?.returnViewMode)) this.plugin.noteLegacyModeRetired();
	}

	private async openInPane(
		viewType: string,
		initialFile: TFile | null = null
	): Promise<WorkspaceLeaf> {
		let leaf: WorkspaceLeaf;

		// 右側に開く場合は、アクティブなリーフの右側に分割
		if (this.openOnRightSide) {
			const activeLeaf = this.app.workspace.getLeaf(false);
			leaf = this.app.workspace.createLeafBySplit(activeLeaf, "vertical", false);
		} else {
			leaf = this.getReusableLeaf() ?? this.app.workspace.getLeaf("tab");
		}

		this.prepareLeafInitialFile(leaf, initialFile);
		await leaf.setViewState({ type: viewType, active: true });
		this.app.workspace.setActiveLeaf(leaf);
		this.getManagedLeaf(leaf).__tategakiPopout = false;
		this.trackManagedLeaf(leaf);
		return leaf;
	}

	private async openInPopout(
		viewType: string,
		initialFile: TFile | null = null
	): Promise<WorkspaceLeaf> {
		try {
			const leaf = this.getReusableLeaf(true) ?? this.app.workspace.getLeaf("window");
			this.prepareLeafInitialFile(leaf, initialFile);
				await leaf.setViewState({ type: viewType, active: true });
			this.app.workspace.setActiveLeaf(leaf);
			this.getManagedLeaf(leaf).__tategakiPopout = true;
			this.trackManagedLeaf(leaf);
			return leaf;
		} catch (error) {
			debugWarn("Tategaki: popout failed, falling back to pane", error);
			return await this.openInPane(viewType, initialFile);
		}
	}

	private trackManagedLeaf(leaf: WorkspaceLeaf): void {
		const managedLeaf = this.getManagedLeaf(leaf);
		if (!managedLeaf.__tategakiManaged) {
			managedLeaf.__tategakiManaged = true;
		}
		this.managedLeaves.add(leaf);
		this.primaryLeaf = leaf;
	}

	private resolveRetainedFile(): TFile | null {
		const path = this.getCurrentManagedFilePath();
		if (path) {
			const abstract = this.app.vault.getAbstractFileByPath(path);
			if (abstract instanceof TFile) {
				return abstract;
			}
		}

		// MarkdownView など getCurrentFilePath を持たないビューから起動した場合のフォールバック
		return this.app.workspace.getActiveFile() ?? null;
	}

	private getCurrentManagedFilePath(): string | null {
		const recentLeaf = this.getMostRecentLeaf();
		const activePath = this.extractFilePathFromLeaf(recentLeaf);
		if (activePath) {
			return activePath;
		}
		if (this.primaryLeaf && this.primaryLeaf !== recentLeaf) {
			const primaryPath = this.extractFilePathFromLeaf(this.primaryLeaf);
			if (primaryPath) {
				return primaryPath;
			}
		}
		return null;
	}

	private extractFilePathFromLeaf(leaf: WorkspaceLeaf | null): string | null {
		if (!leaf) return null;
		const view = getManagedLeafView(leaf.view);
		if (view && typeof view.getCurrentFilePath === "function") {
			try {
				const path = view.getCurrentFilePath();
				return typeof path === "string" ? path : null;
			} catch (error) {
				debugWarn("Tategaki: failed to read current file path from view", error);
			}
		}
		return null;
	}

	private findReadingLeafForFile(filePath: string): WorkspaceLeaf | null {
		const leaves = this.getAllReadingLeaves();
		for (const leaf of leaves) {
			const view = leaf.view as unknown as {
				getCurrentFilePath?: () => string | null;
			};
			const path = view.getCurrentFilePath?.() ?? null;
			if (path === filePath) {
				return leaf;
			}
		}
		return null;
	}

	private prepareLeafInitialFile(leaf: WorkspaceLeaf | null, file: TFile | null): void {
		if (!leaf) return;
		const managedLeaf = this.getManagedLeaf(leaf);
		if (file) {
			managedLeaf[ModeManager.INITIAL_FILE_PROP] = file;
		} else {
			delete managedLeaf[ModeManager.INITIAL_FILE_PROP];
		}
	}

	private getAllEditorLeaves(): WorkspaceLeaf[] {
		return this.app.workspace.getLeavesOfType(TATEGAKI_PM_VIEW_TYPE);
	}

	private getAllReadingLeaves(): WorkspaceLeaf[] {
		return this.app.workspace.getLeavesOfType(TATEGAKI_READING_VIEW_TYPE);
	}

	private setupWorkspaceGuards(): void {
		this.disposeWorkspaceGuards();
		const enforce = () => this.scheduleEnforceSingleView();
		this.workspaceGuards.push(this.app.workspace.on("layout-change", enforce));
		const workspaceWithLeafEvents =
			this.app.workspace as WorkspaceWithLeafEvents;
		this.workspaceGuards.push(
			workspaceWithLeafEvents.on("leaf-open", enforce)
		);
		this.workspaceGuards.push(
			workspaceWithLeafEvents.on("leaf-detach", enforce)
		);
	}

	private disposeWorkspaceGuards(): void {
		while (this.workspaceGuards.length > 0) {
			const ref = this.workspaceGuards.pop();
			if (ref) {
				this.app.workspace.offref(ref);
			}
		}
	}

	private scheduleEnforceSingleView(): void {
		if (this.enforceTimer !== null) {
			return;
		}
		this.enforceTimer = window.setTimeout(() => {
			this.enforceTimer = null;
			this.applySingleViewConstraints();
		}, 16);
	}

	private clearEnforcementTimer(): void {
		if (this.enforceTimer !== null) {
			window.clearTimeout(this.enforceTimer);
			this.enforceTimer = null;
		}
	}

	private applySingleViewConstraints(): void {
		const leaves = this.getAllEditorLeaves().filter((leaf) => this.isLeafAvailable(leaf));

		if (leaves.length === 0) {
			this.primaryLeaf = null;
			return;
		}

		const recentLeaf = this.getMostRecentLeaf();

		let keepLeaf: WorkspaceLeaf | null = null;
		if (recentLeaf && leaves.includes(recentLeaf)) {
			keepLeaf = recentLeaf;
		} else if (this.isLeafAvailable(this.primaryLeaf) && this.primaryLeaf) {
			keepLeaf = this.primaryLeaf;
		} else {
			keepLeaf = leaves[0];
		}

		if (!keepLeaf) {
			return;
		}

		this.trackManagedLeaf(keepLeaf);

		// 現在アクティブなleafが閉じられる場合のみ keepLeaf へリダイレクトする。
		// ユーザーが別ノートを開いた場合（recentLeaf が Tategaki leaf でない）は
		// フォーカスを奪わない。
		// M4a (D-M4-11): a new writing mode view that is composing or holds text is not closed here (the notice says it once for its state); the constraint comes again with the next
		// event of the workspace, and closes it once it is ready.
		const leavesToClose = leaves.filter(leaf => leaf !== keepLeaf && !(leaf.view instanceof PmModeView && !leaf.view.requestLeave({ repeat: false })));
		const activeLeafIsBeingClosed =
			recentLeaf !== null && leavesToClose.includes(recentLeaf);

		for (const leaf of leavesToClose) {
			this.managedLeaves.delete(leaf);
			const managedLeaf = this.getManagedLeaf(leaf);
			delete managedLeaf.__tategakiManaged;
			delete managedLeaf.__tategakiPopout;
			try {
				void leaf.detach();
			} catch (error) {
				debugWarn("Tategaki: failed to close extra leaf", error);
			}
		}

		if (activeLeafIsBeingClosed) {
			this.app.workspace.setActiveLeaf(keepLeaf);
		}
	}

	private getMostRecentLeaf(): WorkspaceLeaf | null {
		return this.app.workspace.getMostRecentLeaf?.() ?? null;
	}

	private getReusableLeaf(popoutOnly = false): WorkspaceLeaf | null {
		if (this.isLeafAvailable(this.primaryLeaf)) {
			const isPopout = this.isPopoutLeaf(this.primaryLeaf);
			if ((!popoutOnly && !isPopout) || (popoutOnly && isPopout)) {
				return this.primaryLeaf;
			}
		}

		const candidates = this.getAllEditorLeaves();
		for (const leaf of candidates) {
			if (!this.isLeafAvailable(leaf)) continue;
			const isPopout = this.isPopoutLeaf(leaf);
			if (popoutOnly && !isPopout) continue;
			if (!popoutOnly && isPopout) continue;
			return leaf;
		}
		return null;
	}

	private isLeafAvailable(leaf: WorkspaceLeaf | null | undefined): leaf is WorkspaceLeaf {
		if (!leaf) return false;
		const container = this.getManagedLeaf(leaf).containerEl;
		return !!container?.isConnected;
	}

	private isPopoutLeaf(leaf: WorkspaceLeaf | null | undefined): boolean {
		return Boolean(leaf && this.getManagedLeaf(leaf).__tategakiPopout);
	}
}
