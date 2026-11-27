import { Menu, type MenuItem } from "obsidian";
import type { CommandUiAdapter } from "./command-adapter";
import { t } from "../../shared/i18n";

/**
 * 1.5.0 A1e (E3): Obsidian 1.15's `MenuItem.setSubmenu` (its editor's own context menu uses it). The `obsidian.d.ts` the plugin is built against (1.8.7) has no such method, and the plugin still
 * runs on older Obsidian (`minAppVersion`), so it is typed here and used only where the item has it; no other private member of Obsidian's menu is touched.
 */
type SubmenuCapableItem = MenuItem & { setSubmenu?: () => Menu };

export class CommandContextMenu {
	private adapter: CommandUiAdapter;
	/** 1.5.0 A1a: the new writing mode puts its own Cut, Copy and Paste first (its clipboard code); the shared menu then adds only the rest. */
	private ownsClipboardItems: boolean;

	/**
	 * 1.5.0 A1f (F2): whether the headings may go in a submenu now (asked each time the menu is made; absent: they may). The new writing mode says no in a popout window: the Escape that closes only a submenu
	 * (Obsidian's own `Menu`) is there a copy sent to the main window with nothing to stop its default, which brings the main window in front. Where they may not, the headings are flat as in an older Obsidian.
	 */
	private submenusAllowed: () => boolean;

	constructor(adapter: CommandUiAdapter, options: { ownsClipboardItems?: boolean; submenus?: () => boolean } = {}) {
		this.adapter = adapter;
		this.ownsClipboardItems = options.ownsClipboardItems === true;
		this.submenusAllowed = options.submenus ?? (() => true);
	}

	show(event: MouseEvent): void {
		event.preventDefault();
		event.stopPropagation();
		const menu = new Menu();
		this.fill(menu);
		menu.showAtPosition({ x: event.clientX, y: event.clientY });
	}

	/** 1.5.0 A1a: the items of the menu, put into a menu the caller made (the new writing mode shows the menu itself, with its own Escape and focus handling). */
	fill(menu: Menu): void {
		this.buildMenu(menu);
	}

	/**
	 * Whether the adapter says the command cannot be used now (the new writing mode's: composing, held text, a selection it cannot take, ...): the item is disabled then. 1.5.0 A1f (the author's decision of
	 * 2026-11-17): the menu never says why in the item's name; the toolbar's label does, and a refused command tells its reason in a notice.
	 */
	private disabledReason(command: string): string | null {
		return this.adapter.commandDisabledReason?.(command) ?? null;
	}

	private buildMenu(menu: Menu): void {
		this.addClipboardSection(menu);
		this.addInlineSection(menu);
		this.addHeadingSection(menu);
		this.addBlockSection(menu);
		this.addInsertSection(menu);
		this.addClearSection(menu);
	}

	private addClipboardSection(menu: Menu): void {
		let added = false;
		const hasSelection = this.adapter.hasSelection?.() ?? false;
		if (this.adapter.cut && !this.ownsClipboardItems) {
			menu.addItem((item) => {
				item.setTitle(t("common.cut"))
					.setIcon("scissors")
					.setDisabled(!hasSelection)
					.onClick(() => {
						void this.adapter.cut?.();
					});
			});
			added = true;
		}
		if (this.adapter.copy && !this.ownsClipboardItems) {
			menu.addItem((item) => {
				item.setTitle(t("common.copy"))
					.setIcon("copy")
					.setDisabled(!hasSelection)
					.onClick(() => {
						void this.adapter.copy?.();
					});
			});
			added = true;
		}
		if (this.adapter.paste && !this.ownsClipboardItems) {
			menu.addItem((item) => {
				item.setTitle(t("common.paste"))
					.setIcon("clipboard-paste")
					.onClick(() => {
						void this.adapter.paste?.();
					});
			});
			added = true;
		}
		if (this.adapter.selectAll) {
			const reason = this.disabledReason("selectAll");
			menu.addItem((item) => {
				item.setTitle(t("common.selectAll"))
					.setIcon("select-all")
					.setDisabled(reason !== null)
					.onClick(() => {
						this.adapter.onCommandInvoked?.("selectAll", "menu");
						this.adapter.selectAll?.();
					});
			});
			added = true;
		}
		if (added) {
			menu.addSeparator();
		}
	}

	private addInlineSection(menu: Menu): void {
		const hasSelection = this.adapter.hasSelection?.() ?? false;
		const inlineAllowed = this.adapter.isInlineSelectionAllowed?.() ?? true;
		const items = [
			{
				id: "bold",
				title: t("toolbar.bold"),
				icon: "bold",
				action: this.adapter.toggleBold,
				active: this.adapter.isBoldActive,
			},
			{
				id: "italic",
				title: t("toolbar.italic"),
				icon: "italic",
				action: this.adapter.toggleItalic,
				active: this.adapter.isItalicActive,
			},
			{
				id: "strikethrough",
				title: t("toolbar.strikethrough"),
				icon: "strikethrough",
				action: this.adapter.toggleStrikethrough,
				active: this.adapter.isStrikethroughActive,
			},
			{
				id: "underline",
				title: t("toolbar.underline"),
				icon: "underline",
				action: this.adapter.toggleUnderline,
				active: this.adapter.isUnderlineActive,
			},
			{
				id: "highlight",
				title: t("toolbar.highlight"),
				icon: "highlighter",
				action: this.adapter.toggleHighlight,
				active: this.adapter.isHighlightActive,
			},
		];
		let added = false;
		for (const item of items) {
			if (!item.action) continue;
			// 1.5.0 A1b: an adapter that says why a command cannot be used (the new writing mode) has it in the item's title
			const reason = this.disabledReason(item.id);
			menu.addItem((menuItem) => {
				menuItem
					.setTitle(item.title)
					.setIcon(item.icon)
					.setDisabled(!hasSelection || !inlineAllowed || reason !== null)
					.onClick(() => {
						this.adapter.onCommandInvoked?.(item.id, "menu");
						item.action?.();
					});
				if (item.active?.()) {
					menuItem.setChecked(true);
				}
			});
			added = true;
		}
		if (added) {
			menu.addSeparator();
		}
	}

	private addHeadingSection(menu: Menu): void {
		if (!this.adapter.setHeading) return;
		const currentLevel = this.adapter.getHeadingLevel?.() ?? 0;
		// 1.5.0 A1c: an adapter that says a command cannot be used now (the new writing mode) has the items disabled; the old writing mode's adapter says nothing
		const reason = this.disabledReason("heading");
		// An item of the submenu closes the whole menu once it has run: Obsidian closes only the submenu for the key (Enter), and the mouse's click leaves the parent to its click-outside check; closing the
		// parent here makes both the same, and lets the menu's owner (the new writing mode gives the focus back when the menu is closed) know that the choosing is over.
		const closeAll = (inSubmenu: boolean): void => { if (inSubmenu) menu.hide(); };
		const level = (item: MenuItem, number: number, inSubmenu: boolean): void => {
			item.setTitle(t("toolbar.heading.level", { level: number }))
				.setIcon(`heading-${number}`)
				.setDisabled(reason !== null)
				.onClick(() => {
					this.adapter.onCommandInvoked?.("heading", "menu");
					this.adapter.setHeading?.(number);
					closeAll(inSubmenu);
				});
			if (currentLevel === number) {
				item.setChecked(true);
			}
		};
		const clear = (item: MenuItem, inSubmenu: boolean): void => {
			item.setTitle(t("toolbar.heading.clear"))
				.setIcon("text")
				.setDisabled(reason !== null)
				.onClick(() => {
					this.adapter.onCommandInvoked?.("heading", "menu");
					this.adapter.clearHeading?.();
					closeAll(inSubmenu);
				});
			if (currentLevel === 0) {
				item.setChecked(true);
			}
		};
		// 1.5.0 A1e (E3): where the item can hold a submenu (Obsidian 1.15 and later), one "Heading" item holds Heading 1 to 6 and Clear heading in the same order, with the same marks, reasons and
		// disabled states; where it cannot, the first item is Heading 1 and they are flat as before. (The first item is made either way, so the item itself says which.) Where nothing can be used
		// (one reason for all of them) the parent is the disabled one.
		let submenu: Menu | null = null;
		menu.addItem((item) => {
			submenu = this.submenusAllowed() ? ((item as SubmenuCapableItem).setSubmenu?.() ?? null) : null;
			if (submenu) {
				item.setTitle(t("toolbar.heading"))
					.setIcon("heading")
					.setDisabled(reason !== null);
			} else {
				level(item, 1, false);
			}
		});
		const target: Menu = submenu ?? menu, inSubmenu = submenu !== null;
		for (let number = inSubmenu ? 1 : 2; number <= 6; number += 1) {
			target.addItem((item) => level(item, number, inSubmenu));
		}
		target.addItem((item) => clear(item, inSubmenu));
		menu.addSeparator();
	}

	private addBlockSection(menu: Menu): void {
		const items = [
			{
				id: "bulletList",
				title: t("toolbar.bulletList"),
				icon: "list",
				action: this.adapter.toggleBulletList,
				active: this.adapter.isBulletListActive,
			},
			{
				id: "taskList",
				title: t("toolbar.taskList"),
				icon: "check-square",
				action: this.adapter.toggleTaskList,
				active: this.adapter.isTaskListActive,
			},
			{
				id: "orderedList",
				title: t("toolbar.orderedList"),
				icon: "list-ordered",
				action: this.adapter.toggleOrderedList,
				active: this.adapter.isOrderedListActive,
			},
		];
		let added = false;
		for (const item of items) {
			if (!item.action) continue;
			// 1.5.0 A1c: the reason a command cannot be used, in the item's title (the new writing mode's adapter only)
			const reason = this.disabledReason(item.id);
			menu.addItem((menuItem) => {
				menuItem
					.setTitle(item.title)
					.setIcon(item.icon)
					.setDisabled(reason !== null)
					.onClick(() => {
						this.adapter.onCommandInvoked?.(item.id, "menu");
						item.action?.();
					});
				if (item.active?.()) {
					menuItem.setChecked(true);
				}
			});
			added = true;
		}
		if (added) {
			menu.addSeparator();
		}
	}

	private addInsertSection(menu: Menu): void {
		let added = false;
		if (this.adapter.insertRuby) {
			const hasSelection = this.adapter.hasSelection?.() ?? false;
			const inlineAllowed =
				this.adapter.isInlineSelectionAllowed?.() ?? true;
			// 1.5.0 A1d: an adapter that says why a command cannot be used (the new writing mode) has it in the item's title
			const reason = this.disabledReason("ruby");
			menu.addItem((item) => {
				item.setTitle(t("toolbar.rubyInsert"))
					.setIcon("gem")
					.setDisabled(!hasSelection || !inlineAllowed || reason !== null)
					.onClick(() => {
						this.adapter.onCommandInvoked?.("ruby", "menu");
						this.adapter.insertRuby?.();
					});
			});
			added = true;
		}
		if (this.adapter.toggleTcy || this.adapter.insertTcy || this.adapter.clearTcy) {
			const active = this.isTcyActive(), reason = this.disabledReason("tcy");
			menu.addItem((item) => {
				item.setTitle(active ? t("toolbar.tcyClear") : t("toolbar.tcyInsert"))
					.setIcon("square-arrow-right")
					.setDisabled(this.isTcyDisabled() || reason !== null)
					.onClick(() => {
						this.adapter.onCommandInvoked?.("tcy", "menu");
						this.toggleTcy();
					});
				if (active) {
					item.setChecked(true);
				}
			});
			added = true;
		}
		if (added) {
			menu.addSeparator();
		}
	}

	private addClearSection(menu: Menu): void {
		if (!this.adapter.clearFormatting) {
			return;
		}
		const reason = this.disabledReason("clearFormatting");
		menu.addItem((item) => {
			item.setTitle(t("toolbar.clearFormatting"))
				.setIcon("eraser")
				.setDisabled(reason !== null)
				.onClick(() => {
					this.adapter.onCommandInvoked?.("clearFormatting", "menu");
					this.adapter.clearFormatting?.();
				});
		});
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

	private isTcyDisabled(): boolean {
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
