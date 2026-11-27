import { resolvePmModeCapabilities, type PmModeCapabilities } from "../wysiwyg/pm-mode/obsidian/capabilities";
import { TATEGAKI_PM_VIEW_TYPE } from "../wysiwyg/pm-mode/obsidian/entry";
import { PmModeView } from "../wysiwyg/pm-mode/obsidian/pm-mode-view";
import { Notice, Platform, Plugin } from "obsidian";
import {
	CommonSettings,
	TategakiV2Settings,
	ThemePreset,
	validateV2Settings,
} from "../types/settings";
import { TategakiV2SettingTab } from "../shared/ui/settings-tab";
import { ModeManager } from "./mode-manager";
import {
	TIPTAP_COMPAT_VIEW_TYPE,
	TIPTAP_COMPAT_VIEW_TYPE_LEGACY,
} from "../wysiwyg/legacy-compat-redirect-view";
import { TATEGAKI_READING_VIEW_TYPE } from "../preview/reading-view";
import {
	SoTWysiwygView,
	TATEGAKI_SOT_WYSIWYG_VIEW_TYPE,
} from "../wysiwyg/sot-wysiwyg-view";
import { moveSyncBackupsToTrash } from "../shared/sync-backup";
import { debugWarn, debugError, setDebugLogging } from "../shared/logger";
import { showConfirmModal } from "../shared/ui/confirm-modal";
import { StatusBarOverlapController } from "../shared/ui/status-bar-overlap";
import { t } from "../shared/i18n";
import { registerPmModeDiagnostics } from "../wysiwyg/pm-mode/diagnostics";
import {
	ObsidianThemeFollower,
	deriveObsidianBaseValues,
	type ObsidianBaseValues,
} from "./obsidian-theme-follow";
import {
	OBSIDIAN_BODY_FONT,
	appliesTypography,
	firstRealFontName,
	planObsidianBaseApply,
	planObsidianFontMigration,
	planThemeApply,
	type ObsidianFontReading,
} from "./theme-apply";

type ObsidianSettingApi = {
	open?: () => void;
	openTabById?: (tabId: string) => void;
};

type ViewRegistryLike = {
	viewByType?: Record<string, unknown>;
};

type AppWithViewRegistry = typeof Plugin.prototype.app & {
	viewRegistry?: ViewRegistryLike;
};

function getViewRegistry(app: typeof Plugin.prototype.app): ViewRegistryLike | null {
	return (app as AppWithViewRegistry).viewRegistry ?? null;
}

/**
 * Tategaki Plugin v2.0 - メインプラグインクラス
 */
export default class TategakiV2Plugin extends Plugin {
	settings: TategakiV2Settings;
	public modeManager: ModeManager;
	pmModeCapabilities: PmModeCapabilities = { available: false, unavailableReason: "not-initialized", rangeDisplay: "rect-layer", scrollAnchoring: "degraded" };
	private settingsTab?: TategakiV2SettingTab;
	private statusBarOverlap: StatusBarOverlapController | null = null;
	/** 1.5.0 A0: 「Obsidian ベース」のテーマが Obsidian のテーマ・明暗の変化に追従する（`obsidian-theme-follow.ts`） */
	private themeFollower: ObsidianThemeFollower | null = null;
	/** 読み込んだ設定の「最後に使ったモード」が互換モード（廃止）だったか。通知の 1 度きりの判定に使う */
	private usedCompatModeBefore = false;

	async onload() {
		this.pmModeCapabilities = resolvePmModeCapabilities(window);
		// 既存のビューが残っている場合は強制クリーンアップ
		try {
			const existingPreviewLeaves = this.app.workspace.getLeavesOfType(
				"tategaki-preview-view",
			);
			const existingWysiwygLeaves = this.app.workspace.getLeavesOfType(
				"tategaki-wysiwyg-view",
			);
			const existingReadingLeaves = this.app.workspace.getLeavesOfType(
				TATEGAKI_READING_VIEW_TYPE,
			);
			const existingSoTLeaves = this.app.workspace.getLeavesOfType(
				TATEGAKI_SOT_WYSIWYG_VIEW_TYPE,
			);

			const existingPmLeaves = this.app.workspace.getLeavesOfType(TATEGAKI_PM_VIEW_TYPE);

			if (
				existingPreviewLeaves.length > 0 ||
				existingWysiwygLeaves.length > 0 ||
				existingReadingLeaves.length > 0 ||
				existingSoTLeaves.length > 0 ||
				existingPmLeaves.length > 0
			) {
				existingPreviewLeaves.forEach((leaf) => leaf.detach());
				existingWysiwygLeaves.forEach((leaf) => leaf.detach());
				existingReadingLeaves.forEach((leaf) => leaf.detach());
				existingSoTLeaves.forEach((leaf) => leaf.detach());
				existingPmLeaves.forEach((leaf) => leaf.detach());

				// レジストリからも削除を試行
				const viewRegistry = getViewRegistry(this.app);
				if (viewRegistry?.viewByType) {
					delete viewRegistry.viewByType[TATEGAKI_PM_VIEW_TYPE];
					delete viewRegistry.viewByType["tategaki-preview-view"];
					delete viewRegistry.viewByType["tategaki-wysiwyg-view"];
					delete viewRegistry.viewByType[TATEGAKI_READING_VIEW_TYPE];
					delete viewRegistry.viewByType[
						TATEGAKI_SOT_WYSIWYG_VIEW_TYPE
					];
				}

				// 少し待つ
				await new Promise((resolve) => window.setTimeout(resolve, 200));
			}
		} catch (error) {
			debugWarn("Tategaki: Error during pre-load cleanup", error);
		}

		// 設定を読み込み
		await this.loadSettings();

		// モードマネージャーを初期化
		this.modeManager = new ModeManager(this.app, this.settings, this);

		// 設定タブを追加
		this.settingsTab = new TategakiV2SettingTab(this.app, this);
		this.addSettingTab(this.settingsTab);

		// ビューを登録
		this.modeManager.registerViews();

		// コマンドを追加
		this.addCommands();

		// 開発用: 新執筆モードの計測 M1-5（commandを実行するまで何も動かない）。
		// 製品の bundle には入れない（esbuild の define で __TATEGAKI_DEV__ = false にすると、この if ごと tree shaking で落ちる）。
		// define のない build（試験が直接 bundle する場合）では開発用として扱う。
		if (typeof __TATEGAKI_DEV__ === "undefined" || __TATEGAKI_DEV__) {
			registerPmModeDiagnostics(this);
		}

		// 1.3.5 以前で互換モードを使っていた人に、廃止を 1 度だけ知らせる
		if (this.usedCompatModeBefore) {
			this.noteCompatModeRetired();
		}

		// リボンアイコンを追加
		this.addRibbonIcon("tally-4", t("command.openView"), () => {
			void this.modeManager.openView();
		});

		// ステータスバーが縦書きビューのスクロールバーを隠す件の対処
		this.setupStatusBarOverlap();

		// 「Obsidian ベース」のテーマが Obsidian のテーマ・明暗の変化に追従する（1.5.0 A0）
		this.setupObsidianThemeFollow();

		// 初期化完了
	}

	/**
	 * ステータスバーは main window にだけあり、mobile では表示されないので desktop だけで動かす。
	 */
	private setupStatusBarOverlap(): void {
		if (Platform.isMobile) return;
		const workspace = this.app.workspace;
		const controller = new StatusBarOverlapController(
			workspace.containerEl.ownerDocument,
			{
				subscribe: (refresh) => {
					const refs = [
						workspace.on("active-leaf-change", refresh),
						workspace.on("layout-change", refresh),
						workspace.on("css-change", refresh),
					];
					return () => refs.forEach((ref) => workspace.offref(ref));
				},
			},
		);
		this.statusBarOverlap = controller;
		this.register(() => {
			controller.destroy();
			if (this.statusBarOverlap === controller) {
				this.statusBarOverlap = null;
			}
		});
		workspace.onLayoutReady(() => {
			if (this.statusBarOverlap === controller) {
				controller.setMode(this.settings.statusBarOverlap);
			}
		});
	}

	/**
	 * 1.5.0 A0 (D-A0-1): `css-change` を聞き、「Obsidian ベース」のテーマのときだけ、まとめて 1 回、Obsidian の値を取り直す。
	 * 聞き始めるのはレイアウトの準備ができた後（起動中のテーマの読み込みで走らせない）。plugin を止めるときに、待っている timer も止める。
	 */
	private setupObsidianThemeFollow(): void {
		const workspace = this.app.workspace;
		const follower = new ObsidianThemeFollower({
			setTimeout: (callback, ms) => window.setTimeout(callback, ms),
			clearTimeout: (id) => window.clearTimeout(id),
			read: () => this.readObsidianBaseValues(),
			settings: () => this.settings,
			apply: (patch) => this.applyObsidianBaseFollow(patch),
			onError: (error) => debugWarn("Tategaki: following Obsidian's theme failed", error),
		});
		this.themeFollower = follower;
		this.register(() => {
			follower.dispose();
			if (this.themeFollower === follower) {
				this.themeFollower = null;
			}
		});
		workspace.onLayoutReady(() => {
			if (follower.isDisposed()) return;
			// A0b 7.2: what Obsidian has now is the baseline the follow compares the user's values with (it only reads).
			follower.rebase();
			// A0b 3.5: a user of "Obsidian base" has the fonts that were copied from Obsidian: while they are still what Obsidian has, they become references (once).
			void this.migrateObsidianFonts().catch((error) =>
				debugWarn("Tategaki: migrating the Obsidian fonts failed", error),
			);
			this.registerEvent(
				workspace.on("css-change", () => follower.schedule()),
			);
		});
	}

	/**
	 * 追従で変わった値を書く（D-A0-3）。設定の変更と同じ道（1 回保存して、開いている全部のビューへ配る）。
	 * `common` の変更は参照モードのページモードを切る決まり（`updateSettings`）なので、今の値を明示して、追従では切らない（新執筆モードの縦横の切り替えと同じ）。
	 */
	private async applyObsidianBaseFollow(
		patch: Partial<ObsidianBaseValues>,
	): Promise<void> {
		await this.patchCommonKeepingPageMode(patch);
	}

	private async patchCommonKeepingPageMode(
		patch: Partial<CommonSettings>,
	): Promise<void> {
		const { common, preview } = this.settings;
		await this.updateSettings({
			common: { ...common, ...patch },
			preview: { ...preview, pageModeEnabled: preview.pageModeEnabled },
		});
	}

	/**
	 * A0b 3.5: 「Obsidian ベース」を使っている人の fontFamily・headingFontFamily が、Obsidian から写した値（A0 までの追従が保っていた値）と同じなら、参照の形に置き換える。
	 * 違えば（利用者が選んだフォントなら）そのまま。レイアウトの準備の後に 1 回走る。置き換えた後の値は読み取った値と同じにならないので、2 回目は何もしない。
	 */
	async migrateObsidianFonts(): Promise<void> {
		const patch = planObsidianFontMigration(
			this.settings,
			this.readObsidianFontReading(),
		);
		if (patch) {
			await this.patchCommonKeepingPageMode(patch);
		}
	}

	onunload() {
		// モードマネージャーをクリーンアップ
		if (this.modeManager) {
			this.modeManager.cleanup();
		}

		// 追加の強制クリーンアップ
		try {
			// 全てのビューを閉じる
			const allPreviewLeaves = this.app.workspace.getLeavesOfType(
				"tategaki-preview-view",
			);
			const allWysiwygLeaves = this.app.workspace.getLeavesOfType(
				"tategaki-wysiwyg-view",
			);
			const allRetiredCompatLeaves = [
				...this.app.workspace.getLeavesOfType(TIPTAP_COMPAT_VIEW_TYPE),
				...this.app.workspace.getLeavesOfType(
					TIPTAP_COMPAT_VIEW_TYPE_LEGACY,
				),
			];
			const allReadingLeaves = this.app.workspace.getLeavesOfType(
				TATEGAKI_READING_VIEW_TYPE,
			);
			const allSoTLeaves = this.app.workspace.getLeavesOfType(
				TATEGAKI_SOT_WYSIWYG_VIEW_TYPE,
			);

			const allPmLeaves = this.app.workspace.getLeavesOfType(TATEGAKI_PM_VIEW_TYPE);
			// M4a (D-M4-12): unloading cannot be stopped. Each new writing mode view ends its composition while it is shown and tells what it still holds before its leaf is detached
			// (`modeManager.cleanup()` did it already for the views it knows; a view settles once).
			for (const leaf of allPmLeaves) if (leaf.view instanceof PmModeView) leaf.view.settleBeforeClose();
			allPmLeaves.forEach(leaf => leaf.detach());
			allPreviewLeaves.forEach((leaf) => leaf.detach());
			allWysiwygLeaves.forEach((leaf) => leaf.detach());
			allRetiredCompatLeaves.forEach((leaf) => leaf.detach());
			allReadingLeaves.forEach((leaf) => leaf.detach());
			allSoTLeaves.forEach((leaf) => leaf.detach());

			// ビューレジストリから削除
			const viewRegistry = getViewRegistry(this.app);
			if (viewRegistry?.viewByType) {
				delete viewRegistry.viewByType[TATEGAKI_PM_VIEW_TYPE];
				delete viewRegistry.viewByType["tategaki-preview-view"];
				delete viewRegistry.viewByType["tategaki-wysiwyg-view"];
				delete viewRegistry.viewByType[TIPTAP_COMPAT_VIEW_TYPE];
				delete viewRegistry.viewByType[TIPTAP_COMPAT_VIEW_TYPE_LEGACY];
				delete viewRegistry.viewByType[TATEGAKI_READING_VIEW_TYPE];
				delete viewRegistry.viewByType[TATEGAKI_SOT_WYSIWYG_VIEW_TYPE];
			}
		} catch (error) {
			debugWarn("Tategaki: Error during unload cleanup", error);
		}
	}

	/**
	 * コマンドを追加
	 */
	private addCommands(): void {
		this.addCommand({
			id: "pm-discard-composition",
			name: t("pm.command.discardComposition"),
			checkCallback: (checking) => {
				// 1.5.0 A5 (D-A5-11): in the palette only while the input surface has a composition (the notice of a stopped operation has the button; this is for one who missed it, and for the hotkey)
				const view = this.app.workspace.getActiveViewOfType(PmModeView);
				if (!view || view.isClosed() || !view.hasComposition()) return false;
				if (!checking) view.requestCompositionRecovery();
				return true;
			},
		});
		// ビューを開くコマンド（右に分割表示）
		this.addCommand({
			id: "open-view",
			name: t("command.openView"),
			callback: async () => {
				await this.modeManager.openView({ openOnRightSide: true });
			},
		});

		// 1.5.0 A5 (D-A5-13): the item moves are the legacy writing mode's only (A3a gave them to the writing mode too; the writing mode has its built-in keys, shown in the settings)
		this.addCommand({
			id: "sot-list-move-up",
			name: t("command.listMoveUp"),
			checkCallback: (checking) => this.runListMoveCommand("move-up", checking),
		});

		this.addCommand({
			id: "sot-list-move-down",
			name: t("command.listMoveDown"),
			checkCallback: (checking) => this.runListMoveCommand("move-down", checking),
		});

		// 1.5.0 A3a (D-A3-5, round 1 R5): the new writing mode's heading fold commands, registered with the others so that the hotkey settings and the palette list them from the start of the app; each is there only
		// while a view of the new writing mode is the active one, and has no default key
		this.addCommand({
			id: "pm-heading-fold-toggle",
			name: t("command.headingFoldToggle"),
			checkCallback: (checking) => this.runHeadingFoldCommand("toggle", checking),
		});

		this.addCommand({
			id: "pm-heading-fold-all",
			name: t("command.headingFoldAll"),
			checkCallback: (checking) => this.runHeadingFoldCommand("fold-all", checking),
		});

		// 1.5.0 A3c (D-A3c-1): the paragraph plain editing's switch, in the new writing mode's active view; no default key (Obsidian's guideline), the user may give one
		this.addCommand({
			id: "pm-plain-edit-toggle",
			name: t("command.paragraphPlainEdit"),
			checkCallback: (checking) => this.runPlainEditCommand(checking),
		});

		this.addCommand({
			id: "pm-heading-unfold-all",
			name: t("command.headingUnfoldAll"),
			checkCallback: (checking) => this.runHeadingFoldCommand("unfold-all", checking),
		});
	}

	private runPlainEditCommand(checking: boolean): boolean {
		const pm = this.app.workspace.getActiveViewOfType(PmModeView);
		if (!pm) return false;
		if (!checking) pm.togglePlainEdit();
		return true;
	}

	private runHeadingFoldCommand(kind: "toggle" | "fold-all" | "unfold-all", checking: boolean): boolean {
		const pm = this.app.workspace.getActiveViewOfType(PmModeView);
		if (!pm) return false;
		if (!checking) pm.runFoldCommand(kind);
		return true;
	}

	/**
	 * 1.5.0 A5 (D-A5-13): the item move commands are the legacy writing mode's (the legacy writing mode has no built-in key for it, so a key is given to the command). The writing mode moves the item by its own built-in keys
	 * (Cmd or Ctrl and the arrow keys: `listMoveKey`), always; the command is not there while a view of the writing mode is the active one. The ids are as they were (the keys given to them stay).
	 */
	private runListMoveCommand(action: "move-up" | "move-down", checking: boolean): boolean {
		const view = this.app.workspace.getActiveViewOfType(SoTWysiwygView);
		if (!view) return false;
		if (!checking) view.runListOutlinerAction(action);
		return true;
	}

	async moveSyncBackupsToTrash(): Promise<void> {
		const ok = await showConfirmModal(this.app, {
			title: t("plugin.syncBackupTrash.title"),
			message: t("plugin.syncBackupTrash.message"),
			confirmText: t("plugin.syncBackupTrash.confirm"),
			cancelText: t("common.cancel"),
			confirmIsWarning: true,
		});
		if (!ok) {
			return;
		}
		try {
			const result = await moveSyncBackupsToTrash(this.app);
			if (result === "none") {
				new Notice(t("plugin.notice.syncBackup.none"), 2500);
				return;
			}
			if (result === "system") {
				new Notice(t("plugin.notice.syncBackup.movedSystem"), 3000);
			} else {
				new Notice(t("plugin.notice.syncBackup.movedDotTrash"), 3500);
			}
		} catch (error) {
			debugError(
				"Tategaki: failed to move sync backups to trash",
				error,
			);
			new Notice(t("plugin.notice.syncBackup.moveFailed"), 3500);
		}
	}

	/**
	 * Obsidian のプラグイン設定タブを開く（内部 API 経由）
	 */
	openPluginSettings(): void {
		const setting = (
			this.app as typeof this.app & { setting?: ObsidianSettingApi }
		).setting;
		if (typeof setting?.open === "function") {
			setting.open();
		}
		if (typeof setting?.openTabById === "function") {
			setting.openTabById(this.manifest.id);
		}
	}

	/**
	 * 設定を読み込み
	 */
	async loadSettings() {
		const stored: unknown = (await this.loadData()) ?? {};
		this.settings = validateV2Settings(stored);
		setDebugLogging(!!this.settings.common.debugLogging);
		// 1.4.0 で互換モードを廃止した。validateV2Settings は "compat" を "pm"（執筆モード）にするので、元の値をここで覚える。
		this.usedCompatModeBefore =
			(stored as { lastViewMode?: unknown }).lastViewMode === "compat";
	}

	/**
	 * 互換モードは 1.4.0 で廃止した。使っていた人（最後に使ったモードが互換、または互換の leaf が残っていた）に 1 度だけ知らせ、
	 * 出したことを設定に記録する。
	 */
	noteCompatModeRetired(): void {
		if (this.settings.compatModeRetiredNoticeShown) return;
		this.settings.compatModeRetiredNoticeShown = true;
		new Notice(t("notice.compatMode.retired"), 10000);
		void this.saveSettings();
	}

	/**
	 * 1.5.0 A4 (D-A4-3): 執筆モードが既定になったことを、1.4.x で旧執筆モードを使っていた人に 1 度だけ知らせる。印（`writingModeDefaultNoticeShown`）が false（まだ出していない）のときだけ出し、出したことを設定に記録する。
	 * 新しく入れた人・最初から執筆モードの人は未設定なので出さない。
	 */
	noteWritingModeDefault(): void {
		if (this.settings.writingModeDefaultNoticeShown !== false) return;
		this.settings.writingModeDefaultNoticeShown = true;
		new Notice(t("notice.writingModeDefault"), 12000);
		void this.saveSettings();
	}

	/**
	 * 設定を保存
	 */
	async saveSettings() {
		await this.saveData(this.settings);
	}

	/**
	 * 設定を更新
	 */
	async updateSettings(changes: Partial<TategakiV2Settings>) {
		const nextChanges: Partial<TategakiV2Settings> = { ...changes };
		const commonChanged = nextChanges.common !== undefined;
		const currentPreview = this.settings.preview;
		const currentCommon = this.settings.common;
		const previewChanges = nextChanges.preview;
		const hasExplicitPageModeSetting =
			previewChanges &&
			(Object.prototype.hasOwnProperty.call(
				previewChanges,
				"pageModeEnabled",
			) as boolean);

		if (
			commonChanged &&
			currentPreview.pageModeEnabled &&
			!hasExplicitPageModeSetting
		) {
			nextChanges.preview = {
				...currentPreview,
				...previewChanges,
				pageModeEnabled: false,
			};
		}

		this.settings = Object.assign(this.settings, nextChanges);
		if (nextChanges.preview) {
			this.settings.preview = Object.assign(
				{},
				currentPreview,
				nextChanges.preview,
			);
		}
		if (nextChanges.common) {
			this.settings.common = Object.assign(
				{},
				currentCommon,
				nextChanges.common,
			);
		}
		if (nextChanges.autoHideToolbar !== undefined || nextChanges.toolbarSingleRow !== undefined) {
			this.settingsTab?.refreshToolbarSettings(this.settings);
		}
		await this.saveSettings();
		setDebugLogging(!!this.settings.common.debugLogging);
		this.statusBarOverlap?.setMode(this.settings.statusBarOverlap);

		// モードマネージャーに設定変更を通知
		await this.modeManager.onSettingsChanged(this.settings);
	}

	/**
	 * テーマを保存
	 */
	async saveTheme(theme: ThemePreset): Promise<void> {
		// 既存のテーマIDをチェック
		const existingIndex = this.settings.themes.findIndex(
			(t) => t.id === theme.id,
		);

		if (existingIndex >= 0) {
			// 既存のテーマを更新
			this.settings.themes[existingIndex] = theme;
		} else {
			// 新しいテーマを追加
			this.settings.themes.push(theme);
		}

		await this.saveSettings();
	}

	/**
	 * RGB色を16進数に変換
	 */
	private rgbToHex(rgb: string): string {
		// rgb(r, g, b) または rgba(r, g, b, a) の形式から数値を抽出
		const match = rgb.match(/\d+/g);
		if (!match || match.length < 3) {
			return rgb;
		}

		const r = parseInt(match[0]);
		const g = parseInt(match[1]);
		const b = parseInt(match[2]);

		// 16進数に変換
		const toHex = (n: number) => {
			const hex = n.toString(16);
			return hex.length === 1 ? "0" + hex : hex;
		};

		return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
	}

	/**
	 * 本体の window の document（1.5.0 A0 D-A0-4）。Obsidian の値は、今どの window が前にあるかに関わらず、ここで測る（popout の CSS は追いつくのが遅れうる）。
	 */
	private getMainDocument(): Document {
		return this.app.workspace.containerEl.ownerDocument;
	}

	/**
	 * CSS変数から実際の色値を取得（16進数形式に変換）
	 */
	private getCssVariableColor(varName: string): string {
		// CSS変数の形式をチェック
		if (!varName.startsWith("var(")) {
			return varName;
		}

		// var(--variable-name) から --variable-name を抽出
		const variableName = varName.slice(4, -1).trim();

		// 一時的な要素を作成してCSS変数の色を適用
		const tempElement = createDiv();
		tempElement.style.color = `var(${variableName})`;
		this.getMainDocument().body.appendChild(tempElement);

		// 計算済みスタイルからRGB値を取得
		const computedColor = getComputedStyle(tempElement).color;

		// 要素を削除
		this.getMainDocument().body.removeChild(tempElement);

		// RGB形式を16進数に変換
		if (computedColor && computedColor.startsWith("rgb")) {
			const hex = this.rgbToHex(computedColor);
			return hex || varName;
		}

		return computedColor || varName;
	}

	/**
	 * CSS変数から実際のフォント名を取得
	 */
	private getCssVariableFont(varName: string): string {
		// CSS変数の形式をチェック
		if (!varName.startsWith("var(")) {
			return varName;
		}

		// var(--variable-name) から --variable-name を抽出
		const variableName = varName.slice(4, -1).trim();

		// 一時的な要素を作成してCSS変数のフォントを適用
		const tempElement = createDiv();
		tempElement.style.fontFamily = `var(${variableName})`;
		this.getMainDocument().body.appendChild(tempElement);

		// 計算済みスタイルからフォント名を取得
		const computedFont = getComputedStyle(tempElement).fontFamily;

		// 要素を削除
		this.getMainDocument().body.removeChild(tempElement);

		return computedFont || varName;
	}

	/**
	 * Obsidianテーマから見出しのスタイル（色・フォント）を取得
	 * 実際のh1要素を作成してcomputedStyleから取得する
	 */
	private getHeadingStyleFromObsidian(): {
		color: string;
		fontFamily: string;
	} {
		// Obsidianのエディタコンテナを探す（本体のwindowのdocumentで。popoutにエディタがなくても、1.3.5と同じ本体のエディタで測る）
		const mainDocument = this.getMainDocument();
		const editorContainer =
			mainDocument.querySelector(".markdown-source-view") ||
			mainDocument.querySelector(".markdown-preview-view") ||
			mainDocument.body;

		// 一時的なh1要素を作成
		const tempH1 = createEl("h1");
		tempH1.textContent = "Test";
		tempH1.classList.add("tategaki-hidden-probe");

		// エディタコンテナに追加してObsidianのテーマスタイルを適用
		editorContainer.appendChild(tempH1);

		// computedStyleから色とフォントを取得
		const computedStyle = getComputedStyle(tempH1);
		const color = computedStyle.color;
		const fontFamily = computedStyle.fontFamily;

		// 要素を削除
		editorContainer.removeChild(tempH1);

		// 色をRGBから16進数に変換
		let hexColor = "";
		if (color && color.startsWith("rgb")) {
			hexColor = this.rgbToHex(color) || "";
		} else if (color) {
			hexColor = color;
		}

		return {
			color: hexColor,
			fontFamily: fontFamily || "",
		};
	}

	/**
	 * 「Obsidian ベース」のテーマが Obsidian から読む値（本文のフォント・色・背景・アクセント色・見出しの色とフォント）を、今の Obsidian の CSS から取り直す。
	 * 「再適用」（`loadTheme`）と追従（`setupObsidianThemeFollow`）の両方が使う。
	 */
	readObsidianBaseValues(): ObsidianBaseValues {
		// Obsidianテーマから見出しのスタイルを取得
		const headingStyle = this.getHeadingStyleFromObsidian();
		return deriveObsidianBaseValues({
			textNormal: this.getCssVariableColor("var(--text-normal)"),
			backgroundPrimary: this.getCssVariableColor(
				"var(--background-primary)",
			),
			backgroundSecondary: this.getCssVariableColor(
				"var(--background-secondary)",
			),
			textAccent: this.getCssVariableColor("var(--text-accent)"),
			headingColor: headingStyle.color,
		});
	}

	/** A0b: Obsidian のフォント（本文と h1）の今の値。「Obsidian ベース」の移行が、A0 までに写した値と同じかを見るのに使う。 */
	readObsidianFontReading(): ObsidianFontReading {
		return {
			bodyFont: this.getCssVariableFont(OBSIDIAN_BODY_FONT),
			headingFont: this.getHeadingStyleFromObsidian().fontFamily,
		};
	}

	/** A0b: 「Obsidian の本文フォント（今は ○○）」に出す名前（`'??'` の穴埋めを飛ばした最初の実在の名前）。 */
	describeObsidianBodyFont(): string {
		return firstRealFontName(this.getCssVariableFont(OBSIDIAN_BODY_FONT));
	}

	/**
	 * テーマを読み込んで適用
	 */
	async loadTheme(themeId: string): Promise<void> {
		if (themeId === "obsidian-base") {
			// Obsidianベーステーマに戻す
			this.settings.activeTheme = "obsidian-base";

			// ObsidianのCSS変数から色を取得し、common設定に適用（追従 `setupObsidianThemeFollow` と同じ読み方・同じ計算）。
			// A0b: 文字サイズ 16・行間 1.6 の固定値は書かない。フォントは「テーマを切り替えたときに書体も切り替える」が ON のときだけ、Obsidian のフォントへの参照にする。
			const values = this.readObsidianBaseValues();
			await this.updateSettings({
				activeTheme: "obsidian-base",
				common: {
					...this.settings.common,
					...planObsidianBaseApply(
						values,
						appliesTypography(this.settings),
					),
				},
			});
			// A0b 7.2: what was just written is what Obsidian has: the follow takes it as its baseline.
			this.themeFollower?.rebase(values);
			return;
		}

		const theme = this.settings.themes.find((t) => t.id === themeId);
		if (!theme) {
			debugError(`テーマが見つかりません: ${themeId}`);
			return;
		}

		// テーマ設定をcommon設定に適用。A0b: スイッチが OFF のときは色だけ（保存された書体は消さない）、ON のときは色と書体の両方（今までと同じ）。
		// 見出し設定がundefinedの場合は空文字（本文と同じ）を明示的に設定
		await this.updateSettings({
			activeTheme: themeId,
			common: {
				...this.settings.common,
				...planThemeApply(
					theme,
					appliesTypography(this.settings) ? "all" : "colors",
					this.settings.common,
				),
			},
		});
		// A0b 7.2: after a theme is applied the follow looks at Obsidian again (it only reads).
		this.themeFollower?.rebase();
	}

	/**
	 * A0b 7.1(7): 「書体を適用」。スイッチが OFF のままでも、今選んでいるテーマの書体（フォント・文字サイズ・行間・文字間・ルビ・見出しの書体と配置）を 1 回だけ適用する。色には触れない。
	 * 「Obsidian ベース」と色だけのテーマには保存された書体がないので何もしない（false）。
	 */
	async applyThemeTypography(): Promise<boolean> {
		const theme = this.settings.themes.find(
			(t) => t.id === this.settings.activeTheme,
		);
		if (!theme || theme.colorsOnly === true) return false;
		await this.updateSettings({
			common: {
				...this.settings.common,
				...planThemeApply(theme, "typography", this.settings.common),
			},
		});
		return true;
	}

	/**
	 * テーマ一覧を取得
	 */
	getThemes(): ThemePreset[] {
		return this.settings.themes;
	}

	/**
	 * アクティブなテーマIDを取得
	 */
	getActiveThemeId(): string {
		return this.settings.activeTheme;
	}

	/**
	 * テーマを削除
	 */
	async deleteTheme(themeId: string): Promise<void> {
		// obsidian-baseは削除できない
		if (themeId === "obsidian-base") {
			debugError("Obsidianベーステーマは削除できません");
			return;
		}

		// テーマを削除
		this.settings.themes = this.settings.themes.filter(
			(t) => t.id !== themeId,
		);

		// 削除したテーマがアクティブだった場合、obsidian-baseに戻す
		if (this.settings.activeTheme === themeId) {
			await this.loadTheme("obsidian-base");
		} else {
			await this.saveSettings();
		}
	}

	/**
	 * 現在の設定から新しいテーマを作成
	 */
	async createThemeFromCurrentSettings(
		name: string,
		description?: string,
	): Promise<ThemePreset> {
		const safeDescription = description ?? t("theme.userCreatedDescription");
		const themeId = `theme-${Date.now()}`;

		// 実効設定を取得（temporaryOverridesも考慮）
		const effectiveSettings = this.getEffectiveCommonSettings();

		const newTheme: ThemePreset = {
			id: themeId,
			name: name,
			description: safeDescription,
			mode: "custom",
			settings: {
				fontFamily: effectiveSettings.fontFamily,
				fontSize: effectiveSettings.fontSize,
				lineHeight: effectiveSettings.lineHeight,
				letterSpacing: effectiveSettings.letterSpacing,
				rubySize: effectiveSettings.rubySize,
				headingFontFamily: effectiveSettings.headingFontFamily,
				headingMarginAfter: effectiveSettings.headingMarginAfter,
				headingDividerLevels: { ...effectiveSettings.headingDividerLevels },
				headingAlign: effectiveSettings.headingAlign,
				colors: {
					text: effectiveSettings.textColor,
					background: effectiveSettings.backgroundColor,
					pageBackground: effectiveSettings.pageBackgroundColor,
					accent: effectiveSettings.accentColor,
					headingText: effectiveSettings.headingTextColor,
				},
				spacing: {
					paragraphSpacing: 1.5, // デフォルト値
					headingSpacing: effectiveSettings.headingSpacing,
				},
			},
		};

		await this.saveTheme(newTheme);
		await this.loadTheme(themeId);

		return newTheme;
	}

	/**
	 * 実効設定を取得。1.5.0 A0b: `temporaryOverrides`（一時的な上書き）を廃止したので、実効設定は common そのもの。
	 * （多くの view がこの名前で受け取るので、名前は残している。）
	 */
	getEffectiveCommonSettings(): CommonSettings {
		return this.settings.common;
	}

	// toggleControlPanelVisibility は削除されました
}
