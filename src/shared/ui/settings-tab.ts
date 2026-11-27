import { App, PluginSettingTab, Setting, Notice, Platform, type ToggleComponent } from "obsidian";
import TategakiV2Plugin from "../../core/plugin";
import { TategakiV2Settings, isStatusBarOverlapMode } from "../../types/settings";
import { openExternalUrl } from "../open-external-url";
import { hasSyncBackups } from "../sync-backup";
import { t } from "../i18n";
import { writingModeKeyRows } from "../writing-mode-keys";

const RELEASE_URL =
	"https://github.com/cat-left-paw/tategaki-plugin-release/releases";

export const BUG_REPORT_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdcUf-N771k0xvojAsWbVelVUveU_lIXSTAhb7cKHGDMv7QGg/viewform?usp=header";
export const FEEDBACK_URL = "https://docs.google.com/forms/d/e/1FAIpQLSfmVcB7KM1SEAPHKeFDigY8UcxDVylzQ4HfYkzZt2B4qdn5VA/viewform?usp=header";
const FUNDING_URL = "https://buymeacoffee.com/hidarite";

export class TategakiV2SettingTab extends PluginSettingTab {
	plugin: TategakiV2Plugin;
	private autoHideToolbarToggle?: ToggleComponent;
	private singleRowToolbarToggle?: ToggleComponent;
	private refreshingToolbarSettings = false;

	refreshToolbarSettings(settings: TategakiV2Settings): void {
		// Obsidian calls onChange synchronously when setValue changes a toggle.
		this.refreshingToolbarSettings = true;
		try {
			this.autoHideToolbarToggle?.setValue(settings.autoHideToolbar === true);
			this.singleRowToolbarToggle?.setValue(settings.toolbarSingleRow === true);
		} finally {
			this.refreshingToolbarSettings = false;
		}
	}

	constructor(app: App, plugin: TategakiV2Plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		this.addSectionHeading(containerEl, t("settings.section.main"));

		// 1.5.0 A5 (D-A5-14): the general settings, the writing mode's keys, the support and the legacy writing mode. The typewriter and the themes are in the display settings panel only.
		this.addModeSettings(this.plugin.settings);
		this.addWritingModeKeysSection();
		this.addSupportSection();
		this.addLegacyWritingModeSettings(this.plugin.settings);
	}

	/**
	 * 1.5.0 A4 (D-A4-6): the legacy writing mode (what was the writing and reading mode until 1.4.x), a section near the end. Its only setting is the switch that turns it on: the rows that only it reads
	 * (the selection mode, the IME offsets) are in the display settings panel, which shows them only for a view of the legacy writing mode. Where the writing mode cannot run, the legacy writing mode is used
	 * whatever the switch says (the switch is shown on and cannot be changed, with the reason).
	 */
	private addLegacyWritingModeSettings(settings: TategakiV2Settings): void {
		const { containerEl } = this;
		this.addSectionHeading(containerEl, t("settings.section.legacyWritingMode"));
		const capabilities = this.plugin.pmModeCapabilities;
		const forced = !capabilities.available;
		new Setting(containerEl)
			.setName(t("settings.legacyWritingMode.name"))
			.setDesc(forced ? t("settings.legacyWritingMode.forced") + (capabilities.unavailableReason ?? "") : t("settings.legacyWritingMode.desc"))
			.addToggle(toggle => {
				toggle.setValue(forced ? true : settings.enableLegacyWritingMode === true).setDisabled(forced).onChange(async value => {
					await this.plugin.updateSettings({ enableLegacyWritingMode: value });
					this.display();
				});
			});
	}

	private addSectionHeading(containerEl: HTMLElement, title: string): void {
		new Setting(containerEl).setName(title).setHeading();
	}

	private addModeSettings(settings: TategakiV2Settings) {
		const { containerEl } = this;

		// M4b (D-M4-8): how the text being composed is shown. Read when a composition starts. (1.5.0 A4: the writing mode has no on/off setting any more; the row is always here.)
		new Setting(containerEl)
			.setName(t("pm.settings.preeditDisplay.name"))
			.setDesc(t("pm.settings.preeditDisplay.desc"))
			.addDropdown(dropdown => {
				dropdown
					.addOption("inline", t("pm.settings.preeditDisplay.inline"))
					.addOption("overlay", t("pm.settings.preeditDisplay.overlay"))
					.setValue(settings.pmPreeditDisplay === "overlay" ? "overlay" : "inline")
					.onChange(async value => {
						if (value !== "inline" && value !== "overlay") return;
						await this.plugin.updateSettings({ pmPreeditDisplay: value });
					});
			});

		new Setting(containerEl)
			.setName(t("settings.showModeDialog.name"))
			.setDesc(t("settings.showModeDialog.desc"))
			.addToggle((toggle) => {
				toggle
					.setValue(!!settings.showModeDialog)
					.onChange(async (value) => {
						await this.plugin.updateSettings({
							showModeDialog: value,
						});
					});
			});

		new Setting(containerEl)
			.setName(t("settings.statusBarOverlap.name"))
			.setDesc(t("settings.statusBarOverlap.desc"))
			.addDropdown((dropdown) => {
				dropdown
					.addOption(
						"translucent",
						t("settings.statusBarOverlap.translucent"),
					)
					.addOption("hide", t("settings.statusBarOverlap.hide"))
					.addOption("off", t("settings.statusBarOverlap.off"))
					.setValue(settings.statusBarOverlap)
					.onChange(async (value) => {
						if (!isStatusBarOverlapMode(value)) return;
						await this.plugin.updateSettings({
							statusBarOverlap: value,
						});
					});
			});

		// 1.5.0 A1a: ツールバーを自動で隠す（執筆・参照モードと新執筆モードの両方）
		new Setting(containerEl)
			.setName(t("settings.autoHideToolbar.name"))
			.setDesc(t("settings.autoHideToolbar.desc"))
			.addToggle((toggle) => {
				this.autoHideToolbarToggle = toggle;
				toggle
					.setValue(settings.autoHideToolbar === true)
					.onChange(async (value) => {
						if (this.refreshingToolbarSettings) return;
						await this.plugin.updateSettings({
							autoHideToolbar: value,
						});
					});
			});

		// 1.5.0 A5 (D-A5-7): ツールバーを 1 行にする（執筆モードと旧執筆モードの両方）
		new Setting(containerEl)
			.setName(t("settings.toolbarSingleRow.name"))
			.setDesc(t("settings.toolbarSingleRow.desc"))
			.addToggle((toggle) => {
				this.singleRowToolbarToggle = toggle;
				toggle
					.setValue(settings.toolbarSingleRow === true)
					.onChange(async (value) => {
						if (this.refreshingToolbarSettings) return;
						await this.plugin.updateSettings({
							toolbarSingleRow: value,
						});
					});
			});

		// 互換モード（1.4.0 で廃止）が作っていた古い同期バックアップがあるときだけ、ゴミ箱へ移す項目を出す（自動では消さない）。
		const legacyBackupSlot = containerEl.createDiv();
		void hasSyncBackups(this.app).then((found) => {
			if (!found || !legacyBackupSlot.isConnected) return;
			new Setting(legacyBackupSlot)
				.setName(t("settings.syncBackupMove.name"))
				.setDesc(t("settings.syncBackupMove.desc"))
				.addButton((button) => {
					button
						.setButtonText(t("common.move"))
						.setWarning()
						.onClick(async () => {
							await this.plugin.moveSyncBackupsToTrash();
							this.display();
						});
				});
		});
	}

	/**
	 * 1.5.0 A5 (D-A5-13): the keys that are built into the writing mode, a read-only list (they do not appear in Obsidian's hotkey settings). The rows are in `writing-mode-keys.ts`, in the spelling of the
	 * operating system the settings are open in.
	 */
	private addWritingModeKeysSection(): void {
		const { containerEl } = this;
		this.addSectionHeading(containerEl, t("settings.section.writingModeKeys"));
		containerEl.createEl("p", { text: t("settings.writingModeKeys.intro"), cls: "setting-item-description" });
		for (const row of writingModeKeyRows(Platform.isMacOS)) {
			new Setting(containerEl).setName(row.name).setDesc(row.keys);
		}
	}

	// 更新の確認は Obsidian のコミュニティプラグインの仕組みに任せる（1.4.0 で独自の更新確認を廃止）。
	// ここに残るのは、利用者が押したときだけ外部のページを開くリンクだけ（通信しない）。
	private addSupportSection(): void {
		const { containerEl } = this;

		this.addSectionHeading(containerEl, t("settings.section.support"));

		const releaseSetting = new Setting(containerEl).setName(
			t("settings.releasePage.name"),
		);

		const releaseLinkEl = releaseSetting.controlEl.createEl("a", {
			text: t("settings.releasePage"),
			attr: {
				href: RELEASE_URL,
				target: "_blank",
				rel: "noopener noreferrer",
			},
			cls: "tategaki-release-link",
		});
		releaseLinkEl.addEventListener("click", (event) => {
			event.preventDefault();
			this.openSupportLink(RELEASE_URL);
		});

		// 1.5.0 A5 (D-A5-12): the forms, a row each, where their address is given (nothing is asked first: a press opens it)
		const links = this.supportLinks();
		if (links.bugReport) this.addSupportFormRow("bugReport", links.bugReport);
		if (links.feedback) this.addSupportFormRow("feedback", links.feedback);

		const funding = containerEl.createEl("a", {
			text: t("settings.support.funding"),
			cls: "tategaki-funding-link",
			attr: { href: FUNDING_URL, target: "_blank", rel: "noopener noreferrer" },
		});
		funding.addEventListener("click", event => {
			event.preventDefault();
			this.openSupportLink(FUNDING_URL);
		});
	}

	/** The addresses of the two forms (a function, so that a test can give others). */
	private supportLinks(): { bugReport: string; feedback: string } {
		return { bugReport: BUG_REPORT_URL, feedback: FEEDBACK_URL };
	}

	private addSupportFormRow(kind: "bugReport" | "feedback", url: string): void {
		new Setting(this.containerEl)
			.setName(t(`settings.support.${kind}.name`))
			.setDesc(t(`settings.support.${kind}.desc`))
			.addButton((button) => {
				button.setButtonText(t(`settings.support.${kind}.button`)).onClick(() => {
					this.openSupportLink(url);
				});
			});
	}

	private openSupportLink(url: string): void {
		void (async () => {
			const opened = await openExternalUrl(this.app, url);
			if (!opened) new Notice(t("settings.notice.linkOpenFailed"), 2500);
		})();
	}
}
