import {
	ItemView,
	Notice,
	setIcon,
	TFile,
	TFolder,
	type ViewStateResult,
	WorkspaceLeaf,
	normalizePath,
} from "obsidian";
import type TategakiV2Plugin from "../core/plugin";
import { setSanitizedHtml } from "../shared/html-fragment";
import { resolveAutoTcyDigitRange } from "../shared/aozora-tcy";
import {
	resolveEffectiveBookFrontmatterDisplayMode,
	resolveEffectiveBookHeadingPagination,
	type CommonSettings,
	type TategakiV2Settings,
} from "../types/settings";
import { BookPager, type BookOutlineItem } from "./book/book-pager";
import { ANCHOR_SAVE_QUIET_MS, parseBookAnchor, sameAnchorPlace, serializeBookAnchor } from "./book/anchor-relocate";
import type { BookAutoTcyOptions } from "./book/auto-tcy";
import type { BookAnchor } from "./book/book-position";
import { RenderScheduler, renderKeyFor } from "./book/render-schedule";
import { createBookWheelController } from "./book/wheel-navigation";
import { SettingsPanelModal } from "../shared/ui/settings-panel/settings-panel";
import { t } from "../shared/i18n";
import { getFrontmatterTitle as readFrontmatterTitle, getNoteDisplayTitle } from "../shared/note-title";
import { createViewHeaderActions, type ViewHeaderActionDefinition, type ViewHeaderActions } from "../wysiwyg/shared/view-header-actions";
import { createPmModeTabTitle, type PmModeTabTitle } from "../wysiwyg/pm-mode/obsidian/tab-title";
import { createReadingActionRow, type ReadingActionRow } from "./reading-actions-row";
import { normalizeReturnMode, type ReadingReturnMode } from "./reading-return";
import { hasPageFrame, PAGE_FRAME_CLASS } from "./page-frame";
import { FileSwitchModal } from "../shared/ui/file-switch-modal";
import { NewNoteModal } from "../shared/ui/new-note-modal";
import {
	extractFrontmatterBlock,
	normalizeMarkdownForBook,
	protectIndentation,
} from "./book-markdown";
import {
	parseFrontmatterBlock,
	type FrontmatterData,
} from "../shared/frontmatter";
import { debugError } from "../shared/logger";
import { windowDomHelpers } from "../shared/dom-helpers";

export const TATEGAKI_READING_VIEW_TYPE = "tategaki-reading-view";
const RECENT_FILE_LIMIT = 20;

type ReadingViewState = {
	filePath?: string;
	returnViewMode?: ReadingReturnMode;
	/** where the reader was (the tab restore: Obsidian saves the view's state and gives it back when the tab returns). Never written to data.json. */
	bookAnchor?: unknown;
};

/** A book that is being built while the one on screen stays (the swap). */
interface PendingBook {
	pager: BookPager | null;
	key: string;
	path: string;
	/** the place of the book on screen that this one was opened at (and will be moved to again if the reader moved meanwhile) */
	anchor: BookAnchor | null;
}

export class TategakiReadingView extends ItemView {
	private plugin: TategakiV2Plugin;
	private rootEl: HTMLElement | null = null;
	private hostEl: HTMLElement | null = null;
	/** B3 (D-B3-2): the five operations in Obsidian's view header, and (while the header is not shown) in a row above the book */
	private headerActions: ViewHeaderActions | null = null;
	private actionRow: ReadingActionRow | null = null;
	/** B3 (D-B3-3): the tab and the header show the note's title */
	private tabTitle: PmModeTabTitle | null = null;
	private outlinePanelEl: HTMLElement | null = null;
	private outlineItems: BookOutlineItem[] = [];
	private recentFilePaths: string[] = [];
	private recentFilePathsInitialized = false;
	private pager: BookPager | null = null;
	/** where the reader was when the book was torn down for a re-render (the new pager opens there) */
	private pendingAnchor: BookAnchor | null = null;
	/** the file the current pager shows */
	private pagerPath: string | null = null;
	private filePath: string | null = null;
	/** the mode the viewer was opened from (null: none; "back" decides when it is pressed, `reading-return.ts`) */
	private returnViewMode: ReadingReturnMode | null = null;
	private pendingState: ReadingViewState | null = null;
	private isReady = false;
	private renderToken = 0;
	private readonly renderScheduler = new RenderScheduler(
		{
			now: () => window.performance.now(),
			set: (callback, delayMs) => window.setTimeout(callback, delayMs),
			clear: (id) => window.clearTimeout(id),
		},
		() => {
			void this.render();
		},
	);
	/** what the shown book was built from (`renderKeyFor`): the same key means the same book */
	private renderKey: string | null = null;
	/** the book being built behind the shown one; it replaces it when its place is ready */
	private pending: PendingBook | null = null;
	/** the place the saved state of the tab holds (used once, by the first book of the tab, if the file is the same) */
	private stateAnchor: BookAnchor | null = null;
	private stateAnchorPath: string | null = null;
	private saveLayoutTimer: number | null = null;
	/** the place as last seen (JSON) and as last handed to Obsidian's layout save */
	private observedAnchor = "";
	private lastSavedAnchor = "";
	/** quiet time after the last change of the place before the layout is saved (a field so that a test can shorten it) */
	private saveQuietMs = ANCHOR_SAVE_QUIET_MS;
	/** one wheel controller for the life of the view: a gesture that is going on when a new book takes over from the old one goes on (its latch with it) */
	private readonly wheel = createBookWheelController();
	/** the first book was made while this view was not the active one (it did not take the focus): it takes it when the view becomes the active one */
	private focusWhenActive = false;

	constructor(leaf: WorkspaceLeaf, plugin: TategakiV2Plugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return TATEGAKI_READING_VIEW_TYPE;
	}

	getIcon(): string {
		return "book-open";
	}

	/** B3 (D-B3-3): the note's title (the frontmatter `title`, else the file's name), as the writing modes' tabs show it. */
	getDisplayText(): string {
		return getNoteDisplayTitle(this.app.metadataCache, this.getDisplayFile(), t("view.reading.display"));
	}

	/** The note the view is for (the tab's title follows it). */
	get currentFile(): TFile | null {
		return this.getDisplayFile();
	}

	getState(): Record<string, unknown> {
		return {
			filePath: this.filePath ?? undefined,
			returnViewMode: this.returnViewMode ?? undefined,
			// the reader's place, for the tab restore (a closed tab and a reopened note start at the top: that is a new view with no state)
			bookAnchor: serializeBookAnchor(this.currentAnchor()) ?? undefined,
		};
	}

	/** The place of the book on screen; before the first book is built, the one the saved state held. */
	private currentAnchor(): BookAnchor | null {
		if (this.pager && this.pagerPath !== null && this.pagerPath === this.filePath) return this.pager.getAnchor();
		if (this.stateAnchor && this.stateAnchorPath === this.filePath) return this.stateAnchor;
		return null;
	}

	/**
	 * The reader's place may have changed: once it has been quiet for `saveQuietMs` (10 s) after the last change, ask Obsidian to save the layout (it saves on
	 * its own at quit; this keeps the place after a crash too, without writing the layout, which is in the vault, at every page).
	 */
	private persistAnchorSoon(): void {
		const json = JSON.stringify(serializeBookAnchor(this.currentAnchor()));
		if (json === this.observedAnchor) return;
		this.observedAnchor = json;
		if (this.saveLayoutTimer !== null) window.clearTimeout(this.saveLayoutTimer);
		this.saveLayoutTimer = window.setTimeout(() => {
			this.saveLayoutTimer = null;
			if (this.observedAnchor === this.lastSavedAnchor) return;
			this.lastSavedAnchor = this.observedAnchor;
			this.app.workspace.requestSaveLayout();
		}, this.saveQuietMs);
	}

	setState(
		state: ReadingViewState,
		_result: ViewStateResult
	): Promise<void> {
		if (state?.filePath) {
			this.filePath = state.filePath;
		} else {
			this.filePath = null;
		}
		if (state?.returnViewMode) {
			this.returnViewMode = normalizeReturnMode(state.returnViewMode) ?? this.returnViewMode;
			this.refreshActions();
		}
		// the place of the saved state: only for the note it was taken in
		this.stateAnchor = parseBookAnchor(state?.bookAnchor);
		this.stateAnchorPath = this.filePath;
		if (!this.isReady) {
			this.pendingState = state;
			return Promise.resolve();
		}
		// (Obsidian writes the tab's title before the note is decided: the title is read again now)
		this.tabTitle?.refresh();
		this.scheduleRender();
		return Promise.resolve();
	}

	onOpen(): Promise<void> {
		const container = this.contentEl;
		container.empty();
		container.addClass("tategaki-reading-view-container");
		const win = container.ownerDocument.defaultView;
		// On a phone the view header floats over the content: the page keeps clear of it (a class and a custom property; the rules are in styles.css).
		const phoneQuery =
			"(hover: none) and (pointer: coarse) and (max-width: 700px)";
		const updateHeaderInset = (): void => {
			const headerEl = this.containerEl.querySelector<HTMLElement>(".view-header");
			const height = headerEl ? Math.ceil(headerEl.getBoundingClientRect().height) : 0;
			container.setCssProps({ "--tategaki-view-header-height": `${height}px` });
			container.classList.toggle("tategaki-reading-phone", win?.matchMedia(phoneQuery).matches ?? false);
		};
		updateHeaderInset();
		window.setTimeout(updateHeaderInset, 0);
		if (win) this.registerDomEvent(win, "resize", updateHeaderInset);
		const headerEl = this.containerEl.querySelector<HTMLElement>(".view-header");
		if (headerEl && win && typeof win.ResizeObserver === "function") {
			const observer = new win.ResizeObserver(() => {
				updateHeaderInset();
			});
			observer.observe(headerEl);
			this.register(() => observer.disconnect());
		}

		// B3 (D-B3-2): the five operations are in Obsidian's view header; while the header is not shown they are in a row above the book (`placeActions`).
		this.headerActions = createViewHeaderActions(this, this.actionDefinitions(), {
			keepFocus: true,
			onVisibilityChange: (visible) => this.placeActions(visible),
		});

		const contentArea = container.createDiv(
			"tategaki-reading-view-area"
		);

		this.rootEl = contentArea.createDiv("tategaki-reading-view-root");

		this.hostEl = this.rootEl.createDiv("tategaki-reading-view-host");
		// the page's frame (the first book is measured inside it)
		this.applyPageFrame();
		this.placeActions(this.headerActions.isVisible());

		this.isReady = true;

		if (this.pendingState?.filePath) {
			this.filePath = this.pendingState.filePath;
		}
		if (this.pendingState?.returnViewMode) {
			this.returnViewMode = normalizeReturnMode(this.pendingState.returnViewMode) ?? this.returnViewMode;
		}
		this.pendingState = null;
		// B3 (D-B3-3): Obsidian writes the view header's title (`load`) before `onOpen`, when the note is not decided: written once now, and the tab follows the note's title from here on.
		this.tabTitle = createPmModeTabTitle(this);
		this.tabTitle.refresh(true);
		this.refreshActions();
		this.recordRecentFile(this.getDisplayFile());
		this.registerEvent(
			this.app.workspace.on("file-open", (file: TFile | null) => {
				this.recordRecentFile(file);
			}),
		);
		// a leaf moved to a popout keeps this view: the book's observers, timers and listeners belong to the old window, so build it again in the new one
		this.registerEvent(
			this.app.workspace.on("layout-change", () => {
				if (this.pager?.isWindowStale()) {
					this.scheduleRender();
				}
			}),
		);
		// The book was made before Obsidian made this view the active one (it did not take the focus then): now it does, so the page keys come to the book
		// and not to the editor the focus was left in.
		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				if (!this.focusWhenActive || !this.pager || !this.isActiveView()) return;
				this.focusWhenActive = false;
				this.pager.focus();
			}),
		);

		if (!this.filePath) {
			window.setTimeout(() => {
					if (!this.filePath) {
						try {
							this.leaf.detach();
						} catch (_) {
							// noop: detach失敗は無視
						}
						return;
					}
				this.registerFileWatchers();
				this.scheduleRender();
			}, 0);
			return Promise.resolve();
		}

		this.registerFileWatchers();
		this.scheduleRender();
		return Promise.resolve();
	}

	onClose(): Promise<void> {
		this.clearRenderTimer();
		if (this.saveLayoutTimer !== null) {
			window.clearTimeout(this.saveLayoutTimer);
			this.saveLayoutTimer = null;
		}
		this.destroyPager();
		this.pendingAnchor = null;
		this.pagerPath = null;
		if (this.outlinePanelEl) {
			this.outlinePanelEl.remove();
			this.outlinePanelEl = null;
		}
		this.headerActions?.destroy();
		this.headerActions = null;
		this.actionRow?.destroy();
		this.actionRow = null;
		this.tabTitle = null;
		this.rootEl = null;
		this.hostEl = null;
		this.outlineItems = [];
		this.isReady = false;
		this.pendingState = null;
		this.returnViewMode = null;
		return Promise.resolve();
	}

	updateSettings(settings: TategakiV2Settings): Promise<void> {
		this.plugin.settings = settings;
		this.refreshActions();
		// (the frame is applied now: the book on screen lays itself out again in the new size, and the book that is built behind it is measured in it)
		this.applyPageFrame();
		this.scheduleRender();
		return Promise.resolve();
	}

	getCurrentFilePath(): string | null {
		return this.filePath;
	}

	getReturnViewMode(): ReadingReturnMode | null {
		return this.returnViewMode;
	}

	/**
	 * B3 (D-B3-2): the five operations, in the order they are to be seen from the left to the right: the writing direction, the file switch, back to the mode the viewer came from (where the new
	 * writing mode has the page viewer), the display settings, the outline. The same for the header and for the row above the book.
	 */
	private actionDefinitions(): ViewHeaderActionDefinition[] {
		const vertical = (): boolean => this.getEffectiveCommonSettings().writingMode === "vertical-rl";
		return [
			// (the icon shows the direction the note is in now, the label the one a press changes it to: as the new writing mode's)
			{ id: "writingMode", icon: () => (vertical() ? "arrow-down-up" : "arrow-left-right"), title: () => t(vertical() ? "toolbar.writingMode.toHorizontal" : "toolbar.writingMode.toVertical"), onClick: () => void this.toggleWritingMode() },
			{ id: "fileSwitch", icon: () => "folder-open", title: () => t("toolbar.fileSwitch"), onClick: () => this.openFileSwitcher() },
			// 1.6.0 S1 (D-S1-5): no "back" where the writing mode cannot run (it is decided once, when the plugin is loaded)
			...(this.returnTarget() === null ? [] : [{ id: "returnMode", icon: () => "user-round-pen", title: () => t("toolbar.reading.returnTo", { view: t("reading.returnLabel.pm") }), onClick: () => this.exitReadingView() }]),
			{ id: "settings", icon: () => "settings", title: () => t("common.displaySettings"), onClick: () => this.openSettingsPanel() },
			{ id: "outline", icon: () => "list-tree", title: () => t("toolbar.outline"), onClick: () => this.toggleOutlinePanel(), active: () => this.outlinePanelEl !== null },
		];
	}

	/**
	 * B3 round 3 (R8): the page's frame, as the display setting says (`hasPageFrame`). Framed: the book's host is inset in the root (the margins, shadow and the paper and outside colors are the
	 * new writing mode's: styles.css) and the book is laid out inside it; whole: as it was. The colors are the setting's (the paper is the background color, the outside the page background color).
	 */
	private applyPageFrame(): void {
		const root = this.rootEl;
		if (!root) return;
		const common = this.getEffectiveCommonSettings();
		root.classList.toggle(PAGE_FRAME_CLASS, hasPageFrame(common.pageScale));
		root.setCssProps({
			"--tategaki-reading-frame-outside": common.pageBackgroundColor,
			"--tategaki-reading-frame-paper": common.backgroundColor,
		});
	}

	/** The header was shown or hidden (or the view was made): the row above the book is there while the header is not. */
	private placeActions(headerVisible: boolean): void {
		const container = this.contentEl;
		if (headerVisible) {
			this.actionRow?.destroy();
			this.actionRow = null;
			return;
		}
		if (!this.actionRow && this.isViewOpen()) this.actionRow = createReadingActionRow(container, this.actionDefinitions());
	}

	private isViewOpen(): boolean {
		return this.headerActions !== null;
	}

	/** Read the buttons' icons, labels and states again (the writing direction, the mode "back" goes to, the outline panel). */
	private refreshActions(): void {
		this.headerActions?.refresh();
		this.actionRow?.refresh();
	}

	private async toggleWritingMode(): Promise<void> {
		const current = this.plugin.settings.common.writingMode;
		const next = current === "vertical-rl" ? "horizontal-tb" : "vertical-rl";
		try {
			await this.plugin.updateSettings({
				common: {
					...this.plugin.settings.common,
					writingMode: next,
				},
			});
		} catch (error) {
			debugError("[Tategaki] Failed to toggle writing mode", error);
			new Notice(t("notice.writingMode.toggleFailed"), 2500);
		}
	}

	private openSettingsPanel(): void {
		// B3 (D-B3-2): the display settings panel, as the new writing mode opens it (the page viewer's section is in it). A change reaches this view through the plugin's `updateSettings`, and the book is built again behind the one on screen.
		new SettingsPanelModal(
			this.app,
			this.plugin,
			async (newSettings) => {
				await this.plugin.updateSettings(newSettings);
			},
			{ mode: "reading" }
		).open();
	}

	private exitReadingView(): void {
		void this.returnToOriginView();
	}

	/** The mode "back" opens now, or null where it has none (`reading-return.ts`). */
	private returnTarget(): ReadingReturnMode | null {
		return this.plugin.modeManager.getReadingReturnTarget(this.returnViewMode);
	}

	private async returnToOriginView(): Promise<void> {
		const file = this.getDisplayFile();
		if (!file) {
			new Notice(t("notice.targetFileNotFound"), 2500);
			return;
		}
		await this.plugin.modeManager.returnFromReadingView(file, this.leaf, this.returnViewMode);
	}

	private toggleOutlinePanel(): void {
		if (!this.rootEl) {
			return;
		}
		if (this.outlinePanelEl) {
			this.outlinePanelEl.remove();
			this.outlinePanelEl = null;
			this.refreshActions();
			return;
		}

		const panel = this.rootEl.createDiv(
			"tategaki-reading-outline-panel"
		);
		this.outlinePanelEl = panel;
		this.renderOutline(panel);
		this.refreshActions();
	}

	private ensureRecentFilePathsInitialized(): void {
		if (this.recentFilePathsInitialized) return;
		this.recentFilePathsInitialized = true;
		const active = this.app.workspace.getActiveFile();
		if (active?.extension === "md") {
			this.pushRecentFilePath(active.path, false);
		}
		const current = this.getDisplayFile();
		if (current?.extension === "md") {
			this.pushRecentFilePath(current.path, true);
		}
	}

	private pushRecentFilePath(path: string, preferFront = true): void {
		const trimmed = String(path || "").trim();
		if (!trimmed) return;
		const existing = this.recentFilePaths.indexOf(trimmed);
		if (existing === 0 && preferFront) return;
		if (existing >= 0) {
			this.recentFilePaths.splice(existing, 1);
		}
		if (preferFront) {
			this.recentFilePaths.unshift(trimmed);
		} else {
			this.recentFilePaths.push(trimmed);
		}
		if (this.recentFilePaths.length > RECENT_FILE_LIMIT) {
			this.recentFilePaths.length = RECENT_FILE_LIMIT;
		}
	}

	private recordRecentFile(file: TFile | null): void {
		if (!file || file.extension !== "md") return;
		this.ensureRecentFilePathsInitialized();
		this.pushRecentFilePath(file.path, true);
	}

	private buildFileSwitchItems(): TFile[] {
		const files = this.app.vault.getMarkdownFiles();
		if (files.length === 0) return [];
		this.ensureRecentFilePathsInitialized();

		const fileMap = new Map<string, TFile>();
		for (const file of files) {
			fileMap.set(file.path, file);
		}

		const ordered: TFile[] = [];
		const used = new Set<string>();
		for (const path of this.recentFilePaths) {
			const file = fileMap.get(path);
			if (!file) continue;
			ordered.push(file);
			used.add(path);
		}

		for (const file of files) {
			if (used.has(file.path)) continue;
			ordered.push(file);
		}
		return ordered;
	}

	private openFileSwitcher(): void {
		const files = this.buildFileSwitchItems();
		const modal = new FileSwitchModal(
			this.app,
			files,
			(file) => {
				void this.switchToFile(file);
			},
			(input) => {
				this.openNewNoteModal(input);
			},
		);
		modal.open();
		if (files.length === 0) {
			new Notice(t("notice.switchableFilesNotFound"), 2000);
		}
	}

	private openNewNoteModal(initialValue = ""): void {
		const baseFolder = this.getDisplayFile()?.parent?.path ?? "";
		const modal = new NewNoteModal(
			this.app,
			{
				defaultFolder: baseFolder,
				initialValue,
			},
			(name) => {
				void this.createNewNote(name, baseFolder);
			},
		);
		modal.open();
	}

	private async createNewNote(
		name: string,
		baseFolder: string,
	): Promise<void> {
		const trimmed = name.trim();
		if (!trimmed) {
			new Notice(t("notice.fileNameRequired"), 2000);
			return;
		}
		const cleaned = trimmed.replace(/^[\\/]+/, "").replace(/^\.\//, "");
		const hasExtension = cleaned.toLowerCase().endsWith(".md");
		const fileName = hasExtension ? cleaned : `${cleaned}.md`;
		const joined = baseFolder ? `${baseFolder}/${fileName}` : fileName;
		const filePath = normalizePath(joined);
		const existing = this.app.vault.getAbstractFileByPath(filePath);
		if (existing instanceof TFile) {
			new Notice(t("notice.openExistingNote"), 2000);
			await this.switchToFile(existing);
			return;
		}
		const folderPath = filePath.split("/").slice(0, -1).join("/");
		if (folderPath) {
			const folder = this.app.vault.getAbstractFileByPath(folderPath);
			if (!folder) {
				try {
					await this.app.vault.createFolder(folderPath);
				} catch (error) {
					debugError(
						"[Tategaki Reading] Failed to create folder",
						error,
					);
					new Notice(t("notice.createFolderFailed"), 2500);
					return;
				}
			} else if (!(folder instanceof TFolder)) {
				new Notice(t("notice.invalidFolderName"), 2500);
				return;
			}
		}
		try {
			const file = await this.app.vault.create(filePath, "");
			await this.switchToFile(file);
		} catch (error) {
			debugError("[Tategaki Reading] Failed to create note", error);
			new Notice(t("notice.createNoteFailed"), 2500);
		}
	}

	private async switchToFile(file: TFile): Promise<void> {
		if (this.filePath === file.path) {
			new Notice(t("notice.fileAlreadyDisplayed"), 1500);
			return;
		}
		this.filePath = file.path;
		this.recordRecentFile(file);
		this.tabTitle?.refresh();
		await this.leaf.setViewState({
			type: TATEGAKI_READING_VIEW_TYPE,
			state: {
				filePath: file.path,
				returnViewMode: this.returnViewMode ?? undefined,
			},
			active: false,
		});
		this.scheduleRender();
	}

	private renderOutline(panel: HTMLElement): void {
		panel.empty();
		const header = panel.createDiv("tategaki-reading-outline-header");
		header.createSpan({ text: t("outline.title") });
		const closeBtn = header.createEl("button", {
			cls: "clickable-icon contenteditable-toolbar-button",
			attr: { "aria-label": t("common.close") },
		});
		setIcon(closeBtn, "x");
		closeBtn.addEventListener("click", (event) => {
			event.preventDefault();
			this.toggleOutlinePanel();
		});

		const list = panel.createDiv("tategaki-reading-outline-list");

		if (this.outlineItems.length === 0) {
			const empty = list.createDiv("tategaki-reading-outline-empty");
			empty.textContent = t("outline.empty");
			return;
		}

		for (const item of this.outlineItems) {
			const row = list.createDiv("tategaki-reading-outline-row");
			row.setCssProps({
				"--tategaki-reading-outline-indent": `${12 + Math.max(0, item.level - 1) * 12}px`,
			});
			row.textContent = item.text;
			row.addEventListener("click", (event) => {
				event.preventDefault();
				this.pager?.jumpToOutline(item);
			});
		}
	}

	private registerFileWatchers(): void {
		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file instanceof TFile && file.path === this.filePath) {
					// saved by someone (often the next pane, every few seconds): build again once the saves stop, and only if the book would differ
					this.scheduleRender(true);
				}
			})
		);
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				if (!(file instanceof TFile)) {
					return;
				}
				if (this.filePath && oldPath === this.filePath) {
					if (this.pagerPath === oldPath) this.pagerPath = file.path;
					// a book being built for the old name is for the new one now (its place would be lost at the swap otherwise)
					if (this.pending && this.pending.path === oldPath) this.pending.path = file.path;
					this.filePath = file.path;
					// (the vault's own rename event may come before this one: the title is read again with the new name)
					this.tabTitle?.refresh();
					void this.leaf.setViewState({
						type: TATEGAKI_READING_VIEW_TYPE,
						state: { filePath: file.path },
						active: false,
					});
					this.scheduleRender();
				}
			})
		);
		this.registerEvent(
			this.app.vault.on("delete", (file) => {
				if (!(file instanceof TFile)) {
					return;
				}
					if (this.filePath && file.path === this.filePath) {
						this.filePath = null;
						try {
							this.leaf.detach();
						} catch (_) {
							// noop: detach失敗は無視
						}
					}
				})
			);
	}

	private scheduleRender(afterModify = false): void {
		if (!this.isReady) {
			return;
		}
		if (afterModify) this.renderScheduler.requestAfterModify();
		else this.renderScheduler.request();
	}

	private clearRenderTimer(): void {
		this.renderScheduler.cancel();
	}

	private async render(): Promise<void> {
		const token = ++this.renderToken;
		if (!this.hostEl || !this.filePath) {
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(this.filePath);
		if (!(file instanceof TFile)) {
			this.destroyPager();
			this.hostEl.empty();
			return;
		}

		let content = "";
		try {
			content = await this.app.vault.read(file);
		} catch (error) {
			debugError("[Tategaki] Failed to read reading view file", error);
			return;
		}
		if (token !== this.renderToken) {
			return;
		}

		const settings = this.plugin.settings;
		const effectiveCommon = this.getEffectiveCommonSettings();
		// (a change of the effective settings that did not come through `updateSettings`, such as a theme: the frame follows it too)
		this.applyPageFrame();
		const { bodyHtml: snapshotHtml, frontmatterCoverHtml } =
			this.buildSnapshotHtmlParts(content, file.path, settings, effectiveCommon);

		// タイトルを取得（フロントマターのtitle、なければファイル名）
		const frontmatterTitle = this.getFrontmatterTitle(file);
		const title = frontmatterTitle ?? file.basename;

		// auto tate-chu-yoko: the same settings (and the same rule) as the writing modes; vertical writing only
		const wysiwyg = settings.wysiwyg;
		const digits = resolveAutoTcyDigitRange({ minDigits: wysiwyg.autoTcyMinDigits, maxDigits: wysiwyg.autoTcyMaxDigits });
		const autoTcy: BookAutoTcyOptions = {
			enabled: wysiwyg.enableAutoTcy === true && effectiveCommon.writingMode === "vertical-rl",
			minDigits: digits.minDigits,
			maxDigits: digits.maxDigits,
			digitsOnly: wysiwyg.autoTcyDigitsOnly === true,
		};

		// the same book as the one on screen (a save that changed nothing the book shows, a setting the book does not read): keep it, and the reader's page
		const key = renderKeyFor({
			path: file.path,
			title,
			bodyHtml: snapshotHtml,
			coverHtml: frontmatterCoverHtml ?? null,
			inputs: { common: effectiveCommon, preview: settings.preview, autoTcy },
		});
		const stale = this.pager?.isWindowStale() ?? false;
		// a book being made when the window changed was made for the window it left
		if (stale || this.pending?.pager?.isWindowStale()) this.cancelPendingBook();
		if (this.pager && !stale && this.pagerPath === file.path && this.renderKey === key) {
			// what is on screen is what this render would build: a book still being built for something older is not needed
			this.cancelPendingBook();
			return;
		}
		// the same book is already being built behind the shown one
		if (this.pending && this.pending.key === key && this.pending.path === file.path) return;

		// keep the reader's place across the re-render (a changed file, a changed setting): the old pager's anchor opens the new one; a tab that comes back
		// from a saved state opens at the place the state held
		const anchor = this.takePagerAnchor(file.path) ?? this.takeStateAnchor(file.path);
		this.cancelPendingBook();
		// Same note, a window that is still the same: the shown book stays on screen while the new one is built behind it (its place is found first), and the
		// new one replaces it when it is ready: no blank page between them. A different note, or a moved window, replaces it at once.
		const overlap = Boolean(this.pager) && !stale && this.pagerPath === file.path;
		if (!overlap) {
			this.destroyPager();
			this.hostEl.empty();
			this.outlineItems = [];
			if (this.outlinePanelEl) {
				this.renderOutline(this.outlinePanelEl);
			}
		}

		const entry: PendingBook = { pager: null, key, path: file.path, anchor };
		// the book on screen does not build further while its replacement is built (it would only hold memory twice over)
		if (overlap) this.pager?.pauseBuild();
		let readyBeforeReturn = false;
		// The view's first book (opened, restored with the tab, or the file switched in the view: not one built behind another) has the focus when this is
		// the active view, whatever holds it now: the editor it was opened from may still have it. A book built again does not take it from the next pane.
		const takeFocus = !overlap && this.isActiveView();
		try {
			entry.pager = new BookPager({
				container: this.hostEl,
				bodyHtml: snapshotHtml,
				frontmatterCoverHtml: frontmatterCoverHtml ?? null,
				writingMode: effectiveCommon.writingMode,
				settings: effectiveCommon,
				previewSettings: settings.preview,
				title,
				restoreAnchor: anchor,
				autoTcy,
				wheel: this.wheel,
				takeFocus,
				behind: overlap,
				onStateChange: () => this.persistAnchorSoon(),
				onOutline: (items) => {
					this.outlineItems = items;
					if (this.outlinePanelEl) {
						this.renderOutline(this.outlinePanelEl);
					}
				},
				onReady: () => {
					// it can be ready inside its own constructor (the place was in the first chunks), before the pager is in `entry`
					if (!entry.pager) readyBeforeReturn = true;
					else this.settleBook(entry);
				},
			});
		} catch (error) {
			debugError("[Tategaki] Failed to start reading view", error);
			entry.pager = null;
		}
		if (!entry.pager) {
			// the new book could not be built: the shown one (if any) stays, and builds again
			if (overlap) this.pager?.resumeBuild();
			if (!overlap) {
				this.pager = null;
				this.pagerPath = file.path;
				this.renderKey = null;
			}
			return;
		}
		if (!overlap) {
			this.pager = entry.pager;
			this.pagerPath = file.path;
			this.renderKey = key;
			// not the active view yet: the book takes the focus when the view becomes the active one
			this.focusWhenActive = !takeFocus;
			return;
		}
		this.pending = entry;
		if (readyBeforeReturn) this.settleBook(entry);
	}

	/**
	 * The new book has the place it was opened at. If the reader has moved in the book on screen since (page keys, the wheel, the scrubber, a link,
	 * the outline), the new book is moved to where the reader is now first, and the old one stays on screen until that page exists in the new one; the
	 * last place wins. Then it takes over.
	 */
	private settleBook(entry: PendingBook): void {
		if (this.pending !== entry || !entry.pager) return;
		const old = this.pager;
		// the window changed while this book was being made (a popout): neither book is for the window the view is in now: build again there
		if (entry.pager.isWindowStale() || old?.isWindowStale()) {
			this.cancelPendingBook();
			this.scheduleRender();
			return;
		}
		const now = old?.getAnchor() ?? null;
		if (!old || sameAnchorPlace(now, entry.anchor)) {
			this.completeBook(entry);
			return;
		}
		entry.anchor = now;
		if (now) entry.pager.retarget(now, () => this.settleBook(entry));
		else this.completeBook(entry);
	}

	/** The book built behind the shown one has its place: it takes over, and the old one is destroyed. */
	private completeBook(entry: PendingBook): void {
		if (this.pending !== entry || !entry.pager) return;
		this.pending = null;
		const old = this.pager;
		this.pager = entry.pager;
		this.pagerPath = entry.path;
		this.renderKey = entry.key;
		try {
			old?.destroy();
		} catch (_) {
			// noop: 破棄失敗は無視
		}
	}

	/** Is this view the one Obsidian has active (not a tab restored behind another, not the pane the writer left)? */
	private isActiveView(): boolean {
		return this.app.workspace.getActiveViewOfType(TategakiReadingView) === this;
	}

	private cancelPendingBook(): void {
		const pending = this.pending;
		this.pending = null;
		if (!pending?.pager) return;
		try {
			pending.pager.destroy();
		} catch (_) {
			// noop: 破棄失敗は無視
		}
		// the book on screen stays: it builds again
		this.pager?.resumeBuild();
	}

	/** The place the tab's saved state held, once (for the first book of the tab). */
	private takeStateAnchor(path: string): BookAnchor | null {
		const anchor = this.stateAnchorPath === path ? this.stateAnchor : null;
		this.stateAnchor = null;
		return anchor;
	}

	/** The reader's place in the current pager, if it shows the file about to be rendered (a different file opens at its start). */
	private takePagerAnchor(path: string): BookAnchor | null {
		if (this.pager && this.pagerPath === path) {
			this.pendingAnchor = this.pager.getAnchor();
		} else if (this.pagerPath !== path) {
			this.pendingAnchor = null;
		}
		return this.pendingAnchor;
	}

	/** Obsidian calls this when the view's size changes, including after it moved to another window. */
	onResize(): void {
		if (this.pager?.isWindowStale()) {
			// a popout: the pager's listeners, observers and timers belong to the old window; build a new one in this window
			this.scheduleRender();
		}
	}

	private destroyPager(): void {
		this.cancelPendingBook();
		if (!this.pager) {
			return;
		}
			try {
				this.pager.destroy();
			} catch (_) {
				// noop: 破棄失敗は無視
			}
			this.pager = null;
			this.renderKey = null;
			this.outlineItems = [];
			if (this.outlinePanelEl) {
				this.renderOutline(this.outlinePanelEl);
		}
	}

	private buildSnapshotHtmlParts(
		content: string,
		filePath: string,
		settings: TategakiV2Settings,
		common: CommonSettings
	): { bodyHtml: string; frontmatterCoverHtml: string | null } {
		const extracted = extractFrontmatterBlock(content);
		const enableRuby = settings.wysiwyg.enableRuby !== false;
		const protectedMarkdown = protectIndentation(extracted.body);
		const normalizedMarkdown = normalizeMarkdownForBook(
			protectedMarkdown,
			{
				enableRuby,
				contextFilePath: filePath,
				resolveImageSrc: (src, contextFilePath) =>
					this.resolveImageSrc(src, contextFilePath),
			}
		);

		const doc = this.containerEl.ownerDocument;
		const { frontmatter } = this.parseFrontmatter(content);

		// フロントマター要素を生成（設定が有効で内容がある場合）
		let frontmatterEl: HTMLElement | null = null;
		if (frontmatter && !settings.preview.hideFrontmatter) {
			frontmatterEl = this.renderFrontmatter(frontmatter, settings);
			if (frontmatterEl) {
				this.applyFrontmatterWritingMode(
					frontmatterEl,
					common.writingMode
				);
			}
		}

		// 本文 HTML を構築（見出し前改ページマークを付与）
		const proseMirror = windowDomHelpers(doc).createDiv();
		proseMirror.className = "tiptap ProseMirror";
		proseMirror.setAttribute("contenteditable", "false");
		setSanitizedHtml(proseMirror, normalizedMarkdown);

			// 見出しのページ扱い（新設定を優先）
			const { mode: effectiveMode, level: effectiveLevel } =
				resolveEffectiveBookHeadingPagination(settings.preview);

		if (effectiveMode !== "none" && effectiveLevel > 0) {
			for (let l = 1; l <= effectiveLevel; l++) {
				const headings = proseMirror.querySelectorAll<HTMLElement>(`h${l}`);
				headings.forEach((h) => {
					if (effectiveMode === "title-page") {
						h.setAttribute("data-tategaki-title-page", "true");
					} else {
						h.setAttribute("data-tategaki-page-break-before", "true");
					}
				});
			}
		}

		// 独立ページ分離モード（新設定を優先、旧設定もフォールバック）
			const fmDisplayMode = resolveEffectiveBookFrontmatterDisplayMode(
				settings.preview,
			);
		const useCoverPage =
			fmDisplayMode === "separate-page" && frontmatterEl !== null;

		if (useCoverPage && frontmatterEl) {
			// 独立ページのレイアウト
			const fmLayout = settings.preview.bookFrontmatterSeparatePageLayout ?? "normal";
			if (fmLayout === "center") {
				frontmatterEl.classList.add("tategaki-frontmatter-layout-center");
			}

			// 独立ページの文字方向
			const fmWritingMode = settings.preview.bookFrontmatterSeparatePageWritingMode ?? "inherit";
			if (fmWritingMode !== "inherit") {
				frontmatterEl.style.writingMode = fmWritingMode;
				frontmatterEl.setAttribute("data-tategaki-writing-mode", fmWritingMode);
				frontmatterEl.classList.add("tategaki-frontmatter-writing-override");
				if (fmWritingMode === "horizontal-tb") {
					frontmatterEl.classList.add("tategaki-frontmatter-horizontal");
				} else if (fmWritingMode === "vertical-rl") {
					frontmatterEl.classList.add("tategaki-frontmatter-vertical");
				}
			}

			// frontmatter は表紙ページ用 HTML として分離
			const coverWrapper = windowDomHelpers(doc).createDiv();
			coverWrapper.className = "tategaki-reading-view-snapshot tategaki-frontmatter-cover-snapshot";
			coverWrapper.appendChild(frontmatterEl);
			const frontmatterCoverHtml = coverWrapper.innerHTML;

			// 本文のみ
			const bodyWrapper = windowDomHelpers(doc).createDiv();
			bodyWrapper.className = "tategaki-reading-view-snapshot";
			bodyWrapper.appendChild(proseMirror);
			return { bodyHtml: bodyWrapper.innerHTML, frontmatterCoverHtml };
		}

		// 通常モード: frontmatter + 本文を結合
		const wrapper = windowDomHelpers(doc).createDiv();
		wrapper.className = "tategaki-reading-view-snapshot";
		if (frontmatterEl) {
			wrapper.appendChild(frontmatterEl);
		}
		wrapper.appendChild(proseMirror);
		return { bodyHtml: wrapper.innerHTML, frontmatterCoverHtml: null };
	}

	private resolveImageSrc(src: string, contextFilePath: string | null): string {
		const trimmed = String(src || "").trim();
		if (!trimmed) return trimmed;
		if (/^(https?:|data:|app:|obsidian:|file:)/i.test(trimmed)) {
			return trimmed;
		}
		const withoutFragment = trimmed.split("#")[0] ?? trimmed;
		const normalized = withoutFragment.replace(/^\.\//, "");
		if (!contextFilePath) {
			return trimmed;
		}
		const dest = this.app.metadataCache.getFirstLinkpathDest(
			normalized,
			contextFilePath
		);
		if (!dest) {
			return trimmed;
		}
		try {
			return this.app.vault.getResourcePath(dest);
		} catch (_) {
			return trimmed;
		}
	}

	private parseFrontmatter(content: string): {
		frontmatter: FrontmatterData | null;
		contentWithoutFrontmatter: string;
	} {
		return parseFrontmatterBlock(content);
	}

	private renderFrontmatter(
		data: FrontmatterData,
		settings: TategakiV2Settings
	): HTMLElement | null {
		const doc = this.containerEl.ownerDocument;
		const container = windowDomHelpers(doc).createDiv();
		container.className = "tategaki-frontmatter";

		let hasContent = false;

		const topAlignedContainer = windowDomHelpers(doc).createDiv();
		topAlignedContainer.className = "tategaki-frontmatter-top";
		container.appendChild(topAlignedContainer);

		if (data.title && settings.preview.showFrontmatterTitle) {
			const titleEl = windowDomHelpers(doc).createEl("h1");
			titleEl.className = "tategaki-frontmatter-title";
			titleEl.textContent = data.title;
			topAlignedContainer.appendChild(titleEl);
			hasContent = true;
		}

		if (data.subtitle && settings.preview.showFrontmatterSubtitle) {
			const subtitleEl = windowDomHelpers(doc).createEl("h2");
			subtitleEl.className = "tategaki-frontmatter-subtitle";
			subtitleEl.textContent = data.subtitle;
			topAlignedContainer.appendChild(subtitleEl);
			hasContent = true;
		}

		if (
			data.original_title &&
			settings.preview.showFrontmatterOriginalTitle
		) {
			const originalTitleEl = windowDomHelpers(doc).createEl("h2");
			originalTitleEl.className = "tategaki-frontmatter-original-title";
			originalTitleEl.textContent = data.original_title;
			topAlignedContainer.appendChild(originalTitleEl);
			hasContent = true;
		}

		const bottomAlignedContainer = windowDomHelpers(doc).createDiv();
		bottomAlignedContainer.className = "tategaki-frontmatter-bottom";
		container.appendChild(bottomAlignedContainer);

		if (data.author && settings.preview.showFrontmatterAuthor) {
			const authorEl = windowDomHelpers(doc).createEl("h4");
			authorEl.className = "tategaki-frontmatter-author";
			authorEl.textContent = data.author;
			this.applyFrontmatterInlineEndAlignment(authorEl);
			bottomAlignedContainer.appendChild(authorEl);
			hasContent = true;
		}

		if (data.co_authors && settings.preview.showFrontmatterCoAuthors) {
			for (const coAuthor of data.co_authors) {
				const coAuthorEl = windowDomHelpers(doc).createEl("h4");
				coAuthorEl.className = "tategaki-frontmatter-co-author";
				coAuthorEl.textContent = coAuthor;
				this.applyFrontmatterInlineEndAlignment(coAuthorEl);
				bottomAlignedContainer.appendChild(coAuthorEl);
				hasContent = true;
			}
		}

		if (data.translator && settings.preview.showFrontmatterTranslator) {
			const translatorEl = windowDomHelpers(doc).createEl("h5");
			translatorEl.className = "tategaki-frontmatter-translator";
			translatorEl.textContent = data.translator;
			this.applyFrontmatterInlineEndAlignment(translatorEl);
			bottomAlignedContainer.appendChild(translatorEl);
			hasContent = true;
		}

		if (
			data.co_translators &&
			settings.preview.showFrontmatterCoTranslators
		) {
			for (const coTranslator of data.co_translators) {
				const coTranslatorEl = windowDomHelpers(doc).createEl("h5");
				coTranslatorEl.className = "tategaki-frontmatter-co-translator";
				coTranslatorEl.textContent = coTranslator;
				this.applyFrontmatterInlineEndAlignment(coTranslatorEl);
				bottomAlignedContainer.appendChild(coTranslatorEl);
				hasContent = true;
			}
		}

		return hasContent ? container : null;
	}

	private applyFrontmatterInlineEndAlignment(element: HTMLElement): void {
		element.addClass("tategaki-frontmatter-inline-end");
	}

	private applyFrontmatterWritingMode(
		element: HTMLElement,
		writingMode: string
	): void {
		element.addClass("tategaki-frontmatter-writing-mode");
		element.style.writingMode = writingMode;
		// styles.css reads the mode from this attribute, not from `style` (1.5.1)
		element.setAttribute("data-tategaki-writing-mode", writingMode);
	}

	private getDisplayFile(): TFile | null {
		if (!this.filePath) {
			return null;
		}
		const abstract = this.app.vault.getAbstractFileByPath(this.filePath);
		return abstract instanceof TFile ? abstract : null;
	}

	private getFrontmatterTitle(file: TFile | null): string | null {
		return readFrontmatterTitle(this.app.metadataCache, file);
	}

	private getEffectiveCommonSettings(): CommonSettings {
		return this.plugin.getEffectiveCommonSettings();
	}
}
