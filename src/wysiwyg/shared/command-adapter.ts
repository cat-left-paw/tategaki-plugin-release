import type { App } from "obsidian";
import type { TategakiV2Settings, WritingMode } from "../../types/settings";

type ToolbarDisplaySettings = Pick<TategakiV2Settings, "autoHideToolbar" | "toolbarSingleRow">;

export interface CommandUiAdapter {
	app: App;
	hasSelection?: () => boolean;

	getWritingMode?: () => WritingMode;
	toggleWritingMode?: () => void;

	undo?: () => void;
	redo?: () => void;
	canUndo?: () => boolean;
	canRedo?: () => boolean;

	toggleBold?: () => void;
	isBoldActive?: () => boolean;
	toggleItalic?: () => void;
	isItalicActive?: () => boolean;
	toggleStrikethrough?: () => void;
	isStrikethroughActive?: () => boolean;
	toggleUnderline?: () => void;
	isUnderlineActive?: () => boolean;
	toggleHighlight?: () => void;
	isHighlightActive?: () => boolean;
	toggleInlineCode?: () => void;
	isInlineCodeActive?: () => boolean;

	setHeading?: (level: number) => void;
	clearHeading?: () => void;
	getHeadingLevel?: () => number;

	toggleBulletList?: () => void;
	isBulletListActive?: () => boolean;
	toggleTaskList?: () => void;
	isTaskListActive?: () => boolean;
	toggleOrderedList?: () => void;
	isOrderedListActive?: () => boolean;
	toggleBlockquote?: () => void;
	isBlockquoteActive?: () => boolean;
	toggleCodeBlock?: () => void;
	isCodeBlockActive?: () => boolean;

	insertLink?: () => void;
	insertRuby?: () => void;
	toggleTcy?: () => void;
	isTcyActive?: () => boolean;
	insertHorizontalRule?: () => void;
	clearFormatting?: () => void;

	toggleSourceMode?: () => void;
	isSourceMode?: () => boolean;
	isPlainTextView?: () => boolean;
	togglePlainTextView?: () => void | Promise<void>;

	toggleRuby?: () => void | Promise<void>;
	isRubyEnabled?: () => boolean;
	openSettings?: () => void;
	openOutline?: () => void;
	toolbarDisplay?: {
		settings(): ToolbarDisplaySettings;
		update(patch: Partial<ToolbarDisplaySettings>): Promise<void>;
		onClose?(): void;
	};
	toggleReadingMode?: () => void;
	isReadingMode?: () => boolean;
	openFileSwitcher?: () => void | Promise<void>;

	selectAll?: () => void;

	toggleTypewriterScroll?: () => void | Promise<void>;
	isTypewriterScrollEnabled?: () => boolean;
	toggleTypewriterBlockHighlight?: () => void | Promise<void>;
	isTypewriterBlockHighlightEnabled?: () => boolean;
	toggleTypewriterCurrentLineHighlight?: () => void | Promise<void>;
	isTypewriterCurrentLineHighlightEnabled?: () => boolean;
	toggleTypewriterNonFocusDim?: () => void | Promise<void>;
	isTypewriterNonFocusDimEnabled?: () => boolean;

	/**
	 * 1.5.0 A1a: why a command cannot be used now (null: it can). The toolbar shows the button disabled, and a menu item the same. `command` is the toolbar button's id (`data-command`; the menu item has the same id). A1f: the menu's item never has the reason in its name (it is disabled and says nothing); the
	 * toolbar's label has it, except where `commandDisabledReasonShown` says it has not.
	 */
	commandDisabledReason?: (command: string) => string | null;
	/**
	 * 1.5.0 A1f: whether the toolbar's label of a command that `commandDisabledReason` says cannot be used names the reason (absent: it does). The button is disabled either way. The new writing mode
	 * leaves out the reason that there is no selection (the label is then the button's name only, the author's decision of 2026-11-17).
	 */
	commandDisabledReasonShown?: (command: string) => boolean;
	/** 1.5.0 A1a: a command was chosen from the toolbar or from a menu (the new writing mode records it as an input record). */
	onCommandInvoked?: (command: string, via: "toolbar" | "menu") => void;
}
