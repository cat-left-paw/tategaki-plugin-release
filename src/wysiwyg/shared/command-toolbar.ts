import { Menu, Platform, setIcon } from "obsidian";
import type { CommandUiAdapter } from "./command-adapter";
import { t } from "../../shared/i18n";
import { isTypewriterMenuActive } from "./typewriter-menu-active";

type ButtonState = {
	id: string;
	button: HTMLButtonElement;
	icon: string;
	title: string;
	onClick?: () => void | Promise<void>;
	isActive?: () => boolean;
	isDisabled?: () => boolean;
	getIcon?: () => string;
	getTitle?: () => string;
	getHoverIcon?: () => string;
	currentIcon?: string;
	hovered?: boolean;
};

export class CommandToolbar {
	private container: HTMLElement;
	private row: HTMLElement;
	private adapter: CommandUiAdapter;
	private buttons: ButtonState[] = [];
	private headingButton: HTMLButtonElement | null = null;
	private writingModeButton: HTMLButtonElement | null = null;
	private readingModeButton: HTMLButtonElement | null = null;
	private horizontalRuleButton: HTMLButtonElement | null = null;
	private sourceToggleButton: HTMLButtonElement | null = null;
	private rubyToggleButton: HTMLButtonElement | null = null;
	private typewriterMenuButton: HTMLButtonElement | null = null;
	/** 1.5.0 A1a: a group of buttons that is empty (the adapter has none of its methods) leaves no separator: a separator is put before the first button of the next group. */
	private separatorPending = false;
	private groupButtons = 0;
	constructor(container: HTMLElement, adapter: CommandUiAdapter) {
		this.container = container;
		this.adapter = adapter;
		this.container.empty();
		this.row = this.container.createDiv("contenteditable-toolbar");
		this.createToolbar();
	}

	destroy(): void {
		this.container.empty();
		this.container.removeClass("contenteditable-toolbar", "tategaki-command-toolbar");
		this.buttons = [];
		this.headingButton = null;
		this.writingModeButton = null;
		this.readingModeButton = null;
		this.horizontalRuleButton = null;
		this.sourceToggleButton = null;
		this.rubyToggleButton = null;
		this.typewriterMenuButton = null;
	}

	update(): void {
		this.updateButtonStates();
	}

	private createToolbar(): void {
		this.container.addClass("contenteditable-toolbar", "tategaki-command-toolbar");
		const isMobile = Platform.isMobile || Platform.isMobileApp;
		this.row.addClass(isMobile ? "tiptap-toolbar-mobile" : "tategaki-toolbar-desktop");

		// 1.5.0 A1a: a button is made only for a command the adapter has (the new writing mode has a few; the old one has all, so its toolbar is as it was).
		this.createWritingModeButton();
		this.endGroup();
		if (this.adapter.openFileSwitcher) {
			this.createFileSwitchButton();
			this.endGroup();
		}
		if (this.adapter.toggleReadingMode) {
			this.createReadingModeButton();
			this.endGroup();
		}
		this.createUndoRedoButtons();
		this.endGroup();
		this.createInlineButtons();
		this.endGroup();
		this.createHeadingMenuButton();
		this.endGroup();
		this.createListButtons();
		this.endGroup();
		this.createInsertButtons();
		this.endGroup();
		this.createClearFormattingButton();
		this.endGroup();
		if (this.adapter.toggleRuby) {
			this.createRubyToggleButton();
			this.endGroup();
		}
		if (this.adapter.toggleTypewriterScroll) {
			this.createTypewriterMenuButton();
			this.endGroup();
		}
		if (this.adapter.togglePlainTextView) {
			this.createPlainTextToggleButton();
			this.endGroup();
		}
		this.createSourceToggleButton();
		this.endGroup();
		if (this.adapter.openSettings) {
			this.createSettingsButton();
			this.endGroup();
		}
		if (this.adapter.openOutline) {
			this.createOutlineButton();
			this.endGroup();
		}
		this.createToolbarDisplayButton();
		this.updateButtonStates();
	}

	private createButton(
		id: string,
		icon: string,
		title: string,
		onClick?: () => void | Promise<void>,
		isActive?: () => boolean,
		isDisabled?: () => boolean,
		getIcon?: () => string,
		getTitle?: () => string,
		getHoverIcon?: () => string,
	): HTMLButtonElement {
		// 1.5.0 A1a: the separator between two groups is put before the first button of the second (an empty group leaves none)
		if (this.separatorPending) {
			this.createSeparator();
			this.separatorPending = false;
		}
		this.groupButtons += 1;
		const button = this.row.createEl("button", {
			cls: "clickable-icon contenteditable-toolbar-button",
			attr: {
				"aria-label": title,
				"data-command": id,
			},
		});
		setIcon(button, icon);
		const state: ButtonState = {
			id,
			button,
			icon,
			title,
			onClick,
			isActive,
			isDisabled,
			getIcon,
			getTitle,
			getHoverIcon,
			currentIcon: icon,
		};
		this.buttons.push(state);

		button.addEventListener("click", (event) => {
			event.preventDefault();
			if (button.disabled) return;
			this.adapter.onCommandInvoked?.(id, "toolbar");
			const result = onClick?.();
			if (
				result &&
				typeof (result as Promise<void>).then === "function"
			) {
				void (result as Promise<void>).finally(() =>
					this.updateButtonStates(),
				);
			} else {
				this.updateButtonStates();
			}
		});
		if (getHoverIcon) {
			button.addEventListener("mouseenter", () => {
				state.hovered = true;
				this.updateButtonVisual(state);
			});
			button.addEventListener("mouseleave", () => {
				state.hovered = false;
				this.updateButtonVisual(state);
			});
		}

		return button;
	}

	private createSeparator(): void {
		this.row.createDiv("contenteditable-toolbar-separator");
	}

	/** The end of a group of buttons: if it made any, a separator comes before the next button. */
	private endGroup(): void {
		if (this.groupButtons > 0) {
			this.separatorPending = true;
			this.groupButtons = 0;
		}
	}

	private createWritingModeButton(): void {
		if (!this.adapter.toggleWritingMode && !this.adapter.getWritingMode) return;
		const getIcon = (): string =>
			this.adapter.getWritingMode?.() === "vertical-rl"
				? "arrow-down-up"
				: "arrow-left-right";
		const getHoverIcon = (): string =>
			this.adapter.getWritingMode?.() === "vertical-rl"
				? "arrow-left-right"
				: "arrow-down-up";
		const getTitle = (): string =>
			this.adapter.getWritingMode?.() === "vertical-rl"
				? t("toolbar.writingMode.toHorizontal")
				: t("toolbar.writingMode.toVertical");
		this.writingModeButton = this.createButton(
			"writingMode",
			getIcon(),
			t("toolbar.writingMode.toggle"),
			this.adapter.toggleWritingMode
				? () => {
					this.adapter.toggleWritingMode?.();
				}
				: undefined,
			undefined,
			() => !this.adapter.toggleWritingMode,
			getIcon,
			getTitle,
			getHoverIcon,
		);
	}

	private createFileSwitchButton(): void {
		this.createButton(
			"fileSwitch",
			"folder-open",
			t("toolbar.fileSwitch"),
			this.adapter.openFileSwitcher,
			undefined,
			() => !this.adapter.openFileSwitcher,
		);
	}

	private createReadingModeButton(): void {
		const getEnabled = (): boolean =>
			this.adapter.isReadingMode?.() ?? false;
		const getIcon = (): string => (getEnabled() ? "book-open" : "book");
		const getTitle = (): string =>
			getEnabled()
				? t("toolbar.readingMode.exit")
				: t("toolbar.readingMode.enter");
		this.readingModeButton = this.createButton(
			"readingMode",
			getIcon(),
			getTitle(),
			this.adapter.toggleReadingMode,
			getEnabled,
			() => !this.adapter.toggleReadingMode,
			getIcon,
			getTitle,
		);
	}

	private createUndoRedoButtons(): void {
		if (this.adapter.undo) {
			this.createButton(
				"undo",
				"undo",
				t("toolbar.undo"),
				this.adapter.undo,
				undefined,
				() => !this.adapter.undo || this.adapter.canUndo?.() === false,
			);
		}
		if (this.adapter.redo) {
			this.createButton(
				"redo",
				"redo",
				t("toolbar.redo"),
				this.adapter.redo,
				undefined,
				() => !this.adapter.redo || this.adapter.canRedo?.() === false,
			);
		}
	}

	private createInlineButtons(): void {
		if (this.adapter.toggleBold) {
			this.createButton(
				"bold",
				"bold",
				t("toolbar.bold"),
				this.adapter.toggleBold,
				this.adapter.isBoldActive,
				() =>
					!this.adapter.toggleBold ||
					!(this.adapter.hasSelection?.() ?? false) ||
					!(this.adapter.isInlineSelectionAllowed?.() ?? true),
			);
		}
		if (this.adapter.toggleItalic) {
			this.createButton(
				"italic",
				"italic",
				t("toolbar.italic"),
				this.adapter.toggleItalic,
				this.adapter.isItalicActive,
				() =>
					!this.adapter.toggleItalic ||
					!(this.adapter.hasSelection?.() ?? false) ||
					!(this.adapter.isInlineSelectionAllowed?.() ?? true),
			);
		}
		if (this.adapter.toggleStrikethrough) {
			this.createButton(
				"strikethrough",
				"strikethrough",
				t("toolbar.strikethrough"),
				this.adapter.toggleStrikethrough,
				this.adapter.isStrikethroughActive,
				() =>
					!this.adapter.toggleStrikethrough ||
					!(this.adapter.hasSelection?.() ?? false) ||
					!(this.adapter.isInlineSelectionAllowed?.() ?? true),
			);
		}
		if (this.adapter.toggleUnderline) {
			this.createButton(
				"underline",
				"underline",
				t("toolbar.underline"),
				this.adapter.toggleUnderline,
				this.adapter.isUnderlineActive,
				() =>
					!this.adapter.toggleUnderline ||
					!(this.adapter.hasSelection?.() ?? false) ||
					!(this.adapter.isInlineSelectionAllowed?.() ?? true),
			);
		}
		if (this.adapter.toggleHighlight) {
			this.createButton(
				"highlight",
				"highlighter",
				t("toolbar.highlight"),
				this.adapter.toggleHighlight,
				this.adapter.isHighlightActive,
				() =>
					!this.adapter.toggleHighlight ||
					!(this.adapter.hasSelection?.() ?? false) ||
					!(this.adapter.isInlineSelectionAllowed?.() ?? true),
			);
		}
		if (this.adapter.toggleInlineCode) {
			this.createButton(
				"inlineCode",
				"code",
				t("toolbar.inlineCode"),
				this.adapter.toggleInlineCode,
				this.adapter.isInlineCodeActive,
				() =>
					!this.adapter.toggleInlineCode ||
					!(this.adapter.hasSelection?.() ?? false) ||
					!(this.adapter.isInlineSelectionAllowed?.() ?? true),
			);
		}
	}

	private createHeadingMenuButton(): void {
		if (!this.adapter.setHeading) return;
		this.headingButton = this.createButton(
			"heading",
			"heading",
			t("toolbar.heading"),
			() => {
				if (!this.headingButton || !this.adapter.setHeading) return;
				const menu = new Menu();
				const currentLevel = this.adapter.getHeadingLevel?.() ?? 0;
				const headingIcons: Record<number, string> = {
					1: "heading-1",
					2: "heading-2",
					3: "heading-3",
					4: "heading-4",
					5: "heading-5",
					6: "heading-6",
				};
				for (let level = 1; level <= 6; level += 1) {
					menu.addItem((item) => {
						item.setTitle(
							t("toolbar.heading.level", { level }),
						)
							.setIcon(headingIcons[level])
							.onClick(() => {
								this.adapter.setHeading?.(level);
							});
						if (currentLevel === level) {
							item.setChecked(true);
						}
					});
				}
				menu.addItem((item) => {
					item.setTitle(t("toolbar.heading.clear"))
						.setIcon("text")
						.onClick(() => {
							this.adapter.clearHeading?.();
						});
					if (currentLevel === 0) {
						item.setChecked(true);
					}
				});
				const rect = this.headingButton.getBoundingClientRect();
				menu.showAtPosition({ x: rect.left, y: rect.bottom });
			},
			() => (this.adapter.getHeadingLevel?.() ?? 0) > 0,
			() => !this.adapter.setHeading,
		);
	}

	private createListButtons(): void {
		if (this.adapter.toggleBulletList) {
			this.createButton(
				"bulletList",
				"list",
				t("toolbar.bulletList"),
				this.adapter.toggleBulletList,
				this.adapter.isBulletListActive,
				() => !this.adapter.toggleBulletList,
			);
		}
		if (this.adapter.toggleTaskList) {
			this.createButton(
				"taskList",
				"check-square",
				t("toolbar.taskList"),
				this.adapter.toggleTaskList,
				this.adapter.isTaskListActive,
				() => !this.adapter.toggleTaskList,
			);
		}
		if (this.adapter.toggleOrderedList) {
			this.createButton(
				"orderedList",
				"list-ordered",
				t("toolbar.orderedList"),
				this.adapter.toggleOrderedList,
				this.adapter.isOrderedListActive,
				() => !this.adapter.toggleOrderedList,
			);
		}
		if (this.adapter.toggleBlockquote) {
			this.createButton(
				"blockquote",
				"quote",
				t("toolbar.blockquote"),
				this.adapter.toggleBlockquote,
				this.adapter.isBlockquoteActive,
				() => !this.adapter.toggleBlockquote,
			);
		}
		if (this.adapter.toggleCodeBlock) {
			this.createButton(
				"codeBlock",
				"code-2",
				t("toolbar.codeBlock"),
				this.adapter.toggleCodeBlock,
				this.adapter.isCodeBlockActive,
				() => !this.adapter.toggleCodeBlock,
			);
		}
	}

	private createInsertButtons(): void {
		if (this.adapter.insertLink) {
			this.createButton(
				"link",
				"link",
				t("toolbar.linkInsert"),
				this.adapter.insertLink,
				undefined,
				() =>
					!this.adapter.insertLink ||
					!(this.adapter.isInlineSelectionAllowed?.() ?? true),
			);
		}
		if (this.adapter.insertRuby) {
			this.createButton(
				"ruby",
				"gem",
				t("toolbar.rubyInsert"),
				this.adapter.insertRuby,
				undefined,
				() =>
					!this.adapter.insertRuby ||
					!(this.adapter.hasSelection?.() ?? false) ||
					!(this.adapter.isInlineSelectionAllowed?.() ?? true),
			);
		}
		if (this.adapter.toggleTcy || this.adapter.insertTcy || this.adapter.clearTcy) {
			this.createButton(
				"tcy",
				"square-arrow-right",
				t("toolbar.tcyInsert"),
				() => this.toggleTcy(),
				() => this.isTcyActive(),
				() => this.isTcyButtonDisabled(),
				undefined,
				() =>
					this.isTcyActive()
						? t("toolbar.tcyClear")
						: t("toolbar.tcyInsert"),
			);
		}
		const getHrIcon = (): string => {
			const mode = this.adapter.getWritingMode?.();
			return mode === "vertical-rl"
				? "separator-vertical"
				: "separator-horizontal";
		};
		if (this.adapter.insertHorizontalRule) {
			this.horizontalRuleButton = this.createButton(
				"horizontalRule",
				getHrIcon(),
				t("toolbar.horizontalRule"),
				this.adapter.insertHorizontalRule,
				undefined,
				() => !this.adapter.insertHorizontalRule,
				getHrIcon,
			);
		}
	}

	private createClearFormattingButton(): void {
		if (this.adapter.clearFormatting) {
			this.createButton(
				"clearFormatting",
				"eraser",
				t("toolbar.clearFormatting"),
				this.adapter.clearFormatting,
				undefined,
				() => !this.adapter.clearFormatting,
			);
		}
	}

	private createRubyToggleButton(): void {
		this.rubyToggleButton = this.createButton(
			"rubyToggle",
			"eye",
			t("toolbar.ruby.toggle"),
			this.adapter.toggleRuby,
			() => this.adapter.isRubyEnabled?.() ?? true,
			() =>
				!this.adapter.toggleRuby ||
				(this.adapter.isPlainTextView?.() ?? false),
			() =>
				this.adapter.isRubyEnabled?.() === false ? "eye-off" : "eye",
			() =>
				this.adapter.isRubyEnabled?.() === false
					? t("toolbar.ruby.enable")
					: t("toolbar.ruby.disable"),
		);
	}

	private createToolbarDisplayButton(): void {
		const display = this.adapter.toolbarDisplay;
		if (!display) return;
		this.separatorPending = false;
		const button = this.createButton("toolbarDisplay", "sliders-horizontal", t("toolbar.display"), () => {
			const settings = display.settings();
			const menu = new Menu();
			menu.addItem(item => item.setTitle(t("toolbar.display.always"))
				.setChecked(settings.autoHideToolbar !== true).onClick(() => void display.update({ autoHideToolbar: false })));
			menu.addItem(item => item.setTitle(t("toolbar.display.autoHide"))
				.setChecked(settings.autoHideToolbar === true).onClick(() => void display.update({ autoHideToolbar: true })));
			menu.addSeparator();
			menu.addItem(item => item.setTitle(t("toolbar.display.wrap"))
				.setChecked(settings.toolbarSingleRow !== true).onClick(() => void display.update({ toolbarSingleRow: false })));
			menu.addItem(item => item.setTitle(t("toolbar.display.singleRow"))
				.setChecked(settings.toolbarSingleRow === true).onClick(() => void display.update({ toolbarSingleRow: true })));
			menu.onHide(() => display.onClose?.());
			const rect = button.getBoundingClientRect();
			menu.showAtPosition({ x: rect.left, y: rect.bottom }, button.ownerDocument);
		});
		button.setAttr("aria-haspopup", "menu");
		this.container.appendChild(button);
	}

	private createTypewriterMenuButton(): void {
		const isAvailable = (): boolean =>
			this.adapter.isTypewriterAvailable?.() ?? true;
		const getFlags = () => {
			// 利用不可 (source mode / plain text view / 段落プレーン編集中) の間は
			// 保存値が ON でも active 表示にしない
			if (!isAvailable()) {
				return {
					scrollEnabled: false,
					blockHighlightEnabled: false,
					currentLineHighlightEnabled: false,
					nonFocusDimEnabled: false,
				};
			}
			return {
				scrollEnabled:
					this.adapter.isTypewriterScrollEnabled?.() ?? false,
				blockHighlightEnabled:
					this.adapter.isTypewriterBlockHighlightEnabled?.() ?? false,
				currentLineHighlightEnabled:
					this.adapter.isTypewriterCurrentLineHighlightEnabled?.() ??
					false,
				nonFocusDimEnabled:
					this.adapter.isTypewriterNonFocusDimEnabled?.() ?? false,
			};
		};
		this.typewriterMenuButton = this.createButton(
			"typewriterMenu",
			"scroll-text",
			t("toolbar.typewriter.menu"),
			() => {
				if (!this.typewriterMenuButton) return;
				if (!isAvailable()) return;
				const flags = getFlags();
				const menu = new Menu();
				if (this.adapter.toggleTypewriterScroll) {
					menu.addItem((item) => {
						item.setTitle(t("toolbar.typewriter.scroll"))
							.setIcon("move-vertical")
							.setChecked(flags.scrollEnabled)
							.onClick(() => {
								void this.adapter.toggleTypewriterScroll?.();
							});
					});
				}
				if (this.adapter.toggleTypewriterBlockHighlight) {
					menu.addItem((item) => {
						item.setTitle(t("toolbar.typewriter.blockHighlight"))
							.setIcon("square")
							.setChecked(flags.blockHighlightEnabled)
							.onClick(() => {
								void this.adapter.toggleTypewriterBlockHighlight?.();
							});
					});
				}
				if (this.adapter.toggleTypewriterCurrentLineHighlight) {
					menu.addItem((item) => {
						item.setTitle(t("toolbar.typewriter.currentLineHighlight"))
							.setIcon("spotlight")
							.setChecked(flags.currentLineHighlightEnabled)
							.onClick(() => {
								void this.adapter.toggleTypewriterCurrentLineHighlight?.();
							});
					});
				}
				if (this.adapter.toggleTypewriterNonFocusDim) {
					menu.addItem((item) => {
						item.setTitle(t("toolbar.typewriter.nonFocusDim"))
							.setIcon("sun-dim")
							.setChecked(flags.nonFocusDimEnabled)
							.onClick(() => {
								void this.adapter.toggleTypewriterNonFocusDim?.();
							});
					});
				}
				const rect = this.typewriterMenuButton.getBoundingClientRect();
				menu.showAtPosition({ x: rect.left, y: rect.bottom });
			},
			() => isTypewriterMenuActive(getFlags()),
			() => !this.adapter.toggleTypewriterScroll || !isAvailable(),
		);
	}

	private createPlainTextToggleButton(): void {
		this.createButton(
			"plainTextView",
			"type",
			t("toolbar.plainText.toggle"),
			this.adapter.togglePlainTextView,
			() => this.adapter.isPlainTextView?.() ?? false,
			() => !this.adapter.togglePlainTextView,
			undefined,
			() =>
				(this.adapter.isPlainTextView?.() ?? false)
					? t("toolbar.plainText.disable")
					: t("toolbar.plainText.enable"),
		);
	}

	private createSourceToggleButton(): void {
		if (!this.adapter.toggleSourceMode) return;
		this.sourceToggleButton = this.createButton(
			"sourceMode",
			"file-text",
			t("toolbar.source.toggle"),
			this.adapter.toggleSourceMode,
			() => this.adapter.isSourceMode?.() ?? false,
			() =>
				!this.adapter.toggleSourceMode ||
				(this.adapter.isPlainTextView?.() ?? false),
			() =>
				(this.adapter.isSourceMode?.() ?? false)
					? "file-code"
					: "file-text",
			() =>
				(this.adapter.isSourceMode?.() ?? false)
					? t("toolbar.source.disable")
					: t("toolbar.source.enable"),
		);
	}

	private createSettingsButton(): void {
		this.createButton(
			"settings",
			"settings",
			t("common.displaySettings"),
			this.adapter.openSettings,
			undefined,
			() => !this.adapter.openSettings,
		);
	}

	private createOutlineButton(): void {
		this.createButton(
			"outline",
			"list-tree",
			t("toolbar.outline"),
			this.adapter.openOutline,
			undefined,
			() => !this.adapter.openOutline,
		);
	}

	private updateButtonStates(): void {
		const writingMode = this.adapter.getWritingMode?.();
		if (this.writingModeButton) {
			const nextTitle =
				writingMode === "vertical-rl"
					? t("toolbar.writingMode.toHorizontal")
					: t("toolbar.writingMode.toVertical");
			this.writingModeButton.setAttr("aria-label", nextTitle);
		}
		if (this.horizontalRuleButton) {
			const desiredIcon =
				writingMode === "vertical-rl"
					? "separator-vertical"
					: "separator-horizontal";
			const state = this.buttons.find(
				(entry) => entry.button === this.horizontalRuleButton,
			);
			if (state && state.currentIcon !== desiredIcon) {
				setIcon(this.horizontalRuleButton, desiredIcon);
				state.currentIcon = desiredIcon;
			}
		}

		for (const state of this.buttons) {
			this.updateButtonVisual(state);
		}
	}

	private updateButtonVisual(state: ButtonState): void {
		const active = state.isActive?.() ?? false;
		// 1.5.0 A1a: a command that cannot be used now (the new writing mode: composing, held text, ...) is disabled, and the label says why (A1f: not always)
		const reason = this.adapter.commandDisabledReason?.(state.id) ?? null;
		const disabled = (state.isDisabled?.() ?? false) || reason !== null;
		state.button.disabled = disabled;
		state.button.classList.toggle("is-active", active);
		const baseTitle = state.getTitle?.() ?? state.title;
		// (A1f: the button is disabled for any reason; the label names the reason unless the adapter leaves it out: the new writing mode's "no selection")
		const named = reason !== null && (this.adapter.commandDisabledReasonShown?.(state.id) ?? true);
		const nextTitle = named && baseTitle ? t("toolbar.disabledReason", { title: baseTitle, reason }) : baseTitle;
		if (nextTitle) {
			state.button.setAttr("aria-label", nextTitle);
		}
		const nextIcon = state.hovered
			? (state.getHoverIcon?.() ?? state.getIcon?.() ?? state.icon)
			: (state.getIcon?.() ?? state.icon);
		if (nextIcon && state.currentIcon !== nextIcon) {
			setIcon(state.button, nextIcon);
			state.currentIcon = nextIcon;
		}
	}

	private isTcyActive(): boolean {
		return this.adapter.isTcyActive?.() ?? false;
	}

	private toggleTcy(): void {
		if (this.adapter.toggleTcy) {
			this.adapter.toggleTcy();
			return;
		}
		if (this.isTcyActive()) {
			this.adapter.clearTcy?.();
			return;
		}
		this.adapter.insertTcy?.();
	}

	private isTcyButtonDisabled(): boolean {
		const hasSelection = this.adapter.hasSelection?.() ?? false;
		const inlineAllowed = this.adapter.isInlineSelectionAllowed?.() ?? true;
		if (!hasSelection || !inlineAllowed) return true;
		if (this.adapter.toggleTcy) return false;
		if (this.isTcyActive()) {
			return !this.adapter.clearTcy;
		}
		return !this.adapter.insertTcy;
	}
}
