import { PmModeView } from "../wysiwyg/pm-mode/obsidian/pm-mode-view";
import { TATEGAKI_PM_VIEW_TYPE, canOpenLegacyWritingMode, canOpenPmMode, resolvePmModePreference } from "../wysiwyg/pm-mode/obsidian/entry";
import { App, WorkspaceLeaf, EventRef, Notice, TFile } from "obsidian";
import { t } from "../shared/i18n";
import type { TategakiV2Settings } from "../types/settings";
import {
	LegacyCompatRedirectView,
	TIPTAP_COMPAT_VIEW_TYPE,
	TIPTAP_COMPAT_VIEW_TYPE_LEGACY,
} from "../wysiwyg/legacy-compat-redirect-view";
import {
	TategakiReadingView,
	TATEGAKI_READING_VIEW_TYPE,
} from "../preview/reading-view";
import { resolveReturnTarget, type ReadingReturnMode } from "../preview/reading-return";
import {
	SoTWysiwygView,
	TATEGAKI_SOT_WYSIWYG_VIEW_TYPE,
} from "../wysiwyg/sot-wysiwyg-view";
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
 * Tategaki のビュー（執筆・参照モード・新執筆モード・書籍モード）の管理クラス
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
	/** 1.5.0 A4 (D-A4-12): whether the legacy writing mode could be used at the last settings change (`this.settings` is the plugin's own object, written in place: the earlier value is kept here). */
	private legacyWasUsable: boolean;

	constructor(app: App, settings: TategakiV2Settings, plugin: TategakiV2Plugin) {
		this.app = app;
		this.settings = settings;
		this.plugin = plugin;
		this.legacyWasUsable = this.legacyUsable();
	}

	/** 1.5.0 A4 (D-A4-4): the legacy writing mode may be opened (the setting is on, or the writing mode cannot run here). */
	private legacyUsable(): boolean {
		return canOpenLegacyWritingMode(this.settings.enableLegacyWritingMode === true, this.plugin.pmModeCapabilities);
	}

	private unavailableNoticeShown = false;
	/** 1.5.0 A4 (D-A4-14, D-A4-7): the writing mode cannot run in this environment and an entry opens the legacy writing mode instead: told once in this session, with the reason. */
	private noteWritingModeUnavailable(): void {
		const capabilities = this.plugin.pmModeCapabilities;
		if (canOpenPmMode(capabilities) || this.unavailableNoticeShown) return;
		this.unavailableNoticeShown = true;
		new Notice(t("pm.notice.unavailable") + (capabilities.unavailableReason ?? ""), 5000);
	}

	/** 1.5.0 A4 (D-A4-4): the mode that opens for a saved preference: the writing mode, the page viewer, or the legacy writing mode (only where it may be used, or where the writing mode cannot run). */
	private resolveOpeningMode(mode: TategakiV2Settings["lastViewMode"] | undefined): ViewModeSelectionType {
		return resolvePmModePreference(mode ?? "pm", this.settings.enableLegacyWritingMode === true, this.plugin.pmModeCapabilities);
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
		// 互換モード（廃止）の leaf が workspace に残っているときの受け口。執筆・参照モードで開き直す（1.6.0 で消す）。
		for (const retiredType of [
			TIPTAP_COMPAT_VIEW_TYPE,
			TIPTAP_COMPAT_VIEW_TYPE_LEGACY,
		]) {
			if (!viewRegistry?.viewByType?.[retiredType]) {
				this.plugin.registerView(
					retiredType,
					(leaf) =>
						new LegacyCompatRedirectView(leaf, this.plugin, retiredType),
				);
			}
		}
		if (!viewRegistry?.viewByType?.[TATEGAKI_READING_VIEW_TYPE]) {
			this.plugin.registerView(
				TATEGAKI_READING_VIEW_TYPE,
				(leaf) => new TategakiReadingView(leaf, this.plugin)
			);
		}
		if (!viewRegistry?.viewByType?.[TATEGAKI_SOT_WYSIWYG_VIEW_TYPE]) {
			this.plugin.registerView(
				TATEGAKI_SOT_WYSIWYG_VIEW_TYPE,
				(leaf) => new SoTWysiwygView(leaf, this.plugin)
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
				showLegacy: this.legacyUsable(),
				placement: storedPlacement,
			});
			const result = await modal.openAndWait();
			if (!result.mode) {
				return;
			}
			this.openInNewWindow = result.openInNewWindow;
			this.openOnRightSide = result.openOnRightSide;
			this.nextViewMode = result.mode;

			// 配置設定とモード設定を保存
			await this.plugin.updateSettings({
				lastViewMode: result.mode,
				lastViewOpenPlacement: result.placement,
			});
		} else {
			this.openInNewWindow = storedPlacement === "window";
			this.openOnRightSide = storedPlacement === "right";
			this.nextViewMode = this.resolveOpeningMode(this.settings.lastViewMode);
		}
		// 1.5.0 A4 (D-A4-14): where the writing mode cannot run, the entry opens the legacy writing mode: said once in this session
		if (this.nextViewMode === "edit") this.noteWritingModeUnavailable();

		try {
			// 書籍モードの場合は toggleReadingView を呼び出す
			if (this.nextViewMode === "reading") {
				const file = this.app.workspace.getActiveFile();
				if (file) {
					await this.toggleReadingView(file, {
						openInNewWindow: this.openInNewWindow,
						openOnRightSide: this.openOnRightSide,
					});
					// 1.5.0 A4 (D-A4-3, D-A4-15): the one notice that the writing mode became the default, once a note is opened (no note: the mark is not used up)
					this.plugin.noteWritingModeDefault();
				}
			} else if (this.nextViewMode === "pm") {
				const file = this.resolveRetainedFile();
				if (file) {
					await this.openPmModeView(file, { openInNewWindow: this.openInNewWindow, openOnRightSide: this.openOnRightSide });
					this.plugin.noteWritingModeDefault();
				}
			} else {
				const file = this.resolveRetainedFile();
				if (!file) {
					return;
				}
				await this.openSoTWysiwygView(file, {
					openInNewWindow: this.openInNewWindow,
					openOnRightSide: this.openOnRightSide,
				});
				this.plugin.noteWritingModeDefault();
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
		// 1.5.0 A4 (D-A4-5, D-A4-12): the legacy writing mode's tabs close when it changes from usable to not usable (the setting is turned off while the writing mode can run), and only then: a legacy tab that is there
		// while it may not be used came back with the layout, and is waiting to be replaced by the writing mode's tab (`replaceLeafWith`); any other change of the settings leaves it alone. A view that has not opened yet
		// is skipped too (its replacement is reserved); one that is deferred in the background is closed (it holds nothing). Closing is the way a Tategaki view is always closed here (`detach` runs the view's `onClose`,
		// which writes what the legacy writing mode holds).
		const legacyUsable = this.legacyUsable();
		if (this.legacyWasUsable && !legacyUsable) {
			for (const leaf of this.app.workspace.getLeavesOfType(TATEGAKI_SOT_WYSIWYG_VIEW_TYPE)) {
				if (leaf.view instanceof SoTWysiwygView && !leaf.view.hasOpened()) continue;
				leaf.detach();
			}
		}
		this.legacyWasUsable = legacyUsable;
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

		// 既に執筆・参照モードのビューが開かれているかチェック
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
			await this.openReadingViewInLeaf(file, targetLeaf, options?.returnViewMode);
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
		returnViewMode?: ReadingReturnMode | null
	): Promise<void> {
		// M4a (D-M4-11): a new writing mode view in this leaf is replaced by this entry.
		if (leaf.view instanceof PmModeView && !leaf.view.requestLeave()) return;
		await leaf.setViewState({
			type: TATEGAKI_READING_VIEW_TYPE,
			// (no mode to go back to: the state has none, and "back" decides when it is pressed, `resolveReturnTarget`)
			state: returnViewMode ? { filePath: file.path, returnViewMode } : { filePath: file.path },
			active: true,
		});
		this.app.workspace.setActiveLeaf(leaf);
	}

	async openSoTWysiwygViewInLeaf(
		file: TFile,
		leaf: WorkspaceLeaf,
		options?: { front?: boolean }
	): Promise<void> {
		// M4a (D-M4-11): this entry replaces the leaf's view and closes the other Tategaki views.
		if (!this.mayLeavePmViews()) return;
		// 1.5.0 A4 (D-A4-19): `front: false` replaces the view without making the tab the active one (a tab that came back with the layout stays where it was)
		const front = options?.front !== false;
		this.prepareLeafInitialFile(leaf, file);
		await leaf.setViewState({
			type: TATEGAKI_SOT_WYSIWYG_VIEW_TYPE,
			active: front,
		});
		if (front) this.app.workspace.setActiveLeaf(leaf);
		this.trackManagedLeaf(leaf);
		this.applySingleViewConstraints();
	}

	/**
	 * B3 (D-B3-1): the new writing mode in this leaf (the page viewer's "back" for a viewer that was opened from it). The same steps as `openSoTWysiwygViewInLeaf`: the views that may not be left are asked first,
	 * the leaf gets the note, the one-view rule is applied. A new writing mode that cannot be opened (the setting is off, or the environment cannot run it) opens the current writing mode here instead.
	 */
	async openPmModeViewInLeaf(file: TFile, leaf: WorkspaceLeaf, options?: { front?: boolean }): Promise<void> {
		if (!canOpenPmMode(this.plugin.pmModeCapabilities)) {
			await this.openSoTWysiwygViewInLeaf(file, leaf, options);
			return;
		}
		if (!this.mayLeavePmViews()) return;
		const front = options?.front !== false;
		this.prepareLeafInitialFile(leaf, file);
		await leaf.setViewState({
			type: TATEGAKI_PM_VIEW_TYPE,
			active: front,
		});
		if (front) this.app.workspace.setActiveLeaf(leaf);
		this.trackManagedLeaf(leaf);
		this.applySingleViewConstraints();
	}

	/** 1.5.0 A4 (D-A4-4): whether the legacy writing mode may be opened now (a view of it that is restored, or asked for, asks this). */
	canUseLegacyWritingMode(): boolean {
		return this.legacyUsable();
	}

	/**
	 * 1.5.0 A4 (D-A4-5): a leaf whose view cannot go on (a restored legacy writing mode tab where it may not be used; a restored writing mode tab where it cannot run) gets the other mode's view for the same note.
	 * Obsidian calls a view's `onOpen` and `setState` from inside the leaf's own `setViewState`, and a `setViewState` called from there is ignored (the leaf is "working"): so the replacement is reserved for the next task, and
	 * tried again a limited number of times while the leaf is still working. A leaf that was closed or replaced before the reservation ran is left alone; one that cannot be replaced is closed (never an empty tab).
	 */
	replaceLeafWith(owner: unknown, file: TFile, leaf: WorkspaceLeaf, target: "pm" | "sot", attempt = 0): void {
		window.setTimeout(() => {
			if (leaf.view !== owner) return;
			if ((leaf as { working?: boolean }).working === true && attempt < REPLACE_RETRY_LIMIT) {
				this.replaceLeafWith(owner, file, leaf, target, attempt + 1);
				return;
			}
			void (async () => {
				// D-A4-19: the new tab comes to the front only where the tab it replaces was the one in front
				const front = this.app.workspace.getMostRecentLeaf() === leaf;
				try {
					if (target === "pm") await this.openPmModeViewInLeaf(file, leaf, { front });
					else await this.openSoTWysiwygViewInLeaf(file, leaf, { front });
				} catch (error) {
					debugWarn("Tategaki: failed to replace a leaf's view", error);
				}
				// D-A4-20: a leaf that still shows the view it was to replace (the open was ignored, or stopped by a view that holds text) is closed: no empty tab is left
				if (leaf.view === owner) {
					try {
						leaf.detach();
					} catch (_) {
						// noop
					}
				} else if (target === "pm") {
					// D-A4-15: the one notice of the default, once the note is open
					this.plugin.noteWritingModeDefault();
				}
			})();
		}, attempt === 0 ? 0 : REPLACE_RETRY_DELAY_MS);
	}

	/** B3 (D-B3-1), A4 (D-A4-4): the mode a page viewer that was opened from `mode` goes back to now (the writing mode where the legacy writing mode may not be used, `resolveReturnTarget`). The viewer's label and icon read it too. */
	getReadingReturnTarget(mode: ReadingReturnMode | null): ReadingReturnMode {
		return resolveReturnTarget(mode, canOpenPmMode(this.plugin.pmModeCapabilities), this.legacyUsable());
	}

	/** B3 (D-B3-1): the mode a page viewer goes back to, opened in the viewer's leaf. */
	async returnFromReadingView(file: TFile, leaf: WorkspaceLeaf, mode: ReadingReturnMode | null): Promise<void> {
		const target = this.getReadingReturnTarget(mode);
		if (target === "pm") await this.openPmModeViewInLeaf(file, leaf);
		else await this.openSoTWysiwygViewInLeaf(file, leaf);
	}

	async openSoTWysiwygView(
		file: TFile,
		options?: { openInNewWindow?: boolean; openOnRightSide?: boolean }
	): Promise<void> {
		// M4a (D-M4-11): opening a view reuses a Tategaki leaf or lets the single-view constraint close the others.
		if (!this.mayLeavePmViews()) return;
		this.openInNewWindow = options?.openInNewWindow ?? false;
		this.openOnRightSide = options?.openOnRightSide ?? true;

		if (this.openInNewWindow) {
			await this.openInPopout(TATEGAKI_SOT_WYSIWYG_VIEW_TYPE, file);
		} else {
			await this.openInPane(TATEGAKI_SOT_WYSIWYG_VIEW_TYPE, file);
		}

		this.openInNewWindow = false;
		this.openOnRightSide = true;
		this.applySingleViewConstraints();
	}

	async openPmModeView(file: TFile, options?: { openInNewWindow?: boolean; openOnRightSide?: boolean }): Promise<void> {
		if (!canOpenPmMode(this.plugin.pmModeCapabilities)) {
			this.noteWritingModeUnavailable();
			await this.openSoTWysiwygView(file, options);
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
		await this.openReadingViewInLeaf(file, leaf, options?.returnViewMode);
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
		return [
			...this.app.workspace.getLeavesOfType(TATEGAKI_SOT_WYSIWYG_VIEW_TYPE),
			...this.app.workspace.getLeavesOfType(TATEGAKI_PM_VIEW_TYPE),
		];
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
