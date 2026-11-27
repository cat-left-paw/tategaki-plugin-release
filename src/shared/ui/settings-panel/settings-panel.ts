/**
 * Settings Panel for ContentEditable Editor
 * コントロールパネルの機能をモーダル形式で提供
 */

import {
	BookFrontmatterDisplayMode,
	BookFrontmatterPageLayout,
	BookFrontmatterPageWritingMode,
	CaretColorMode,
	DEFAULT_V2_SETTINGS,
	HeaderFooterAlign,
	HeaderFooterContent,
	PRESET_THEME_IDS,
	PageNumberFormat,
	PageTransitionEffect,
	SoTSelectionMode,
	isBookHeadingTitlePageEnabled,
	TategakiV2Settings,
	WritingMode,
} from "../../../types/settings";
import { App, Modal, Platform, Setting, setIcon } from "obsidian";
import TategakiV2Plugin from "../../../core/plugin";
import { HEADING_FONT_SCALE_MIN, HEADING_FONT_SCALE_MAX, HEADING_FONT_SCALE_STEP, normalizeHeadingFontScale } from "../../../core/heading-font-scale";
import { OBSIDIAN_BODY_FONT, OBSIDIAN_HEADING_FONT } from "../../../core/theme-apply";
import { debugWarn, debugError } from "../../logger";
import { showConfirmModal } from "../confirm-modal";
import {
	localizePresetThemeName,
	t,
} from "../../i18n";
import {
	formatSoTTypewriterHighlightOpacityForUi,
	formatSoTTypewriterNonFocusOpacityForUi,
	formatSoTTypewriterFollowBandRatioForUi,
	formatSoTTypewriterOffsetRatioForUi,
	resolveSelectionModeSettingUiState,
	resolveSoTTypewriterHighlightOpacityFromUiPercent,
	resolveSoTTypewriterNonFocusOpacityFromUiPercent,
	resolveSoTTypewriterFollowBandRatioFromUiPercent,
	resolveSoTTypewriterOffsetRatioFromUiPercent,
} from "./settings-panel-state";
import { resolveAutoTcyDigitRange } from "../../aozora-tcy";
import { setElementHidden } from "../../element-visibility";

/** The controls of a section that can have the focus (A0b round 2: the focus goes back to the same one when the panel is built again). */
const PANEL_FOCUSABLE = "select, input, button, textarea";

const SETTINGS_PANEL_EN_TEXT: Record<string, string> = {
	テーマ名を入力: "Enter theme name",
	テーマ名: "Theme name",
	"例: マイテーマ": "e.g. My Theme",
	クリックして色を変更: "Click to change color",
	"CE補助(IME)中は反映されません":
		"Not applied while CE assist (IME) is enabled.",
	基本設定: "Basic",
	書字方向: "Writing direction",
	縦書きまたは横書きを選択: "Choose vertical or horizontal writing.",
	縦書き: "Vertical",
	横書き: "Horizontal",
	使用する: "Use",
	使用しない: "Do not use",
	全文プレーン表示: "Full plain-text view",
	"旧執筆モードの選択方法":
		"Selection behavior in the legacy writing mode",
	"Markdown装飾・ルビの表示を行わず、記号をそのまま表示します（段落プレーン編集は無効）":
		"Show raw Markdown symbols without rich formatting/ruby (paragraph plain editing is disabled).",
	有効: "Enabled",
	無効: "Disabled",
	用紙枠の表示: "Show page frame",
	"用紙枠を表示するか、全画面表示にするかを選択":
		"Choose page frame view or full-screen view.",
	表示中: "Visible",
	非表示: "Hidden",
	フォント: "Font",
	"ゴシック体、明朝体、またはカスタムフォントを選択できます":
		"Choose sans-serif, serif, or a custom font.",
	ゴシック体: "Sans-serif",
	明朝体: "Serif",
	カスタム: "Custom",
	"各システムの標準的なフォントが使用されます。":
		"Uses standard fonts available on your system.",
	カスタムフォント: "Custom fonts",
	"フォント名を入力（例: 游明朝）":
		"Enter font family name (e.g. Yu Mincho).",
	追加: "Add",
	削除: "Delete",
	フォントサイズ: "Font size",
	文字の大きさを調整: "Adjust text size.",
	行間: "Line height",
	行の間隔を調整: "Adjust line spacing.",
	文字間: "Letter spacing",
	"文字の間隔を調整（0 = 通常）": "Adjust letter spacing (0 = normal).",
	ルビ: "Ruby",
	ルビ表示: "Show ruby",
	"オフにするとルビタグを生成せず、青空記法（｜本文《よみ》）のまま表示します":
		"When off, ruby tags are not rendered and Aozora notation is shown as-is.",
	ルビサイズ: "Ruby size",
	"ルビ（ふりがな）の大きさを調整": "Adjust ruby (furigana) size.",
	ルビ位置オフセット: "Ruby offset",
	"左＝文字に近づける / 右＝文字から遠ざける（縦は加減算、横は逆符号で加減算）":
		"Left = closer to text / Right = farther from text.",
	縦中横: "TCY",
	自動縦中横: "Auto TCY",
	"短い英数字列を表示時のみ縦中横として扱います。必要に応じて対象桁数や数字限定を設定できます":
		"Short alphanumeric sequences are treated as display-only TCY. You can adjust the digit range and optionally limit matches to digits.",
	"数字だけを対象にする": "Digits only",
	"ON にしても !! / !? / ?? は常に自動TCYの対象です":
		"Even when enabled, !! / !? / ?? are always matched by Auto TCY.",
	最小桁数: "Minimum digits",
	"自動TCYにする対象列の最小桁数を選択": "Choose the minimum digit count for Auto TCY targets.",
	最大桁数: "Maximum digits",
	"自動TCYにする対象列の最大桁数を選択": "Choose the maximum digit count for Auto TCY targets.",
	色設定: "Colors",
	本文色: "Text color",
	ページ色: "Page color",
	背景色: "Background color",
	見出し設定: "Heading",
	見出しフォント: "Heading font",
	"見出し専用のフォントを選択（本文のカスタムフォントも使用可能）":
		"Choose a heading font (custom body fonts can also be used).",
	本文と同じ: "Same as body",
	見出し文字色: "Heading text color",
	見出し文字色をリセット: "Reset heading color",
	本文と同じ色に戻します: "Revert to body text color.",
	リセット: "Reset",
	見出し後マージン: "Margin after heading",
	"見出しの後（縦書き：左側、横書き：下側）のマージン（em）":
		"Margin after the heading (vertical: left side, horizontal: bottom) in em.",
	見出し区切り線: "Heading divider lines",
	"区切り線を表示する見出しレベルを選択":
		"Choose which heading levels show divider lines.",
	見出し位置: "Heading alignment",
	見出しテキストの配置位置: "Position of heading text.",
	上: "Top",
	下: "Bottom",
	選択モード: "Selection mode",
	クリック優先: "Prefer clicks",
	ドラッグ選択優先: "Prefer drag selection",
	"クリック位置の反映を優先するか、ドラッグ選択の自然さを優先するかを選びます。":
		"Choose whether to prioritize click placement or natural drag selection.",
	"タイトル・著者表示": "Titles and credits",
	"見出しを章扉に設定すると、フロントマターは簡易表紙として扱われます":
		"When headings are set to chapter title pages, the title and credits are treated as a title page.",
	ページビューア表示方式: "Page viewer display style",
	"フロントマターを本文先頭に流すか、簡易表紙にするかを選びます":
		"Choose whether the title and credits flow into the document body or appear on a title page.",
	本文先頭: "Inline at document start",
	簡易表紙: "Title page",
	"簡易表紙のレイアウト": "Title page layout",
	"簡易表紙の配置方式を選びます":
		"Choose how the title page is arranged.",
	通常: "Normal",
	中央配置: "Centered",
	"簡易表紙の文字方向": "Title page writing direction",
	"中央配置の書字方向を指定します":
		"Choose the writing direction used for the centered layout.",
	本文に合わせる: "Match body writing direction",
	余白設定: "Margins",
	上余白: "Top padding",
	"ページ上部の余白を調整（0〜200px）": "Adjust top padding (0-200px).",
	下余白: "Bottom padding",
	"ページ下部の余白を調整（0〜200px）": "Adjust bottom padding (0-200px).",
	キャレット設定: "Caret",
	キャレットの色: "Caret color",
	"本文色 / ハイライト色 / カスタム色 から選択できます":
		"Choose text color / highlight color / custom color.",
	ハイライト色: "Highlight color",
	カスタム色: "Custom color",
	キャレットのカスタム色: "Custom caret color",
	キャレットの幅: "Caret width",
	"キャレットの太さを調整します（px）": "Adjust caret width (px).",
	IME表示の補正: "IME offsets",
	"横書き: 上方向補正": "Horizontal: vertical offset",
	"横書きIMEの表示位置を、既定値から上方向(+) / 下方向(-)に調整します（相対値・em単位、0=既定）":
		"Adjust horizontal IME position relative to the default, up (+) / down (-) in em (0 = default).",
	"縦書き: 右方向補正": "Vertical: horizontal offset",
	"縦書きIMEの表示位置を、既定値から右方向(+) / 左方向(-)に調整します（相対値・em単位、0=既定）":
		"Adjust vertical IME position relative to the default, right (+) / left (-) in em (0 = default).",
	"タイトル・著者を表示": "Show titles and credits",
	"YAML自体ではなく、title/authorなどの内容を本文先頭に表示します":
		"Show title/author info at the top instead of raw YAML.",
	ページビューア: "Page viewer",
	ヘッダーの内容: "Header content",
	ページビューアのヘッダーに表示する内容を選びます:
		"Choose what to show in page viewer header.",
	表示しない: "None",
	タイトル: "Title",
	ページ番号: "Page number",
	ヘッダーの位置: "Header alignment",
	"ヘッダーの表示位置（左/中央/右）を選びます":
		"Choose header alignment (left/center/right).",
	左: "Left",
	中央: "Center",
	右: "Right",
	フッターの内容: "Footer content",
	ページビューアのフッターに表示する内容を選びます:
		"Choose what to show in page viewer footer.",
	フッターの位置: "Footer alignment",
	"フッターの表示位置（左/中央/右）を選びます":
		"Choose footer alignment (left/center/right).",
	ページ番号の形式: "Page number format",
	"現在ページのみ / 現在ページと総ページ数 を選べます":
		"Choose current page only or current/total pages.",
	現在ページ: "Current page",
	"現在ページ/総ページ数": "Current/total pages",
	ページ遷移アニメーション: "Page transition",
	ページ移動時の視覚効果を選びます:
		"Choose transition effect when changing pages.",
	なし: "None",
	フェード: "Fade",
	スライド: "Slide",
	ぼかし: "Blur",
	"ページビューア本文エリアの上余白を調整（0〜200px）":
		"Adjust top padding of page viewer content area (0-200px).",
	"ページビューア本文エリアの下余白を調整（0〜200px）":
		"Adjust bottom padding of page viewer content area (0-200px).",
	"見出しのページ扱い": "Heading pagination",
	"見出し前での改ページまたは章扉ページの挿入方式を選びます":
		"Choose whether to insert a page break or a chapter title page before headings.",
	改ページ: "Page break",
	章扉: "Chapter title page",
	対象見出しレベル: "Target heading level",
	"改ページまたは章扉の対象となる見出しレベルを指定します":
		"Choose which heading level and above receives page breaks or chapter title pages.",
	見出し前改ページ: "Page break before headings",
	"指定レベル以上の見出しの前で改ページします（0=無効）":
		"Insert a page break before headings at or above this level (0=off).",
	"H1以上": "H1 and above",
	"H2以上": "H2 and above",
	"H3以上": "H3 and above",
	"H4以上": "H4 and above",
	"H5以上": "H5 and above",
	"H6以上": "H6 and above",
	テーマ: "Theme",
	アプリテーマ: "App theme",
	デフォルト: "Default",
	"アッシュベリー（ライト）": "Ashberry (Light)",
	"アッシュベリー（ダーク）": "Ashberry (Dark)",
	ダスティネイビー: "Dusty Navy",
	ダーク: "Dark",
	紙風: "Paper",
	再適用: "Reapply",
	現在の設定をテーマとして保存: "Save current settings as theme",
};

function isEnglishUi(): boolean {
	return t("common.cancel") === "Cancel";
}

function sp(text: string): string {
	if (!isEnglishUi()) return text;
	const direct = SETTINGS_PANEL_EN_TEXT[text];
	if (direct) return direct;
	const chooseMatch = text.match(/^(.+)を選択$/);
	if (chooseMatch) {
		return `Choose ${sp(chooseMatch[1])}`;
	}
	return text;
}

function localizeSettingsPanelDom(root: HTMLElement): void {
	if (!isEnglishUi()) return;

	const walker = activeDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	let node: Node | null = walker.nextNode();
	while (node) {
		const raw = node.nodeValue ?? "";
		const leading = raw.match(/^\s*/)?.[0] ?? "";
		const trailing = raw.match(/\s*$/)?.[0] ?? "";
		const core = raw.slice(leading.length, raw.length - trailing.length);
		if (core) {
			const translated = sp(core);
			if (translated !== core) {
				node.nodeValue = `${leading}${translated}${trailing}`;
			}
		}
		node = walker.nextNode();
	}

	const elements = root.querySelectorAll<HTMLElement>("*");
	elements.forEach((el) => {
		const ariaLabel = el.getAttribute("aria-label");
		if (ariaLabel) {
			const next = sp(ariaLabel);
			if (next !== ariaLabel) {
				el.setAttribute("aria-label", next);
			}
		}
		if (el.instanceOf(HTMLInputElement) && el.placeholder) {
			el.placeholder = sp(el.placeholder);
		}
		if (el.instanceOf(HTMLOptGroupElement) && el.label) {
			el.label = sp(el.label);
		}
	});
}

const IME_OFFSET_RELATIVE_MIN = -1;
const IME_OFFSET_RELATIVE_MAX = 1;

function clampImeOffsetRelative(value: number): number {
	return Math.max(
		IME_OFFSET_RELATIVE_MIN,
		Math.min(IME_OFFSET_RELATIVE_MAX, value),
	);
}

function toRelativeImeOffset(value: number | undefined, base: number): number {
	const absolute =
		typeof value === "number" && Number.isFinite(value) ? value : base;
	return clampImeOffsetRelative(absolute - base);
}

function fromRelativeImeOffset(relative: number, base: number): number {
	return base + clampImeOffsetRelative(relative);
}

/**
 * テーマ名入力用のモーダル
 */
class ThemeNameInputModal extends Modal {
	private onSubmit: (name: string) => void;
	private inputEl: HTMLInputElement | null = null;

	constructor(app: App, onSubmit: (name: string) => void) {
		super(app);
		this.onSubmit = onSubmit;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl("h2", { text: sp("テーマ名を入力") });

		new Setting(contentEl).setName(sp("テーマ名")).addText((text) => {
			this.inputEl = text.inputEl;
			text.setPlaceholder(sp("例: マイテーマ")).onChange(() => {
				// リアルタイム検証は不要
			});
			text.inputEl.addEventListener("keydown", (e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					this.submit();
				}
			});
		});

		new Setting(contentEl)
			.addButton((btn) =>
				btn.setButtonText(t("common.cancel")).onClick(() => {
					this.close();
				}),
			)
			.addButton((btn) =>
				btn
					.setButtonText(t("common.save"))
					.setCta()
					.onClick(() => {
						this.submit();
					}),
			);
		localizeSettingsPanelDom(contentEl);

		// フォーカスを当てる
		window.setTimeout(() => {
			if (this.inputEl) {
				this.inputEl.focus();
				this.inputEl.select();
			}
		}, 50);
	}

	private submit() {
		const name = this.inputEl?.value.trim();
		if (name) {
			this.onSubmit(name);
			this.close();
		}
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

type KnownPlatform =
	| "windows"
	| "mac"
	| "linux"
	| "android"
	| "ios"
	| "unknown";

// 1.4.0: 互換モード（"compat"）を廃止した。設定パネルは執筆・参照モードと同じ表示だけ。
// 1.5.0 A3d R1 (D-A3d-16): which view the panel was opened from. "sot" is the legacy writing mode (the default); "pm" is the new writing mode; "reading" is the page viewer. The legacy writing mode reads the selection mode and the IME offsets; the other two do not, so only "sot" gets those two sections.
export type SettingsPanelMode = "sot" | "pm" | "reading";
type SettingsPanelContext = {
	mode: SettingsPanelMode;
	isCeImeMode?: boolean;
	/**
	 * SoT で source mode (段落プレーン編集) / plain text view 中など、
	 * Typewriter 系機能が一時的に利用不可な状態にあるか。
	 * 保存値は変えずに、UI を非活性表示にするためのフラグ。
	 */
	sotTypewriterUnavailable?: boolean;
	sotTypewriterUnavailableReason?: string;
	onClose?: () => void;
};

const GENERIC_FONTS = [
	"serif",
	"sans-serif",
	"monospace",
	"cursive",
	"fantasy",
];
const COMMON_FONTS = [
	"Yu Mincho",
	"Hiragino Mincho ProN",
	"MS Mincho",
	"Noto Serif JP",
	"Source Han Serif",
	"Kozuka Mincho Pro",
	"Kozuka Gothic Pro",
	"Yu Gothic",
	"Hiragino Sans",
	"MS Gothic",
	"Noto Sans JP",
	"Source Han Sans",
	"Meiryo",
	"Arial",
	"Times New Roman",
	"Georgia",
	"Courier New",
	"Helvetica",
	"Helvetica Neue",
	"Segoe UI",
];

const LANGUAGE_FONT_GROUPS: Record<string, string[]> = {
	ja: [
		"Yu Mincho",
		"Yu Gothic",
		"Hiragino Mincho ProN",
		"Hiragino Sans",
		"Noto Serif JP",
		"Noto Sans JP",
		"Source Han Serif",
		"Source Han Sans",
		"Meiryo",
		"Kozuka Mincho Pro",
		"Kozuka Gothic Pro",
	],
	"zh-hans": [
		"Noto Sans SC",
		"Noto Serif SC",
		"Source Han Sans SC",
		"Source Han Serif SC",
		"PingFang SC",
		"Microsoft YaHei",
		"SimHei",
		"SimSun",
		"DengXian",
	],
	"zh-hant": [
		"Noto Sans TC",
		"Noto Serif TC",
		"Source Han Sans TC",
		"Source Han Serif TC",
		"PingFang TC",
		"PingFang HK",
		"PMingLiU",
		"MingLiU",
		"DFKai-SB",
	],
	zh: [
		"Source Han Sans",
		"Source Han Serif",
		"Noto Sans CJK SC",
		"Noto Serif CJK TC",
		"PingFang",
	],
	ko: [
		"Noto Sans KR",
		"Noto Serif KR",
		"Source Han Sans KR",
		"Source Han Serif KR",
		"Malgun Gothic",
		"Nanum Gothic",
		"Apple SD Gothic Neo",
		"Batang",
	],
	en: [
		"Times New Roman",
		"Georgia",
		"Garamond",
		"Baskerville",
		"Palatino",
		"Cambria",
		"Calibri",
		"Arial",
		"Helvetica",
		"Trebuchet MS",
		"Segoe UI",
	],
};

const HEX_COLOR_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function getTypedSelectValue<T extends string>(select: HTMLSelectElement): T {
	return select.value as T;
}

function normalizeHexColor(hex: string): string {
	const trimmed = hex.trim();
	if (!HEX_COLOR_PATTERN.test(trimmed)) {
		return trimmed;
	}
	if (trimmed.length === 4) {
		const r = trimmed[1];
		const g = trimmed[2];
		const b = trimmed[3];
		return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
	}
	return trimmed.toLowerCase();
}

function rgbToHex(rgb: string): string | null {
	const match = rgb.match(/\d+(\.\d+)?/g);
	if (!match || match.length < 3) {
		return null;
	}
	const values = match.slice(0, 3).map((part) => {
		const value = Math.round(Number(part));
		if (!Number.isFinite(value)) {
			return 0;
		}
		return Math.max(0, Math.min(255, value));
	});
	return `#${values.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function resolveColorForSwatch(
	rawColor: string | undefined,
	fallbackColor: string,
): string {
	const fallbackHex = normalizeHexColor(fallbackColor);
	const candidate = typeof rawColor === "string" ? rawColor.trim() : "";
	if (!candidate) {
		return fallbackHex;
	}
	if (HEX_COLOR_PATTERN.test(candidate)) {
		return normalizeHexColor(candidate);
	}
	if (typeof document === "undefined") {
		return fallbackHex;
	}
	const probe = createSpan();
	probe.classList.add("tategaki-hidden-probe");
	probe.style.color = candidate;
	if (!probe.style.color) {
		return fallbackHex;
	}
	activeDocument.body.appendChild(probe);
	const computed = getComputedStyle(probe).color;
	activeDocument.body.removeChild(probe);
	const resolvedHex = rgbToHex(computed);
	return resolvedHex ?? fallbackHex;
}

function detectPlatform(): KnownPlatform {
	// Check iOS before macOS: Platform.isMacOS is also true on iPhone / iPad.
	if (Platform.isAndroidApp) return "android";
	if (Platform.isIosApp) return "ios";
	if (Platform.isMacOS) return "mac";
	if (Platform.isWin) return "windows";
	if (Platform.isLinux) return "linux";
	return "unknown";
}

function detectPreferredLanguages(): string[] {
	if (typeof navigator === "undefined") {
		return [];
	}
	const rawLanguages =
		Array.isArray(navigator.languages) && navigator.languages.length > 0
			? navigator.languages
			: navigator.language
				? [navigator.language]
				: [];
	return rawLanguages
		.map((lang) => (lang ?? "").toLowerCase())
		.filter((lang) => lang.length > 0);
}

function getPlatformFonts(platform: KnownPlatform): string[] {
	const map: Record<KnownPlatform, string[]> = {
		windows: [
			"Yu Mincho",
			"Yu Gothic",
			"MS Mincho",
			"MS PMincho",
			"MS Gothic",
			"MS PGothic",
			"Meiryo",
			"Meiryo UI",
			"Segoe UI",
			"Calibri",
			"Verdana",
			"Tahoma",
		],
		mac: [
			"Hiragino Mincho ProN",
			"Hiragino Sans",
			"SF Pro Display",
			"SF Pro Text",
			"Helvetica Neue",
			"Helvetica",
			"Arial",
			"Times",
			"PingFang SC",
			"PingFang TC",
		],
		linux: [
			"Noto Sans JP",
			"Noto Serif JP",
			"Source Han Sans",
			"Source Han Serif",
			"DejaVu Sans",
			"DejaVu Serif",
			"Liberation Sans",
			"Liberation Serif",
			"Ubuntu",
			"Roboto",
		],
		android: [
			"Roboto",
			"Droid Sans",
			"Droid Sans Fallback",
			"Noto Sans CJK JP",
			"Noto Serif CJK JP",
			"Noto Sans",
		],
		ios: [
			"SF Pro Display",
			"SF Pro Text",
			"Helvetica Neue",
			"PingFang SC",
			"PingFang TC",
			"Hiragino Sans",
			"Arial",
		],
		unknown: [],
	};
	return map[platform] ?? [];
}

function normalizeLanguageCodes(rawLanguages: string[]): string[] {
	const normalized: string[] = [];
	for (const lang of rawLanguages) {
		const parts = lang.split("-");
		const base = parts[0];
		if (base === "zh") {
			const lower = lang.toLowerCase();
			if (
				lower.includes("hant") ||
				lower.endsWith("-tw") ||
				lower.endsWith("-hk") ||
				lower.endsWith("-mo")
			) {
				normalized.push("zh-hant");
			} else {
				normalized.push("zh-hans");
			}
			normalized.push("zh");
		} else {
			normalized.push(base);
		}
	}
	return Array.from(new Set(normalized));
}

function getLanguagePreferredFonts(languages: string[]): string[] {
	const codes = normalizeLanguageCodes(languages);
	const collected: string[] = [];
	for (const code of codes) {
		const fonts = LANGUAGE_FONT_GROUPS[code];
		if (fonts) {
			collected.push(...fonts);
		}
	}
	// 英語をデフォルトフォールバックとして結合
	if (!codes.includes("en") && LANGUAGE_FONT_GROUPS.en) {
		collected.push(...LANGUAGE_FONT_GROUPS.en);
	}
	return collected;
}

function dedupeFonts(fonts: string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const font of fonts) {
		const trimmed = font.trim();
		if (!trimmed) continue;
		const key = trimmed.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(trimmed);
	}
	return result;
}

function expandFontFamilies(entries: string[]): string[] {
	const expanded: string[] = [];
	for (const entry of entries) {
		const trimmed = entry.trim();
		if (!trimmed) continue;
		expanded.push(trimmed);
		if (trimmed.includes(",")) {
			const parts = trimmed.split(",");
			for (const part of parts) {
				const sub = part.trim().replace(/^["']|["']$/g, "");
				if (sub) {
					expanded.push(sub);
				}
			}
		}
	}
	return expanded;
}

function shouldAttemptDetection(font: string): boolean {
	if (!font) return false;
	if (font.includes(",")) return false; // 複合指定はそのまま表示
	const lower = font.toLowerCase();
	return !GENERIC_FONTS.includes(lower);
}

function canUseCanvasDetection(): boolean {
	return (
		typeof document !== "undefined" &&
		typeof activeDocument.createElement === "function"
	);
}

async function detectAvailableFonts(
	candidates: string[],
): Promise<Set<string>> {
	const detected = new Set<string>();

	if (!canUseCanvasDetection()) {
		return detected;
	}

	const canvas = createEl("canvas");
	const ctx = canvas.getContext("2d");
	if (!ctx) {
		return detected;
	}

	const testText = "縦書きABC123漢字かなカナ";
	const baseFontSize = "20px";
	ctx.font = `${baseFontSize} serif`;
	const baseWidth = ctx.measureText(testText).width;

	await Promise.all(
		candidates.map((font) => {
			try {
				ctx.font = `${baseFontSize} "${font}", serif`;
				const width = ctx.measureText(testText).width;
				if (Math.abs(width - baseWidth) > 0.5) {
					detected.add(font.toLowerCase());
				}
			} catch {
				// ignore invalid font errors
			}
		}),
	);

	return detected;
}

interface SystemFontOptions {
	customFonts?: string[];
	includeFamilies?: string[];
}

// 注: この関数は現在使用されていませんが、将来的なカスタマイズのために残しています
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- currently unused; kept for future customization
async function getSystemFonts(
	options: SystemFontOptions = {},
): Promise<string[]> {
	const platform = detectPlatform();
	const languagePrefs = detectPreferredLanguages();

	const customFonts = dedupeFonts(options.customFonts ?? []);
	const includeFamilies = expandFontFamilies(
		options.includeFamilies ?? [DEFAULT_V2_SETTINGS.common.fontFamily],
	);

	const candidates = dedupeFonts([
		...customFonts,
		...getLanguagePreferredFonts(languagePrefs),
		...getPlatformFonts(platform),
		...COMMON_FONTS,
		...includeFamilies,
		...GENERIC_FONTS,
	]);

	const detectionTargets = candidates.filter(shouldAttemptDetection);
	let detectedFonts = new Set<string>();

	try {
		detectedFonts = await detectAvailableFonts(detectionTargets);
	} catch (error) {
		debugWarn("Tategaki SettingsPanel: font detection failed", error);
	}

	const customFontSet = new Set(
		customFonts.map((font) => font.toLowerCase()),
	);
	const includeSet = new Set(
		includeFamilies.map((font) => font.toLowerCase()),
	);

	const ordered: string[] = [];
	for (const font of candidates) {
		const key = font.toLowerCase();
		const isGeneric = GENERIC_FONTS.includes(key);
		const isDetected = detectedFonts.has(key);

		if (
			customFontSet.has(key) ||
			includeSet.has(key) ||
			isDetected ||
			isGeneric ||
			!shouldAttemptDetection(font)
		) {
			ordered.push(font);
		}
	}

	const nonGeneric = ordered.filter(
		(font) => !GENERIC_FONTS.includes(font.toLowerCase()),
	);
	const genericOnly = ordered.filter((font) =>
		GENERIC_FONTS.includes(font.toLowerCase()),
	);

	return [...dedupeFonts(nonGeneric), ...dedupeFonts(genericOnly)];
}

/**
 * カラーピッカーを開く
 */
function openColorPicker(
	title: string,
	initialColor: string,
	onColorSelect: (color: string) => void,
): void {
	const modal = createDiv();
	modal.className = "tategaki-color-picker-modal";

	const content = createDiv();
	content.className = "tategaki-color-picker-content";

	const titleEl = createEl("h3");
	titleEl.textContent = title;
	titleEl.className = "tategaki-color-picker-title";

	const inputContainer = createDiv();
	inputContainer.className = "tategaki-color-picker-inputs";

	const colorInput = createEl("input");
	colorInput.type = "color";
	colorInput.value = initialColor;
	colorInput.className = "tategaki-color-picker-color-input";

	const textInput = createEl("input");
	textInput.type = "text";
	textInput.value = initialColor;
	textInput.className = "tategaki-color-picker-text-input";

	colorInput.addEventListener("input", () => {
		textInput.value = colorInput.value;
	});

	textInput.addEventListener("input", () => {
		if (/^#[0-9a-fA-F]{6}$/.test(textInput.value)) {
			colorInput.value = textInput.value;
		}
	});

	const buttonContainer = createDiv();
	buttonContainer.className = "tategaki-color-picker-buttons";

	const cancelButton = createEl("button");
	cancelButton.textContent = t("common.cancel");
	cancelButton.className = "mod-cta";

	const okButton = createEl("button");
	okButton.textContent = t("common.ok");
	okButton.className = "mod-cta";

	const closeModal = () => {
		// Whichever window's body the modal was put in (the active one when it opened), it comes off from there.
		modal.remove();
	};

	cancelButton.addEventListener("click", closeModal);
	okButton.addEventListener("click", () => {
		onColorSelect(colorInput.value);
		closeModal();
	});

	textInput.addEventListener("keydown", (e) => {
		if (e.key === "Enter") {
			onColorSelect(colorInput.value);
			closeModal();
		} else if (e.key === "Escape") {
			closeModal();
		}
	});

	modal.addEventListener("click", (e) => {
		if (e.target === modal) {
			closeModal();
		}
	});

	inputContainer.appendChild(colorInput);
	inputContainer.appendChild(textInput);
	buttonContainer.appendChild(cancelButton);
	buttonContainer.appendChild(okButton);
	content.appendChild(titleEl);
	content.appendChild(inputContainer);
	content.appendChild(buttonContainer);
	modal.appendChild(content);
	activeDocument.body.appendChild(modal);

	window.setTimeout(() => textInput.focus(), 100);
}

/**
 * 設定パネルモーダル
 */
export class SettingsPanelModal extends Modal {
	private plugin: TategakiV2Plugin;
	private onSettingsChange: (
		settings: Partial<TategakiV2Settings>,
	) => void | Promise<void>;
	private tempSettings: TategakiV2Settings;
	private panelContext: SettingsPanelContext;
	private applySettingsTimer: number | null = null;
	private lastAppliedSettingsSnapshot = "";
	private static readonly APPLY_DEBOUNCE_MS = 120;

	constructor(
		app: App,
		plugin: TategakiV2Plugin,
		onSettingsChange: (
			settings: Partial<TategakiV2Settings>,
		) => void | Promise<void>,
		context?: Partial<SettingsPanelContext>,
	) {
		super(app);
		this.plugin = plugin;
		this.onSettingsChange = onSettingsChange;
		this.tempSettings = JSON.parse(JSON.stringify(plugin.settings)) as TategakiV2Settings;
		if (!Array.isArray(this.tempSettings.customFonts)) {
			this.tempSettings.customFonts = [];
		}
		this.panelContext = {
			mode: context?.mode ?? "sot",
			isCeImeMode: context?.isCeImeMode ?? false,
			sotTypewriterUnavailable:
				context?.sotTypewriterUnavailable ?? false,
			sotTypewriterUnavailableReason:
				context?.sotTypewriterUnavailableReason,
			onClose: context?.onClose,
		};
	}

	/** A0b round 2: the sections the user opened or closed in this modal (by section key). */
	private readonly sectionOpen = new Map<string, boolean>();

	/**
	 * A0b round 2: what to keep when the panel is built again: the scroll of the settings, and the control that has the focus (the section it is in, and its place among that section's controls).
	 * null when there is nothing built yet (the first time).
	 */
	private captureView(): { scrollTop: number; focus: { key: string; index: number } | null } | null {
		const scroll = this.contentEl.querySelector<HTMLElement>(".tategaki-settings-scroll-container");
		if (!scroll) return null;
		let focus: { key: string; index: number } | null = null;
		const active = this.contentEl.ownerDocument.activeElement;
		const section = active && scroll.contains(active) ? active.closest(".tategaki-settings-section") : null;
		const key = section?.getAttribute("data-section-key");
		if (section && key) {
			const index = Array.from(section.querySelectorAll(PANEL_FOCUSABLE)).indexOf(active as Element);
			if (index >= 0) focus = { key, index };
		}
		return { scrollTop: scroll.scrollTop, focus };
	}

	/** A0b round 2: the scroll and the focus back, after the panel was built again (the same control, unless it is disabled now). */
	private restoreView(kept: { scrollTop: number; focus: { key: string; index: number } | null } | null, scroll: HTMLElement): void {
		if (!kept) return;
		scroll.scrollTop = kept.scrollTop;
		if (kept.focus) {
			const { key, index } = kept.focus;
			const section = Array.from(scroll.querySelectorAll<HTMLElement>(".tategaki-settings-section")).find((s) => s.getAttribute("data-section-key") === key);
			const control = section ? Array.from(section.querySelectorAll<HTMLElement>(PANEL_FOCUSABLE))[index] : undefined;
			if (control && !(control as HTMLButtonElement).disabled) control.focus({ preventScroll: true });
		}
		// (set again after the layout, if the first set was cut short because the content was not laid out yet)
		if (Math.abs(scroll.scrollTop - kept.scrollTop) > 1) {
			scroll.ownerDocument.defaultView?.requestAnimationFrame(() => {
				if (scroll.isConnected) scroll.scrollTop = kept.scrollTop;
			});
		}
	}

	onOpen(): void {
		const { contentEl } = this;
		// A0b round 2: the panel is built again after a theme is applied and so on; what the user opened (the sections, the scroll, the focus) is kept for the same modal
		const kept = this.captureView();
		contentEl.empty();
		contentEl.addClass("tategaki-settings-modal");

		// 背景マスクを薄くして、背後のテキストを確認しながら設定できるようにする
		this.containerEl.addClass("tategaki-settings-modal-container");

		// タイトル
		contentEl.createEl("h2", { text: t("modal.settingsPanel.title") });

		// スクロール可能なコンテナ
		const scrollContainer = contentEl.createDiv(
			"settings-scroll-container tategaki-settings-scroll-container",
		);

		this.createSettingsUI(scrollContainer);
		localizeSettingsPanelDom(contentEl);
		this.restoreView(kept, scrollContainer);

		// プラグイン設定への導線
		const pluginSettingsFooter = contentEl.createDiv(
			"tategaki-settings-plugin-footer",
		);
		pluginSettingsFooter
			.createEl("button", {
				text: t("modal.settingsPanel.openPluginSettings"),
				cls: "tategaki-settings-plugin-footer-button",
			})
			.addEventListener("click", () => {
				this.close();
				this.plugin.openPluginSettings();
			});
		pluginSettingsFooter.createSpan({
			text: t("modal.settingsPanel.pluginSettingsHint"),
			cls: "tategaki-settings-plugin-footer-hint",
		});
	}

	/** 折りたたみ可能なセクションを作成 */
	private createCollapsibleSection(
		container: HTMLElement,
		icon: string,
		title: string,
		initiallyOpen: boolean,
		builder: (content: HTMLElement) => void,
	): HTMLElement {
		// A0b round 2: a section the user opened or closed in this modal keeps that when the panel is built again (the key is the icon and the title, which do not change)
		const sectionKey = `${icon}:${title}`;
		const initialOpen = this.sectionOpen.get(sectionKey) ?? initiallyOpen;
		const section = container.createDiv("tategaki-settings-section");
		section.setAttribute("data-section-key", sectionKey);

		// ヘッダー（クリックで開閉）
		const header = section.createDiv("tategaki-settings-section-header");
		header.setAttribute("aria-expanded", initialOpen ? "true" : "false");

		// 開閉矢印
		const chevron = header.createSpan();
		chevron.className = "tategaki-settings-section-chevron";
		setIcon(chevron, initialOpen ? "chevron-down" : "chevron-right");

		// アイコン（Lucide）
		const iconEl = header.createSpan();
		iconEl.className = "tategaki-settings-section-icon";
		setIcon(iconEl, icon);

		// タイトル
		const titleEl = header.createSpan();
		titleEl.textContent = sp(title);
		titleEl.className = "tategaki-settings-section-title";

		// コンテンツ領域
		const content = section.createDiv("tategaki-settings-section-content");
		if (initialOpen) {
			content.addClass("is-open");
		}

		let isOpen = initialOpen;
		header.addEventListener("click", () => {
			isOpen = !isOpen;
			this.sectionOpen.set(sectionKey, isOpen);
			setIcon(chevron, isOpen ? "chevron-down" : "chevron-right");
			header.setAttribute("aria-expanded", isOpen ? "true" : "false");
			content.toggleClass("is-open", isOpen);
		});

		builder(content);

		return section;
	}

	private createSettingsUI(container: HTMLElement): void {
		// Typewriter ON による disabled は refreshSelectionModeState で動的管理する。
		const selectionModeSettingState = resolveSelectionModeSettingUiState(
			this.panelContext.mode,
		);
		const isCeImeMode = !!this.panelContext.isCeImeMode;
		const imeDisabled = isCeImeMode;
		const imeDisabledReason = "CE補助(IME)中は反映されません";
		const caretWidthDisabled = isCeImeMode;
		const caretWidthReason = "CE補助(IME)中は反映されません";
		// スライダーへの参照を保持
		let lineHeightSlider: HTMLInputElement;
		let lineHeightValueSpan: HTMLSpanElement;
		let rubySizeSlider: HTMLInputElement;
		let rubySizeValueSpan: HTMLSpanElement;
		let rubyGapSlider: HTMLInputElement | null = null;
		let rubyGapValueSpan: HTMLSpanElement | null = null;
		let refreshHeadingAlignOptions: (() => void) | null = null;
		let refreshFrontmatterDisplayModeNotice: (() => void) | null = null;
		let refreshSelectionModeState: (() => void) | null = null;

		// ─── 基本設定 ───
		this.createCollapsibleSection(
			container,
			"sliders-horizontal",
			"基本設定",
			false,
			(content) => {
				// 書字方向
				this.createSettingItem(
					content,
					"書字方向",
					"縦書きまたは横書きを選択",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select";

						select.createEl("option", {
							text: "縦書き",
							value: "vertical-rl",
						});
						select.createEl("option", {
							text: "横書き",
							value: "horizontal-tb",
						});

						select.value = this.tempSettings.common.writingMode;

						select.addEventListener("change", () => {
							this.tempSettings.common.writingMode =
								getTypedSelectValue<WritingMode>(select);
							refreshHeadingAlignOptions?.();
							this.applySettings();
						});
					},
				);

				// 全文プレーン表示
				this.createSettingItem(
					content,
					"全文プレーン表示",
					"Markdown装飾・ルビの表示を行わず、記号をそのまま表示します（段落プレーン編集は無効）",
					(itemEl) => {
						const button = itemEl.createEl("button", {
							cls: "tategaki-toggle-button",
						});

						const getCurrent = () =>
							this.tempSettings.wysiwyg.plainTextView === true;

						const refresh = (enabled: boolean) => {
							this.updateToggleButton(
								button,
								enabled,
								"有効",
								"無効",
							);
						};

						refresh(getCurrent());

						button.addEventListener("click", () => {
							const next = !getCurrent();
							this.tempSettings.wysiwyg.plainTextView = next;
							refresh(next);
							this.applySettings();
						});
					},
				);

				// ページ枠の表示
				this.createSettingItem(
					content,
					"用紙枠の表示",
					"用紙枠を表示するか、全画面表示にするかを選択",
					(itemEl) => {
						const button = itemEl.createEl("button", {
							cls: "tategaki-toggle-button",
						});

						const isFrameVisible = () => {
							const rawScale = Number(
								this.tempSettings.common.pageScale ??
									DEFAULT_V2_SETTINGS.common.pageScale,
							);
							return rawScale <= 1;
						};

						const refresh = (visible: boolean) => {
							this.updateToggleButton(
								button,
								visible,
								"表示中",
								"非表示",
							);
						};

						refresh(isFrameVisible());

						button.addEventListener("click", () => {
							const nextVisible = !isFrameVisible();
							this.tempSettings.common.pageScale = nextVisible
								? 1.0
								: 1.05;
							refresh(nextVisible);
							this.applySettings();
						});
					},
				);
			},
		);

		// ─── フォント ───
		this.createCollapsibleSection(
			container,
			"type",
			"フォント",
			false,
			(content) => {
				// フォント選択
				this.createSettingItem(
					content,
					"フォント",
					"ゴシック体、明朝体、またはカスタムフォントを選択できます",
					(itemEl) => {
						if (!Array.isArray(this.tempSettings.customFonts)) {
							this.tempSettings.customFonts = [];
						}

						const wrapper = itemEl.createDiv(
							"tategaki-font-setting-wrapper",
						);

						const select = wrapper.createEl("select");
						select.className = "tategaki-settings-select";

						const sansSerifStack =
							'-apple-system, BlinkMacSystemFont, "Segoe UI", "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", "Source Han Sans", Roboto, "Helvetica Neue", Arial, sans-serif';
						const serifStack =
							'"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", "Noto Serif CJK JP", "Source Han Serif", Georgia, "Times New Roman", serif';

						select.createEl("option", {
							text: "ゴシック体",
							value: sansSerifStack,
						});
						select.createEl("option", {
							text: "明朝体",
							value: serifStack,
						});
						// A0b: Obsidian's own body font, as a CSS reference (it follows Obsidian's font); the label tells what it is now
						const obsidianFontName =
							this.plugin.describeObsidianBodyFont();
						select.createEl("option", {
							text: obsidianFontName
								? t("settings.font.obsidianBody", {
										font: obsidianFontName,
									})
								: t("settings.font.obsidianBody.plain"),
							value: OBSIDIAN_BODY_FONT,
						});

						const customOptionGroup = select.createEl("optgroup");
						customOptionGroup.label = sp("カスタム");

						const helper = wrapper.createDiv();
						helper.className = "tategaki-font-setting-helper";
						helper.textContent = sp(
							"各システムの標準的なフォントが使用されます。",
						);

						const customSection = wrapper.createDiv(
							"tategaki-font-custom-section",
						);

						const customLabel = customSection.createDiv();
						customLabel.className = "tategaki-font-custom-label";
						customLabel.textContent = sp("カスタムフォント");

						const inputRow = customSection.createDiv(
							"tategaki-font-custom-input-row",
						);

						const customInput = inputRow.createEl("input");
						customInput.type = "text";
						customInput.placeholder =
							sp("フォント名を入力（例: 游明朝）");
						customInput.className = "tategaki-font-custom-input";

						const addButton = inputRow.createEl("button");
						addButton.textContent = sp("追加");
						addButton.className = "tategaki-font-custom-add-button";

						const fontListContainer = customSection.createDiv(
							"tategaki-font-list-container",
						);

						let draggedIndex: number | null = null;

						const updateCustomOptions = () => {
							while (customOptionGroup.firstChild) {
								customOptionGroup.removeChild(
									customOptionGroup.firstChild,
								);
							}

							while (fontListContainer.firstChild) {
								fontListContainer.removeChild(
									fontListContainer.firstChild,
								);
							}

							if (
								this.tempSettings.customFonts &&
								this.tempSettings.customFonts.length > 0
							) {
								this.tempSettings.customFonts.forEach(
									(font, index) => {
										customOptionGroup.createEl("option", {
											text: font,
											value: font,
										});

										const fontItem =
											fontListContainer.createDiv();
										fontItem.draggable = true;
										fontItem.setAttribute(
											"data-font-index",
											index.toString(),
										);
										fontItem.className =
											"tategaki-custom-font-item";

										const dragHandle =
											fontItem.createSpan();
										dragHandle.textContent = "⋮⋮";
										dragHandle.className =
											"tategaki-custom-font-drag-handle";

										const fontName = fontItem.createSpan();
										fontName.textContent = font;
										fontName.className =
											"tategaki-custom-font-name";
										fontName.style.fontFamily = font;

										const deleteButton =
											fontItem.createEl("button");
										deleteButton.textContent = sp("削除");
										deleteButton.className =
											"tategaki-custom-font-delete-button";
										deleteButton.addEventListener(
											"click",
											() => {
												const idx =
													this.tempSettings.customFonts.indexOf(
														font,
													);
												if (idx > -1) {
													this.tempSettings.customFonts.splice(
														idx,
														1,
													);
													updateCustomOptions();

													if (
														this.tempSettings.common
															.fontFamily === font
													) {
														select.value =
															sansSerifStack;
														this.tempSettings.common.fontFamily =
															sansSerifStack;
														this.applySettings();
													}
												}
											},
										);

										fontItem.addEventListener(
											"dragstart",
											(e) => {
												draggedIndex = index;
												fontItem.addClass(
													"is-dragging",
												);
												if (e.dataTransfer) {
													e.dataTransfer.effectAllowed =
														"move";
												}
											},
										);

										fontItem.addEventListener(
											"dragend",
											() => {
												fontItem.removeClass(
													"is-dragging",
												);
												fontItem.removeClass(
													"drop-top",
												);
												fontItem.removeClass(
													"drop-bottom",
												);
												draggedIndex = null;
											},
										);

										fontItem.addEventListener(
											"dragover",
											(e) => {
												e.preventDefault();
												if (
													draggedIndex === null ||
													draggedIndex === index
												) {
													return;
												}
												if (e.dataTransfer) {
													e.dataTransfer.dropEffect =
														"move";
												}
												fontItem.toggleClass(
													"drop-top",
													draggedIndex < index,
												);
												fontItem.toggleClass(
													"drop-bottom",
													draggedIndex > index,
												);
											},
										);

										fontItem.addEventListener(
											"dragleave",
											() => {
												fontItem.removeClass(
													"drop-top",
												);
												fontItem.removeClass(
													"drop-bottom",
												);
											},
										);

										fontItem.addEventListener(
											"drop",
											(e) => {
												e.preventDefault();
												fontItem.removeClass(
													"drop-top",
												);
												fontItem.removeClass(
													"drop-bottom",
												);

												if (
													draggedIndex === null ||
													draggedIndex === index
												) {
													return;
												}

												const fonts = [
													...this.tempSettings
														.customFonts,
												];
												const [removed] = fonts.splice(
													draggedIndex,
													1,
												);
												fonts.splice(index, 0, removed);
												this.tempSettings.customFonts =
													fonts;

												updateCustomOptions();
												this.applySettings();
											},
										);
									},
								);
							}
						};

						const addCustomFont = () => {
							const raw = customInput.value.trim();
							if (!raw) return;
							if (!Array.isArray(this.tempSettings.customFonts)) {
								this.tempSettings.customFonts = [];
							}
							const exists = this.tempSettings.customFonts.some(
								(font) =>
									font.toLowerCase() === raw.toLowerCase(),
							);
							if (exists) {
								customInput.value = "";
								select.value = raw;
								this.tempSettings.common.fontFamily = raw;
								this.applySettings();
								return;
							}
							this.tempSettings.customFonts.push(raw);
							customInput.value = "";
							updateCustomOptions();
							select.value = raw;
							this.tempSettings.common.fontFamily = raw;
							this.applySettings();
						};

						addButton.addEventListener("click", () => {
							addCustomFont();
						});
						customInput.addEventListener("keydown", (event) => {
							if (event.key === "Enter" && !event.isComposing) {
								event.preventDefault();
								addCustomFont();
							}
						});

						select.addEventListener("change", () => {
							if (select.value) {
								this.tempSettings.common.fontFamily =
									select.value;
								this.applySettings();
							}
						});

						updateCustomOptions();
						const currentFont =
							this.tempSettings.common.fontFamily?.trim() ?? "";
						if (currentFont === OBSIDIAN_BODY_FONT) {
							select.value = OBSIDIAN_BODY_FONT;
						} else if (
							currentFont === sansSerifStack ||
							currentFont.includes("sans-serif") ||
							!currentFont
						) {
							select.value = sansSerifStack;
						} else if (
							currentFont === serifStack ||
							currentFont.includes("serif")
						) {
							select.value = serifStack;
						} else if (
							this.tempSettings.customFonts?.includes(currentFont)
						) {
							select.value = currentFont;
						} else {
							select.value = sansSerifStack;
						}
					},
					{ stacked: true },
				);

				// フォントサイズ
				this.createSettingItem(
					content,
					"フォントサイズ",
					"文字の大きさを調整",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "12";
						slider.max = "32";
						slider.step = "1";
						slider.value =
							this.tempSettings.common.fontSize.toString();
						slider.className = "tategaki-slider-input";

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent = `${this.tempSettings.common.fontSize}px`;
						valueSpan.className = "tategaki-slider-value";

						slider.addEventListener("input", () => {
							const value = parseInt(slider.value);
							this.tempSettings.common.fontSize = value;
							valueSpan.textContent = `${value}px`;
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);

				// 行間
				this.createSettingItem(
					content,
					"行間",
					"行の間隔を調整",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						lineHeightSlider = wrapper.createEl("input");
						lineHeightSlider.type = "range";
						lineHeightSlider.min = "1.5";
						lineHeightSlider.max = "3.0";
						lineHeightSlider.step = "0.1";
						lineHeightSlider.value =
							this.tempSettings.common.lineHeight.toFixed(1);

						lineHeightSlider.className = "tategaki-slider-input";

						lineHeightValueSpan = wrapper.createSpan();
						lineHeightValueSpan.textContent =
							this.tempSettings.common.lineHeight.toFixed(1);
						lineHeightValueSpan.className = "tategaki-slider-value";

						lineHeightSlider.addEventListener("input", () => {
							const value = parseFloat(lineHeightSlider.value);
							this.tempSettings.common.lineHeight = value;
							lineHeightValueSpan.textContent = value.toFixed(1);
							this.applySettings({ debounce: true });
						});

						lineHeightSlider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);

				// 文字間
				this.createSettingItem(
					content,
					"文字間",
					"文字の間隔を調整（0 = 通常）",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "-0.1";
						slider.max = "0.5";
						slider.step = "0.01";
						slider.value =
							this.tempSettings.common.letterSpacing.toString();
						slider.className = "tategaki-slider-input";

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent =
							this.tempSettings.common.letterSpacing.toFixed(2);
						valueSpan.className = "tategaki-slider-value";

						slider.addEventListener("input", () => {
							const value = parseFloat(slider.value);
							this.tempSettings.common.letterSpacing = value;
							valueSpan.textContent = value.toFixed(2);
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);
			},
		);

		// ─── ルビ ───
			this.createCollapsibleSection(
				container,
				"gem",
				"ルビ",
			false,
			(content) => {
				// ルビ表示
				this.createSettingItem(
					content,
					"ルビ表示",
					"オフにするとルビタグを生成せず、青空記法（｜本文《よみ》）のまま表示します",
					(itemEl) => {
						const button = itemEl.createEl("button", {
							cls: "tategaki-toggle-button",
						});

						const refresh = (enabled: boolean) => {
							this.updateToggleButton(
								button,
								enabled,
								"表示中",
								"非表示",
							);
						};

						const getCurrent = () =>
							this.tempSettings.wysiwyg.enableRuby !== false;

						refresh(getCurrent());

						button.addEventListener("click", () => {
							const next = !getCurrent();
							this.tempSettings.wysiwyg.enableRuby = next;
							refresh(next);
							this.applySettings();
						});
					},
				);

				// ルビサイズ
				this.createSettingItem(
					content,
					"ルビサイズ",
					"ルビ（ふりがな）の大きさを調整",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						rubySizeSlider = wrapper.createEl("input");
						rubySizeSlider.type = "range";
						rubySizeSlider.min = "0.3";
						rubySizeSlider.max = "1.0";
						rubySizeSlider.step = "0.05";
						rubySizeSlider.value =
							this.tempSettings.common.rubySize.toFixed(2);

						rubySizeSlider.className = "tategaki-slider-input";

						rubySizeValueSpan = wrapper.createSpan();
						rubySizeValueSpan.textContent =
							this.tempSettings.common.rubySize.toFixed(2);
						rubySizeValueSpan.className = "tategaki-slider-value";

						rubySizeSlider.addEventListener("input", () => {
							const value = parseFloat(rubySizeSlider.value);
							this.tempSettings.common.rubySize = value;
							rubySizeValueSpan.textContent = value.toFixed(2);
							this.applySettings({ debounce: true });
						});

						rubySizeSlider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);

				// ルビ位置
				this.createSettingItem(
					content,
					"ルビ位置オフセット",
					"左＝文字に近づける / 右＝文字から遠ざける（縦は加減算、横は逆符号で加減算）",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control is-wrap",
						);

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "-1.5";
						slider.max = "1.5";
						slider.step = "0.1";
						const initialValue = Math.min(
							1.5,
							Math.max(
								-1.5,
								this.tempSettings.common.rubyVerticalGap ?? 0,
							),
						);
						slider.value = initialValue.toString();
						slider.className = "tategaki-slider-input is-wide";
						rubyGapSlider = slider;

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent = initialValue.toFixed(1);
						valueSpan.className = "tategaki-slider-value is-wide";
						rubyGapValueSpan = valueSpan;

						const applyValue = (raw: number) => {
							const clamped = Math.min(1.5, Math.max(-1.5, raw));
							const vertical = clamped;
							const horizontal = -clamped - 1;
							this.tempSettings.common.rubyVerticalGap = vertical;
							this.tempSettings.common.rubyHorizontalGap =
								horizontal;
							if (rubyGapValueSpan) {
								rubyGapValueSpan.textContent =
									clamped.toFixed(1);
							}
							if (
								rubyGapSlider &&
								rubyGapSlider.value !== clamped.toString()
							) {
								rubyGapSlider.value = clamped.toString();
							}
						};

						slider.addEventListener("input", () => {
							const value = parseFloat(slider.value);
							applyValue(value);
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
					);
				},
			);

			// ─── 縦中横 ───
			this.createCollapsibleSection(
				container,
				"square-arrow-right",
				"縦中横",
				false,
				(content) => {
					this.createSettingItem(
						content,
						"自動縦中横",
						"短い英数字列を表示時のみ縦中横として扱います。必要に応じて対象桁数や数字限定を設定できます",
						(itemEl) => {
							const button = itemEl.createEl("button", {
								cls: "tategaki-toggle-button",
							});

							const refresh = (enabled: boolean) => {
								this.updateToggleButton(
									button,
									enabled,
									"有効",
									"無効",
								);
							};

							const getCurrent = () =>
								this.tempSettings.wysiwyg.enableAutoTcy === true;

							refresh(getCurrent());

							button.addEventListener("click", () => {
								const next = !getCurrent();
								this.tempSettings.wysiwyg.enableAutoTcy = next;
								refresh(next);
								this.applySettings();
							});
						},
					);

					this.createSettingItem(
						content,
						"数字だけを対象にする",
						"ON にしても !! / !? / ?? は常に自動TCYの対象です",
						(itemEl) => {
							const checkbox = itemEl.createEl("input", {
								type: "checkbox",
							});
							checkbox.checked =
								this.tempSettings.wysiwyg.autoTcyDigitsOnly === true;
							checkbox.setAttr(
								"aria-label",
								sp("数字だけを対象にする"),
							);
							checkbox.addEventListener("change", () => {
								this.tempSettings.wysiwyg.autoTcyDigitsOnly =
									checkbox.checked;
								this.applySettings();
							});
						},
					);

					const normalizeAutoTcyDigitSettings = () => {
						const digitRange = resolveAutoTcyDigitRange({
							minDigits:
								this.tempSettings.wysiwyg.autoTcyMinDigits,
							maxDigits:
								this.tempSettings.wysiwyg.autoTcyMaxDigits,
						});
						this.tempSettings.wysiwyg.autoTcyMinDigits =
							digitRange.minDigits;
						this.tempSettings.wysiwyg.autoTcyMaxDigits =
							digitRange.maxDigits;
						return digitRange;
					};
					let refreshAutoTcyMinDigits: (() => void) | null = null;
					let refreshAutoTcyMaxDigits: (() => void) | null = null;
					const refreshAutoTcyDigitSelects = () => {
						refreshAutoTcyMinDigits?.();
						refreshAutoTcyMaxDigits?.();
					};

					this.createSettingItem(
						content,
						"最小桁数",
						"自動TCYにする対象列の最小桁数を選択",
						(itemEl) => {
							const select = itemEl.createEl("select");
							select.className =
								"tategaki-settings-select is-medium";

							for (let digit = 1; digit <= 4; digit += 1) {
								select.createEl("option", {
									text: String(digit),
									value: String(digit),
								});
							}

							const refresh = () => {
								const digitRange =
									normalizeAutoTcyDigitSettings();
								select.value = String(digitRange.minDigits);
							};
							refreshAutoTcyMinDigits = refresh;

							refresh();

							select.addEventListener("change", () => {
								this.tempSettings.wysiwyg.autoTcyMinDigits =
									Number(select.value);
								refreshAutoTcyDigitSelects();
								this.applySettings();
							});
						},
					);

					this.createSettingItem(
						content,
						"最大桁数",
						"自動TCYにする対象列の最大桁数を選択",
						(itemEl) => {
							const select = itemEl.createEl("select");
							select.className =
								"tategaki-settings-select is-medium";

							for (let digit = 1; digit <= 4; digit += 1) {
								select.createEl("option", {
									text: String(digit),
									value: String(digit),
								});
							}

							const refresh = () => {
								const digitRange =
									normalizeAutoTcyDigitSettings();
								select.value = String(digitRange.maxDigits);
							};
							refreshAutoTcyMaxDigits = refresh;

							refresh();

							select.addEventListener("change", () => {
								this.tempSettings.wysiwyg.autoTcyMaxDigits =
									Number(select.value);
								refreshAutoTcyDigitSelects();
								this.applySettings();
							});
						},
					);
				},
			);

			// ─── 色設定 ───
			this.createCollapsibleSection(
			container,
			"palette",
			"色設定",
			false,
			(content) => {
				// 文字色
				this.createColorSettingItem(
					content,
					"本文色",
					this.tempSettings.common.textColor,
					DEFAULT_V2_SETTINGS.common.textColor,
					(color) => {
						this.tempSettings.common.textColor = color;
						this.applySettings();
					},
				);

				// ページ色
				this.createColorSettingItem(
					content,
					"ページ色",
					this.tempSettings.common.backgroundColor,
					DEFAULT_V2_SETTINGS.common.backgroundColor,
					(color) => {
						this.tempSettings.common.backgroundColor = color;
						this.applySettings();
					},
				);

				// 背景色
				this.createColorSettingItem(
					content,
					"背景色",
					this.tempSettings.common.pageBackgroundColor,
					DEFAULT_V2_SETTINGS.common.pageBackgroundColor,
					(color) => {
						this.tempSettings.common.pageBackgroundColor = color;
						this.applySettings();
					},
				);
			},
		);

		// ─── 見出し設定 ───
		this.createCollapsibleSection(
			container,
			"heading",
			"見出し設定",
			false,
			(content) => {
				let refreshHeadingColorSwatch: (() => void) | null = null;

				// 見出しフォント
				this.createSettingItem(
					content,
					"見出しフォント",
					"見出し専用のフォントを選択（本文のカスタムフォントも使用可能）",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-wide";

						const sansSerifStack =
							'-apple-system, BlinkMacSystemFont, "Segoe UI", "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", "Source Han Sans", Roboto, "Helvetica Neue", Arial, sans-serif';
						const serifStack =
							'"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", "Noto Serif CJK JP", "Source Han Serif", Georgia, "Times New Roman", serif';

						select.createEl("option", {
							text: "本文と同じ",
							value: "",
						});
						select.createEl("option", {
							text: "ゴシック体",
							value: sansSerifStack,
						});
						select.createEl("option", {
							text: "明朝体",
							value: serifStack,
						});
						// A0b: each level's own heading font in Obsidian (`--h1-font` to `--h6-font`), as CSS references
						select.createEl("option", {
							text: t("settings.font.obsidianHeading"),
							value: OBSIDIAN_HEADING_FONT,
						});

						const customOptionGroup = select.createEl("optgroup");
						customOptionGroup.label = sp("カスタム");

						const updateCustomOptions = () => {
							while (customOptionGroup.firstChild) {
								customOptionGroup.removeChild(
									customOptionGroup.firstChild,
								);
							}
							if (
								this.tempSettings.customFonts &&
								this.tempSettings.customFonts.length > 0
							) {
								this.tempSettings.customFonts.forEach(
									(font) => {
										customOptionGroup.createEl("option", {
											text: font,
											value: font,
										});
									},
								);
							}
						};

						updateCustomOptions();

						const currentHeadingFont =
							this.tempSettings.common.headingFontFamily?.trim() ??
							"";
						if (!currentHeadingFont) {
							select.value = "";
						} else if (currentHeadingFont === OBSIDIAN_HEADING_FONT) {
							select.value = OBSIDIAN_HEADING_FONT;
						} else if (
							currentHeadingFont === sansSerifStack ||
							currentHeadingFont.includes("sans-serif")
						) {
							select.value = sansSerifStack;
						} else if (
							currentHeadingFont === serifStack ||
							currentHeadingFont.includes("serif")
						) {
							select.value = serifStack;
						} else if (
							this.tempSettings.customFonts?.includes(
								currentHeadingFont,
							)
						) {
							select.value = currentHeadingFont;
						} else {
							if (currentHeadingFont) {
								customOptionGroup.createEl("option", {
									text: currentHeadingFont,
									value: currentHeadingFont,
								});
								select.value = currentHeadingFont;
							} else {
								select.value = "";
							}
						}

						select.addEventListener("change", () => {
							this.tempSettings.common.headingFontFamily =
								select.value;
							this.applySettings();
						});
					},
					{ stacked: true },
				);

				this.createSettingItem(
					content,
					t("settings.headingFontScale"),
					t("settings.headingFontScale.desc"),
					(itemEl) => {
						const wrapper = itemEl.createDiv("tategaki-slider-control");
						const slider = wrapper.createEl("input", {
							cls: "tategaki-slider-input",
							attr: { "aria-label": t("settings.headingFontScale") },
						});
						slider.type = "range";
						slider.min = String(HEADING_FONT_SCALE_MIN);
						slider.max = String(HEADING_FONT_SCALE_MAX);
						slider.step = String(HEADING_FONT_SCALE_STEP);
						slider.value = String(normalizeHeadingFontScale(this.tempSettings.common.headingFontScale));
						const valueSpan = wrapper.createSpan({ cls: "tategaki-slider-value", text: `${slider.value}%` });

						slider.addEventListener("input", () => {
							const value = normalizeHeadingFontScale(slider.valueAsNumber);
							this.tempSettings.common.headingFontScale = value;
							valueSpan.textContent = `${value}%`;
							this.applySettings({ debounce: true });
						});
						slider.addEventListener("change", () => this.applySettings());
					},
				);

				// 見出し文字色
				this.createSettingItem(
					content,
					"見出し文字色",
					sp("クリックして色を変更"),
					(itemEl) => {
						const colorButton = itemEl.createEl("button");
						colorButton.className = "tategaki-settings-color-button";
						const swatch = colorButton.createSpan({
							cls: "tategaki-settings-color-swatch",
						});

						const updateSwatch = () => {
							const currentColor =
								this.tempSettings.common.headingTextColor ||
								this.tempSettings.common.textColor;
							const fallbackColor =
								this.tempSettings.common.textColor ||
								DEFAULT_V2_SETTINGS.common.textColor;
							const resolvedColor = resolveColorForSwatch(
								currentColor,
								fallbackColor,
							);
							swatch.style.setProperty(
								"--tategaki-color-swatch",
								resolvedColor,
							);
						};

						refreshHeadingColorSwatch = updateSwatch;
						updateSwatch();

						colorButton.addEventListener("click", () => {
							const currentColor =
								this.tempSettings.common.headingTextColor ||
								this.tempSettings.common.textColor;
							const fallbackColor =
								this.tempSettings.common.textColor ||
								DEFAULT_V2_SETTINGS.common.textColor;
							const initialColor = resolveColorForSwatch(
								currentColor,
								fallbackColor,
							);
							openColorPicker(
								isEnglishUi()
									? `Choose ${sp("見出し文字色")}`
									: "見出し文字色を選択",
								initialColor,
								(newColor) => {
									this.tempSettings.common.headingTextColor =
										newColor;
									updateSwatch();
									this.applySettings();
								},
							);
						});
					},
				);

				// 見出し文字色リセットボタン
				this.createSettingItem(
					content,
					"見出し文字色をリセット",
					"本文と同じ色に戻します",
					(itemEl) => {
						const button = itemEl.createEl("button");
						button.textContent = sp("リセット");
						button.className = "tategaki-settings-action-button";
						button.addEventListener("click", () => {
							this.tempSettings.common.headingTextColor = "";
							refreshHeadingColorSwatch?.();
							this.applySettings();
						});
					},
				);

				// 見出し後マージン
				this.createSettingItem(
					content,
					"見出し後マージン",
					"見出しの後（縦書き：左側、横書き：下側）のマージン（em）",
					(itemEl) => {
						const wrapper = itemEl.createDiv("tategaki-slider-control");

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "0";
						slider.max = "1.5";
						slider.step = "0.05";
						const currentMargin = this.tempSettings.common.headingMarginAfter ?? 0.45;
						slider.value = currentMargin.toString();
						slider.className = "tategaki-slider-input";

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent = `${currentMargin.toFixed(2)}em`;
						valueSpan.className = "tategaki-slider-value is-wide";

						slider.addEventListener("input", () => {
							const value = parseFloat(slider.value);
							this.tempSettings.common.headingMarginAfter = value;
							valueSpan.textContent = `${value.toFixed(2)}em`;
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);

				// 見出し区切り線
				this.createSettingItem(
					content,
					"見出し区切り線",
					"区切り線を表示する見出しレベルを選択",
					(itemEl) => {
						const wrapper = itemEl.createDiv("tategaki-heading-divider-checks");
						const levels = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
						const currentDividers = this.tempSettings.common.headingDividerLevels ?? {
							h1: true, h2: true, h3: false, h4: false, h5: false, h6: false,
						};
						for (const level of levels) {
							const label = wrapper.createEl("label", { cls: "tategaki-heading-divider-label" });
							const checkbox = label.createEl("input", { type: "checkbox" });
							checkbox.checked = Boolean(currentDividers[level]);
							label.appendText(level.toUpperCase());
							checkbox.addEventListener("change", () => {
								if (!this.tempSettings.common.headingDividerLevels) {
									this.tempSettings.common.headingDividerLevels = {
										h1: true, h2: true, h3: false, h4: false, h5: false, h6: false,
									};
								}
								this.tempSettings.common.headingDividerLevels[level] = checkbox.checked;
								this.applySettings();
							});
						}
					},
				);

				// 見出しの位置
				this.createSettingItem(
					content,
					"見出し位置",
					"見出しテキストの配置位置",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select";

						const labelPairs: Record<string, [string, string]> = {
							start: ["上", "左"],
							center: ["中央", "中央"],
							end: ["下", "右"],
						};

						const updateOptions = () => {
							const selectedValue =
								this.tempSettings.common.headingAlign ??
								"start";
							const isVertical =
								this.tempSettings.common.writingMode !==
								"horizontal-tb";
							select.empty();
							for (const value of [
								"start",
								"center",
								"end",
							] as const) {
								const text = isVertical
									? labelPairs[value][0]
									: labelPairs[value][1];
								select.createEl("option", { text, value });
							}
							select.value = selectedValue;
						};

						refreshHeadingAlignOptions = updateOptions;
						updateOptions();
						select.addEventListener("change", () => {
							this.tempSettings.common.headingAlign =
								select.value as "start" | "center" | "end";
							this.applySettings();
						});
					},
				);
			},
		);

		// ─── 余白設定 ───
		this.createCollapsibleSection(
			container,
			"move-horizontal",
			"余白設定",
			false,
			(content) => {
				// 上余白
				this.createSettingItem(
					content,
					"上余白",
					"ページ上部の余白を調整（0〜200px）",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "0";
						slider.max = "200";
						slider.step = "2";
						slider.value = (
							this.tempSettings.wysiwyg.sotPaddingTop ?? 32
						).toString();
						slider.className = "tategaki-slider-input";

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent = `${this.tempSettings.wysiwyg.sotPaddingTop ?? 32}px`;
						valueSpan.className = "tategaki-slider-value is-wide";

						slider.addEventListener("input", () => {
							const value = parseInt(slider.value);
							this.tempSettings.wysiwyg.sotPaddingTop = value;
							valueSpan.textContent = `${value}px`;
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);

				// 下余白
				this.createSettingItem(
					content,
					"下余白",
					"ページ下部の余白を調整（0〜200px）",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "0";
						slider.max = "200";
						slider.step = "2";
						slider.value = (
							this.tempSettings.wysiwyg.sotPaddingBottom ?? 16
						).toString();
						slider.className = "tategaki-slider-input";

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent = `${this.tempSettings.wysiwyg.sotPaddingBottom ?? 16}px`;
						valueSpan.className = "tategaki-slider-value is-wide";

						slider.addEventListener("input", () => {
							const value = parseInt(slider.value);
							this.tempSettings.wysiwyg.sotPaddingBottom = value;
							valueSpan.textContent = `${value}px`;
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);
			},
		);

		// ─── 選択モード設定 ───（旧執筆モードから開いたときだけ。新執筆モード・ページビューアは読まない、A3d R1）
		if (this.panelContext.mode === "sot") this.createCollapsibleSection(
			container,
			"pointer",
			"選択モード",
			false,
			(content) => {
				this.createSettingItem(
					content,
					"旧執筆モードの選択方法",
					"クリック位置の反映を優先するか、ドラッグ選択の自然さを優先するかを選びます。",
					(itemEl, context) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select";

						select.createEl("option", {
							text: "クリック優先",
							value: "fast-click",
						});
						select.createEl("option", {
							text: "ドラッグ選択優先",
							value: "native-drag",
						});

						select.value =
							this.tempSettings.wysiwyg.sotSelectionMode ??
							"fast-click";

						select.addEventListener("change", () => {
							this.tempSettings.wysiwyg.sotSelectionMode =
								getTypedSelectValue<SoTSelectionMode>(select);
							this.applySettings();
						});

						// Typewriter ON/OFF 切り替え時に disabled 状態を動的更新するための hook
						if (context) {
							const { settingItem, infoContainer } = context;
							const twDisabledReason = infoContainer.createDiv({
								cls: "tategaki-settings-item-disabled-reason",
								text: "Typewriter スクロール中は選択方法が一時的にクリック優先になります。Typewriter スクロールをオフにすると、保存されている設定に戻ります。",
							});
							setElementHidden(twDisabledReason, true);

							refreshSelectionModeState = () => {
								const tw =
									this.tempSettings.wysiwyg
										.sotTypewriterMode === true;
								settingItem.toggleClass("is-disabled", tw);
								select.disabled = tw;
								setElementHidden(twDisabledReason, !tw);
							};
							// 初期状態を反映
							refreshSelectionModeState();
						}
					},
					selectionModeSettingState,
				);
			},
		);

		// （互換モード廃止前は、互換モードのときだけ出さなかった節。いまは常に出す）
		{
			const typewriterUnavailable =
				this.panelContext.sotTypewriterUnavailable === true;
			const typewriterDisabledReason = typewriterUnavailable
				? (this.panelContext.sotTypewriterUnavailableReason ?? "")
				: undefined;
			// 各項目には disabled だけ渡し、理由はセクション冒頭バナーに集約する
			const typewriterItemOptions = typewriterUnavailable
				? { disabled: true }
				: undefined;
			this.createCollapsibleSection(
				container,
				"scroll-text",
				t("settings.typewriter.section"),
				false,
				(content) => {
					if (typewriterUnavailable && typewriterDisabledReason) {
						content.createDiv({
							cls: "tategaki-settings-section-disabled-banner tategaki-settings-item-disabled-reason",
							text: sp(typewriterDisabledReason),
						});
					}
					this.createSettingItem(
						content,
						t("settings.sotTypewriterMode.name"),
						t("settings.sotTypewriterMode.desc"),
						(itemEl) => {
							const button = itemEl.createEl("button", {
								cls: "tategaki-toggle-button",
							});

							const getCurrent = () =>
								this.tempSettings.wysiwyg
									.sotTypewriterMode === true;

							const refresh = (enabled: boolean) => {
								this.updateToggleButton(
									button,
									enabled,
									t("settings.value.enabled"),
									t("settings.value.disabled"),
								);
							};

							refresh(getCurrent());

							button.addEventListener("click", () => {
								const next = !getCurrent();
								this.tempSettings.wysiwyg.sotTypewriterMode =
									next;
								refresh(next);
								refreshSelectionModeState?.();
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);

					this.createSettingItem(
						content,
						t("settings.sotTypewriterOffsetRatio.name"),
						t("settings.sotTypewriterOffsetRatio.desc"),
						(itemEl) => {
							const wrapper = itemEl.createDiv(
								"tategaki-slider-control",
							);

							const slider = wrapper.createEl("input");
							slider.type = "range";
							slider.min = "-40";
							slider.max = "40";
							slider.step = "1";
							const initialValue =
								this.tempSettings.wysiwyg
									.sotTypewriterOffsetRatio ??
								DEFAULT_V2_SETTINGS.wysiwyg
									.sotTypewriterOffsetRatio ??
								0;
							slider.value = Math.round(
								initialValue * 100,
							).toString();
							slider.className =
								"tategaki-slider-input is-medium";

							const valueSpan = wrapper.createSpan();
							valueSpan.textContent =
								formatSoTTypewriterOffsetRatioForUi(
									initialValue,
								);
							valueSpan.className =
								"tategaki-slider-value is-wide";

							slider.addEventListener("input", () => {
								const value =
									resolveSoTTypewriterOffsetRatioFromUiPercent(
										parseInt(slider.value, 10),
									);
								this.tempSettings.wysiwyg.sotTypewriterOffsetRatio =
									value;
								valueSpan.textContent =
									formatSoTTypewriterOffsetRatioForUi(value);
								this.applySettings({ debounce: true });
							});

							slider.addEventListener("change", () => {
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);

					this.createSettingItem(
						content,
						t("settings.sotTypewriterFollowBandRatio.name"),
						t("settings.sotTypewriterFollowBandRatio.desc"),
						(itemEl) => {
							const wrapper = itemEl.createDiv(
								"tategaki-slider-control",
							);

							const slider = wrapper.createEl("input");
							slider.type = "range";
							slider.min = "5";
							slider.max = "25";
							slider.step = "1";
							const initialValue =
								this.tempSettings.wysiwyg
									.sotTypewriterFollowBandRatio ??
								DEFAULT_V2_SETTINGS.wysiwyg
									.sotTypewriterFollowBandRatio ??
								0.16;
							slider.value = Math.round(
								initialValue * 100,
							).toString();
							slider.className =
								"tategaki-slider-input is-medium";

							const valueSpan = wrapper.createSpan();
							valueSpan.textContent =
								formatSoTTypewriterFollowBandRatioForUi(
									initialValue,
								);
							valueSpan.className =
								"tategaki-slider-value is-wide";

							slider.addEventListener("input", () => {
								const value =
									resolveSoTTypewriterFollowBandRatioFromUiPercent(
										parseInt(slider.value, 10),
									);
								this.tempSettings.wysiwyg.sotTypewriterFollowBandRatio =
									value;
								valueSpan.textContent =
									formatSoTTypewriterFollowBandRatioForUi(
										value,
									);
								this.applySettings({ debounce: true });
							});

							slider.addEventListener("change", () => {
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);

					content.createEl("h4", {
						text: t("settings.sotTypewriterVisualFocus.section"),
					});

					this.createSettingItem(
						content,
						t("settings.sotTypewriterBlockHighlightEnabled.name"),
						t("settings.sotTypewriterBlockHighlightEnabled.desc"),
						(itemEl) => {
							const button = itemEl.createEl("button", {
								cls: "tategaki-toggle-button",
							});

							const getCurrent = () =>
								this.tempSettings.wysiwyg
									.sotTypewriterBlockHighlightEnabled !==
								false;

							const refresh = (enabled: boolean) => {
								this.updateToggleButton(
									button,
									enabled,
									t("settings.value.enabled"),
									t("settings.value.disabled"),
								);
							};

							refresh(getCurrent());

							button.addEventListener("click", () => {
								const next = !getCurrent();
								this.tempSettings.wysiwyg
									.sotTypewriterBlockHighlightEnabled = next;
								refresh(next);
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);

					this.createSettingItem(
						content,
						t("settings.sotTypewriterCurrentLineHighlightEnabled.name"),
						t("settings.sotTypewriterCurrentLineHighlightEnabled.desc"),
						(itemEl) => {
							const button = itemEl.createEl("button", {
								cls: "tategaki-toggle-button",
							});

							const getCurrent = () =>
								this.tempSettings.wysiwyg
									.sotTypewriterCurrentLineHighlightEnabled !==
								false;

							const refresh = (enabled: boolean) => {
								this.updateToggleButton(
									button,
									enabled,
									t("settings.value.enabled"),
									t("settings.value.disabled"),
								);
							};

							refresh(getCurrent());

							button.addEventListener("click", () => {
								const next = !getCurrent();
								this.tempSettings.wysiwyg
									.sotTypewriterCurrentLineHighlightEnabled =
									next;
								refresh(next);
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);

					this.createSettingItem(
						content,
						t("settings.sotTypewriterNonFocusDimEnabled.name"),
						t("settings.sotTypewriterNonFocusDimEnabled.desc"),
						(itemEl) => {
							const button = itemEl.createEl("button", {
								cls: "tategaki-toggle-button",
							});

							const getCurrent = () =>
								this.tempSettings.wysiwyg
									.sotTypewriterNonFocusDimEnabled !== false;

							const refresh = (enabled: boolean) => {
								this.updateToggleButton(
									button,
									enabled,
									t("settings.value.enabled"),
									t("settings.value.disabled"),
								);
							};

							refresh(getCurrent());

							button.addEventListener("click", () => {
								const next = !getCurrent();
								this.tempSettings.wysiwyg
									.sotTypewriterNonFocusDimEnabled = next;
								refresh(next);
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);

					this.createColorSettingItem(
						content,
						t("settings.sotTypewriterBlockHighlightColor.name"),
						this.tempSettings.wysiwyg
							.sotTypewriterBlockHighlightColor ??
							DEFAULT_V2_SETTINGS.wysiwyg
								.sotTypewriterBlockHighlightColor ??
							"#1e90ff",
						DEFAULT_V2_SETTINGS.wysiwyg
							.sotTypewriterBlockHighlightColor ?? "#1e90ff",
						(color) => {
							this.tempSettings.wysiwyg
								.sotTypewriterBlockHighlightColor = color;
							this.applySettings();
						},
						typewriterItemOptions,
					);

					this.createSettingItem(
						content,
						t("settings.sotTypewriterBlockHighlightOpacity.name"),
						t("settings.sotTypewriterBlockHighlightOpacity.desc"),
						(itemEl) => {
							const wrapper = itemEl.createDiv(
								"tategaki-slider-control",
							);

							const slider = wrapper.createEl("input");
							slider.type = "range";
							slider.min = "0";
							slider.max = "100";
							slider.step = "1";
							const initialValue =
								this.tempSettings.wysiwyg
									.sotTypewriterBlockHighlightOpacity ??
								DEFAULT_V2_SETTINGS.wysiwyg
									.sotTypewriterBlockHighlightOpacity ??
								0.16;
							slider.value = Math.round(
								initialValue * 100,
							).toString();
							slider.className =
								"tategaki-slider-input is-medium";

							const valueSpan = wrapper.createSpan();
							valueSpan.textContent =
								formatSoTTypewriterHighlightOpacityForUi(
									initialValue,
								);
							valueSpan.className =
								"tategaki-slider-value is-wide";

							slider.addEventListener("input", () => {
								const value =
									resolveSoTTypewriterHighlightOpacityFromUiPercent(
										parseInt(slider.value, 10),
									);
								this.tempSettings.wysiwyg
									.sotTypewriterBlockHighlightOpacity = value;
								valueSpan.textContent =
									formatSoTTypewriterHighlightOpacityForUi(
										value,
									);
								this.applySettings({ debounce: true });
							});

							slider.addEventListener("change", () => {
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);

					this.createColorSettingItem(
						content,
						t("settings.sotTypewriterCurrentLineHighlightColor.name"),
						this.tempSettings.wysiwyg
							.sotTypewriterCurrentLineHighlightColor ??
							DEFAULT_V2_SETTINGS.wysiwyg
								.sotTypewriterCurrentLineHighlightColor ??
							"#1e90ff",
						DEFAULT_V2_SETTINGS.wysiwyg
							.sotTypewriterCurrentLineHighlightColor ??
							"#1e90ff",
						(color) => {
							this.tempSettings.wysiwyg
								.sotTypewriterCurrentLineHighlightColor = color;
							this.applySettings();
						},
						typewriterItemOptions,
					);

					this.createSettingItem(
						content,
						t("settings.sotTypewriterCurrentLineHighlightOpacity.name"),
						t("settings.sotTypewriterCurrentLineHighlightOpacity.desc"),
						(itemEl) => {
							const wrapper = itemEl.createDiv(
								"tategaki-slider-control",
							);

							const slider = wrapper.createEl("input");
							slider.type = "range";
							slider.min = "0";
							slider.max = "100";
							slider.step = "1";
							const initialValue =
								this.tempSettings.wysiwyg
									.sotTypewriterCurrentLineHighlightOpacity ??
								DEFAULT_V2_SETTINGS.wysiwyg
									.sotTypewriterCurrentLineHighlightOpacity ??
								0.28;
							slider.value = Math.round(
								initialValue * 100,
							).toString();
							slider.className =
								"tategaki-slider-input is-medium";

							const valueSpan = wrapper.createSpan();
							valueSpan.textContent =
								formatSoTTypewriterHighlightOpacityForUi(
									initialValue,
								);
							valueSpan.className =
								"tategaki-slider-value is-wide";

							slider.addEventListener("input", () => {
								const value =
									resolveSoTTypewriterHighlightOpacityFromUiPercent(
										parseInt(slider.value, 10),
									);
								this.tempSettings.wysiwyg
									.sotTypewriterCurrentLineHighlightOpacity =
									value;
								valueSpan.textContent =
									formatSoTTypewriterHighlightOpacityForUi(
										value,
									);
								this.applySettings({ debounce: true });
							});

							slider.addEventListener("change", () => {
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);

					this.createSettingItem(
						content,
						t("settings.sotTypewriterNonFocusOpacity.name"),
						t("settings.sotTypewriterNonFocusOpacity.desc"),
						(itemEl) => {
							const wrapper = itemEl.createDiv(
								"tategaki-slider-control",
							);

							const slider = wrapper.createEl("input");
							slider.type = "range";
							slider.min = "10";
							slider.max = "100";
							slider.step = "1";
							const initialValue =
								this.tempSettings.wysiwyg
									.sotTypewriterNonFocusOpacity ??
								DEFAULT_V2_SETTINGS.wysiwyg
									.sotTypewriterNonFocusOpacity ??
								0.42;
							slider.value = Math.round(
								initialValue * 100,
							).toString();
							slider.className =
								"tategaki-slider-input is-medium";

							const valueSpan = wrapper.createSpan();
							valueSpan.textContent =
								formatSoTTypewriterNonFocusOpacityForUi(
									initialValue,
								);
							valueSpan.className =
								"tategaki-slider-value is-wide";

							slider.addEventListener("input", () => {
								const value =
									resolveSoTTypewriterNonFocusOpacityFromUiPercent(
										parseInt(slider.value, 10),
									);
								this.tempSettings.wysiwyg
									.sotTypewriterNonFocusOpacity = value;
								valueSpan.textContent =
									formatSoTTypewriterNonFocusOpacityForUi(
										value,
									);
								this.applySettings({ debounce: true });
							});

							slider.addEventListener("change", () => {
								this.applySettings();
							});
						},
						typewriterItemOptions,
					);
				},
			);
		}

		// ─── キャレット設定 ───
		this.createCollapsibleSection(
			container,
			"text-cursor",
			"キャレット設定",
			false,
			(content) => {
				// キャレット色
				this.createSettingItem(
					content,
					"キャレットの色",
					"本文色 / ハイライト色 / カスタム色 から選択できます",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-medium";

						select.createEl("option", {
							text: "本文色",
							value: "text",
						});
						select.createEl("option", {
							text: "ハイライト色",
							value: "accent",
						});
						select.createEl("option", {
							text: "カスタム色",
							value: "custom",
						});

						select.value =
							this.tempSettings.wysiwyg.caretColorMode ??
							DEFAULT_V2_SETTINGS.wysiwyg.caretColorMode ??
							"accent";

						select.addEventListener("change", () => {
							this.tempSettings.wysiwyg.caretColorMode =
								getTypedSelectValue<CaretColorMode>(select);
							this.applySettings();
						});
					},
				);

				// キャレットのカスタム色
				this.createColorSettingItem(
					content,
					"キャレットのカスタム色",
					this.tempSettings.wysiwyg.caretCustomColor ||
						DEFAULT_V2_SETTINGS.wysiwyg.caretCustomColor ||
						"#1e90ff",
					DEFAULT_V2_SETTINGS.wysiwyg.caretCustomColor || "#1e90ff",
					(color) => {
						this.tempSettings.wysiwyg.caretCustomColor = color;
						this.applySettings();
					},
				);

				// キャレット幅
				this.createSettingItem(
					content,
					"キャレットの幅",
					"キャレットの太さを調整します（px）",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "1";
						slider.max = "8";
						slider.step = "0.5";
						const initialValue =
							this.tempSettings.wysiwyg.caretWidthPx ??
							DEFAULT_V2_SETTINGS.wysiwyg.caretWidthPx ??
							3;
						slider.value = initialValue.toString();
						slider.className = "tategaki-slider-input is-medium";

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent = `${initialValue}px`;
						valueSpan.className = "tategaki-slider-value is-wide";

						slider.addEventListener("input", () => {
							const value = parseFloat(slider.value);
							this.tempSettings.wysiwyg.caretWidthPx = value;
							valueSpan.textContent = `${value}px`;
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
					{
						disabled: caretWidthDisabled,
						disabledReason: caretWidthDisabled
							? caretWidthReason
							: undefined,
					},
				);

				},
		);

			// ─── IME表示の補正 ───（旧執筆モードから開いたときだけ、A3d R1）
			if (this.panelContext.mode === "sot") this.createCollapsibleSection(
				container,
				"keyboard",
				"IME表示の補正",
				false,
				(content) => {
					// 横書きIME: 上方向補正
					this.createSettingItem(
						content,
						"横書き: 上方向補正",
						"横書きIMEの表示位置を、既定値から上方向(+) / 下方向(-)に調整します（相対値・em単位、0=既定）",
						(itemEl) => {
							const wrapper = itemEl.createDiv(
								"tategaki-slider-control",
							);

							const slider = wrapper.createEl("input");
							slider.type = "range";
							slider.min = String(IME_OFFSET_RELATIVE_MIN);
							slider.max = String(IME_OFFSET_RELATIVE_MAX);
							slider.step = "0.01";
							const defaultValue =
								DEFAULT_V2_SETTINGS.wysiwyg.imeOffsetHorizontalEm ??
								0;
							const initialValue = toRelativeImeOffset(
								this.tempSettings.wysiwyg.imeOffsetHorizontalEm,
								defaultValue,
							);
							slider.value = initialValue.toFixed(2);
							slider.className = "tategaki-slider-input is-medium";

							const valueSpan = wrapper.createSpan();
							valueSpan.textContent = initialValue.toFixed(2);
							valueSpan.className = "tategaki-slider-value is-wide";

							slider.addEventListener("input", () => {
								const value = parseFloat(slider.value);
								this.tempSettings.wysiwyg.imeOffsetHorizontalEm =
									fromRelativeImeOffset(value, defaultValue);
								valueSpan.textContent = value.toFixed(2);
								this.applySettings({ debounce: true });
							});

							slider.addEventListener("change", () => {
								this.applySettings();
							});
						},
						{
							disabled: imeDisabled,
							disabledReason: imeDisabled
								? imeDisabledReason
								: undefined,
						},
					);

					// 縦書きIME: 右方向補正
					this.createSettingItem(
						content,
						"縦書き: 右方向補正",
						"縦書きIMEの表示位置を、既定値から右方向(+) / 左方向(-)に調整します（相対値・em単位、0=既定）",
						(itemEl) => {
							const wrapper = itemEl.createDiv(
								"tategaki-slider-control",
							);

							const slider = wrapper.createEl("input");
							slider.type = "range";
							slider.min = String(IME_OFFSET_RELATIVE_MIN);
							slider.max = String(IME_OFFSET_RELATIVE_MAX);
							slider.step = "0.01";
							const defaultValue =
								DEFAULT_V2_SETTINGS.wysiwyg.imeOffsetVerticalEm ??
								0;
							const initialValue = toRelativeImeOffset(
								this.tempSettings.wysiwyg.imeOffsetVerticalEm,
								defaultValue,
							);
							slider.value = initialValue.toFixed(2);
							slider.className = "tategaki-slider-input is-medium";

							const valueSpan = wrapper.createSpan();
							valueSpan.textContent = initialValue.toFixed(2);
							valueSpan.className = "tategaki-slider-value is-wide";

							slider.addEventListener("input", () => {
								const value = parseFloat(slider.value);
								this.tempSettings.wysiwyg.imeOffsetVerticalEm =
									fromRelativeImeOffset(value, defaultValue);
								valueSpan.textContent = value.toFixed(2);
								this.applySettings({ debounce: true });
							});

							slider.addEventListener("change", () => {
								this.applySettings();
							});
						},
						{
							disabled: imeDisabled,
							disabledReason: imeDisabled
								? imeDisabledReason
								: undefined,
						},
					);
				},
			);

		// ─── フロントマター設定 ───
		this.createCollapsibleSection(
			container,
			"file-text",
			"タイトル・著者表示",
			false,
			(content) => {
				// フロントマター表示設定
				this.createSettingItem(
					content,
					"タイトル・著者を表示",
					"YAML自体ではなく、title/authorなどの内容を本文先頭に表示します",
					(itemEl) => {
						const button = itemEl.createEl("button", {
							cls: "tategaki-toggle-button",
						});

						const setVisibility = (visible: boolean) => {
							const nextHide = !visible;
							this.tempSettings.preview.hideFrontmatter =
								nextHide;
							this.tempSettings.preview.showFrontmatterTitle =
								visible;
							this.tempSettings.preview.showFrontmatterSubtitle =
								visible;
							this.tempSettings.preview.showFrontmatterOriginalTitle =
								visible;
							this.tempSettings.preview.showFrontmatterAuthor =
								visible;
							this.tempSettings.preview.showFrontmatterCoAuthors =
								visible;
							this.tempSettings.preview.showFrontmatterTranslator =
								visible;
							this.tempSettings.preview.showFrontmatterCoTranslators =
								visible;
							this.applySettings();
						};

						const refreshButton = () => {
							const visible = !(
								this.tempSettings.preview.hideFrontmatter ??
								true
							);
							this.updateToggleButton(
								button,
								visible,
								"表示中",
								"非表示",
							);
						};

						setVisibility(
							!(
								this.tempSettings.preview.hideFrontmatter ??
								true
							),
						);
						refreshButton();

						button.addEventListener("click", () => {
							const visible = !(
								this.tempSettings.preview.hideFrontmatter ??
								true
							);
							setVisibility(!visible);
							refreshButton();
							refreshFrontmatterDisplayModeNotice?.();
						});
					},
				);

				// フロントマター表示方式（1.5.0 A5 D-A5-14: 簡易表紙の行を含め、ページビューアから開いたときだけ）
				if (this.panelContext.mode === "reading") this.createSettingItem(
					content,
					"ページビューア表示方式",
					"フロントマターを本文先頭に流すか、簡易表紙にするかを選びます",
					(itemEl, context) => {
						const isFrontmatterVisible = () =>
							!(this.tempSettings.preview.hideFrontmatter ?? true);

						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-medium";
						select.createEl("option", { text: sp("本文先頭"), value: "inline" });
						select.createEl("option", { text: sp("簡易表紙"), value: "separate-page" });

						select.value = this.tempSettings.preview.bookFrontmatterDisplayMode ?? "inline";
						select.disabled = !isFrontmatterVisible();

						select.addEventListener("change", () => {
							const mode =
								getTypedSelectValue<BookFrontmatterDisplayMode>(
									select,
								);
							this.tempSettings.preview.bookFrontmatterDisplayMode = mode;
							// 旧設定も同期
							this.tempSettings.preview.bookFrontmatterAsCoverPage = mode === "separate-page";
							this.applySettings();
							refreshSubSettings();
							refreshFrontmatterDisplayModeNotice?.();
						});

						const modeNoticeEl = context?.infoContainer.createDiv({
							cls: "tategaki-settings-item-disabled-reason",
						});

						const refreshModeNotice = () => {
							const frontmatterVisible = !(
								this.tempSettings.preview.hideFrontmatter ?? true
							);
								const forceSeparate =
									frontmatterVisible &&
									isBookHeadingTitlePageEnabled(
										this.tempSettings.preview,
									);
								if (!modeNoticeEl) {
									return;
								}
								modeNoticeEl.style.display = forceSeparate
									? ""
									: "none";
								modeNoticeEl.textContent = forceSeparate
									? sp(
											"見出しを章扉に設定すると、フロントマターは簡易表紙として扱われます",
										)
									: "";
						};
						refreshFrontmatterDisplayModeNotice = refreshModeNotice;
						refreshModeNotice();

						// 独立ページ時のサブ設定コンテナ
						const subContainer = content.createDiv("tategaki-sub-settings");
						const wmContainer = subContainer.createDiv(
							"tategaki-sub-settings",
						);

						const refreshSubSettings = () => {
							const isSeparate =
								(
									this.tempSettings.preview
										.bookFrontmatterDisplayMode ?? "inline"
								) === "separate-page";
							const visible = isFrontmatterVisible();
							subContainer.style.display =
								isSeparate && visible ? "" : "none";
							select.disabled = !visible;
							refreshWmVisibility();
						};

						const refreshWmVisibility = () => {
							const isCenter =
								(
									this.tempSettings.preview
										.bookFrontmatterSeparatePageLayout ??
									"normal"
								) === "center";
							wmContainer.style.display = isCenter ? "" : "none";
							// 通常レイアウト時は文字方向を「本文に合わせる」にリセット
							if (
								!isCenter &&
								this.tempSettings.preview
									.bookFrontmatterSeparatePageWritingMode !==
									"inherit"
							) {
								this.tempSettings.preview.bookFrontmatterSeparatePageWritingMode = "inherit";
								this.applySettings();
							}
						};

						this.createSettingItem(
							subContainer,
							"簡易表紙のレイアウト",
							"簡易表紙の配置方式を選びます",
							(sub) => {
								const layoutSelect = sub.createEl("select");
								layoutSelect.className = "tategaki-settings-select is-medium";
								layoutSelect.createEl("option", { text: sp("通常"), value: "normal" });
								layoutSelect.createEl("option", { text: sp("中央配置"), value: "center" });
								layoutSelect.value = this.tempSettings.preview.bookFrontmatterSeparatePageLayout ?? "normal";
								layoutSelect.addEventListener("change", () => {
									this.tempSettings.preview.bookFrontmatterSeparatePageLayout =
										getTypedSelectValue<BookFrontmatterPageLayout>(
											layoutSelect,
										);
									this.applySettings();
									refreshWmVisibility();
								});
							},
						);

						// 文字方向設定（中央配置時のみ表示）
						wmContainer.remove();
						subContainer.appendChild(wmContainer);
						this.createSettingItem(
							wmContainer,
							"簡易表紙の文字方向",
							"中央配置の書字方向を指定します",
							(sub) => {
								const wmSelect = sub.createEl("select");
								wmSelect.className = "tategaki-settings-select is-medium";
								wmSelect.createEl("option", { text: sp("本文に合わせる"), value: "inherit" });
								wmSelect.createEl("option", { text: sp("横書き"), value: "horizontal-tb" });
								wmSelect.createEl("option", { text: sp("縦書き"), value: "vertical-rl" });
								wmSelect.value = this.tempSettings.preview.bookFrontmatterSeparatePageWritingMode ?? "inherit";
								wmSelect.addEventListener("change", () => {
									this.tempSettings.preview.bookFrontmatterSeparatePageWritingMode =
										getTypedSelectValue<BookFrontmatterPageWritingMode>(
											wmSelect,
										);
									this.applySettings();
								});
							},
						);

						refreshWmVisibility();
						refreshSubSettings();
					},
				);
			},
		);

		// ─── ページビューア ───（1.5.0 A5 D-A5-14: ページビューアから開いたときだけ。執筆モード・旧執筆モードは読まない）
		if (this.panelContext.mode === "reading") this.createCollapsibleSection(
			container,
			"book-open",
			"ページビューア",
			false,
			(content) => {
				// ヘッダーの内容
				this.createSettingItem(
					content,
					"ヘッダーの内容",
					"ページビューアのヘッダーに表示する内容を選びます",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-medium";

						select.createEl("option", {
							text: "表示しない",
							value: "none",
						});
						select.createEl("option", {
							text: "タイトル",
							value: "title",
						});
						select.createEl("option", {
							text: "ページ番号",
							value: "pageNumber",
						});

						select.value =
							this.tempSettings.preview.headerContent ?? "none";

						select.addEventListener("change", () => {
							this.tempSettings.preview.headerContent =
								getTypedSelectValue<HeaderFooterContent>(select);
							this.applySettings();
						});
					},
				);

				// ヘッダーの配置
				this.createSettingItem(
					content,
					"ヘッダーの位置",
					"ヘッダーの表示位置（左/中央/右）を選びます",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-medium";

						select.createEl("option", {
							text: "左",
							value: "left",
						});
						select.createEl("option", {
							text: "中央",
							value: "center",
						});
						select.createEl("option", {
							text: "右",
							value: "right",
						});

						select.value =
							this.tempSettings.preview.headerAlign ?? "center";

						select.addEventListener("change", () => {
							this.tempSettings.preview.headerAlign =
								getTypedSelectValue<HeaderFooterAlign>(select);
							this.applySettings();
						});
					},
				);

				// フッターの内容
				this.createSettingItem(
					content,
					"フッターの内容",
					"ページビューアのフッターに表示する内容を選びます",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-medium";

						select.createEl("option", {
							text: "表示しない",
							value: "none",
						});
						select.createEl("option", {
							text: "タイトル",
							value: "title",
						});
						select.createEl("option", {
							text: "ページ番号",
							value: "pageNumber",
						});

						select.value =
							this.tempSettings.preview.footerContent ??
							"pageNumber";

						select.addEventListener("change", () => {
							this.tempSettings.preview.footerContent =
								getTypedSelectValue<HeaderFooterContent>(select);
							this.applySettings();
						});
					},
				);

				// フッターの配置
				this.createSettingItem(
					content,
					"フッターの位置",
					"フッターの表示位置（左/中央/右）を選びます",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-medium";

						select.createEl("option", {
							text: "左",
							value: "left",
						});
						select.createEl("option", {
							text: "中央",
							value: "center",
						});
						select.createEl("option", {
							text: "右",
							value: "right",
						});

						select.value =
							this.tempSettings.preview.footerAlign ?? "center";

						select.addEventListener("change", () => {
							this.tempSettings.preview.footerAlign =
								getTypedSelectValue<HeaderFooterAlign>(select);
							this.applySettings();
						});
					},
				);

				// ページ番号の形式
				this.createSettingItem(
					content,
					"ページ番号の形式",
					"現在ページのみ / 現在ページと総ページ数 を選べます",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-wide";

						select.createEl("option", {
							text: "現在ページ",
							value: "current",
						});
						select.createEl("option", {
							text: "現在ページ/総ページ数",
							value: "currentTotal",
						});

						select.value =
							this.tempSettings.preview.pageNumberFormat ??
							"currentTotal";

						select.addEventListener("change", () => {
							this.tempSettings.preview.pageNumberFormat =
								getTypedSelectValue<PageNumberFormat>(select);
							this.applySettings();
						});
					},
				);

				// ページ遷移効果
				this.createSettingItem(
					content,
					"ページ遷移アニメーション",
					"ページ移動時の視覚効果を選びます",
					(itemEl) => {
						const select = itemEl.createEl("select");
						select.className = "tategaki-settings-select is-medium";

						select.createEl("option", {
							text: "なし",
							value: "none",
						});
						select.createEl("option", {
							text: "フェード",
							value: "fade",
						});
						select.createEl("option", {
							text: "スライド",
							value: "slide",
						});
						select.createEl("option", {
							text: "ぼかし",
							value: "blur",
						});

						select.value =
							this.tempSettings.preview.pageTransitionEffect ??
							"fade";

						select.addEventListener("change", () => {
							this.tempSettings.preview.pageTransitionEffect =
								getTypedSelectValue<PageTransitionEffect>(select);
							this.applySettings();
						});
					},
				);

				// 上余白
				this.createSettingItem(
					content,
					"上余白",
					"ページビューア本文エリアの上余白を調整（0〜200px）",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "0";
						slider.max = "200";
						slider.step = "2";
						slider.value = (
							this.tempSettings.preview.bookPaddingTop ??
							DEFAULT_V2_SETTINGS.preview.bookPaddingTop ??
							44
						).toString();
						slider.className = "tategaki-slider-input";

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent = `${this.tempSettings.preview.bookPaddingTop ?? DEFAULT_V2_SETTINGS.preview.bookPaddingTop ?? 44}px`;
						valueSpan.className = "tategaki-slider-value is-wide";

						slider.addEventListener("input", () => {
							const value = parseInt(slider.value, 10);
							this.tempSettings.preview.bookPaddingTop = value;
							valueSpan.textContent = `${value}px`;
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);

				// 下余白
				this.createSettingItem(
					content,
					"下余白",
					"ページビューア本文エリアの下余白を調整（0〜200px）",
					(itemEl) => {
						const wrapper = itemEl.createDiv(
							"tategaki-slider-control",
						);

						const slider = wrapper.createEl("input");
						slider.type = "range";
						slider.min = "0";
						slider.max = "200";
						slider.step = "2";
						slider.value = (
							this.tempSettings.preview.bookPaddingBottom ??
							DEFAULT_V2_SETTINGS.preview.bookPaddingBottom ??
							32
						).toString();
						slider.className = "tategaki-slider-input";

						const valueSpan = wrapper.createSpan();
						valueSpan.textContent = `${this.tempSettings.preview.bookPaddingBottom ?? DEFAULT_V2_SETTINGS.preview.bookPaddingBottom ?? 32}px`;
						valueSpan.className = "tategaki-slider-value is-wide";

						slider.addEventListener("input", () => {
							const value = parseInt(slider.value, 10);
							this.tempSettings.preview.bookPaddingBottom = value;
							valueSpan.textContent = `${value}px`;
							this.applySettings({ debounce: true });
						});

						slider.addEventListener("change", () => {
							this.applySettings();
						});
					},
				);

				// 見出しのページ扱い
				this.createSettingItem(
					content,
					"見出しのページ扱い",
					"見出し前での改ページまたは章扉ページの挿入方式を選びます",
					(itemEl) => {
						const modeSelect = itemEl.createEl("select");
						modeSelect.className = "tategaki-settings-select is-medium";
						modeSelect.createEl("option", { text: sp("なし"), value: "none" });
						modeSelect.createEl("option", { text: sp("改ページ"), value: "page-break" });
						modeSelect.createEl("option", { text: sp("章扉"), value: "title-page" });

						modeSelect.value = this.tempSettings.preview.bookHeadingPaginationMode ?? "none";

						// 対象レベルのサブ設定コンテナ
						const subContainer = content.createDiv("tategaki-sub-settings");

						this.createSettingItem(
							subContainer,
							"対象見出しレベル",
							"改ページまたは章扉の対象となる見出しレベルを指定します",
							(sub) => {
								const levelSelect = sub.createEl("select");
								levelSelect.className = "tategaki-settings-select is-medium";
								const levelOptions: Array<{ text: string; value: string }> = [
									{ text: "H1以上", value: "1" },
									{ text: "H2以上", value: "2" },
									{ text: "H3以上", value: "3" },
									{ text: "H4以上", value: "4" },
									{ text: "H5以上", value: "5" },
									{ text: "H6以上", value: "6" },
								];
								for (const opt of levelOptions) {
									levelSelect.createEl("option", {
										text: sp(opt.text),
										value: opt.value,
									});
								}

								const currentLevel = this.tempSettings.preview.bookHeadingPaginationLevel ?? 0;
								levelSelect.value = (currentLevel > 0 ? currentLevel : 1).toString();

									levelSelect.addEventListener("change", () => {
										const val = parseInt(levelSelect.value, 10) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
										this.tempSettings.preview.bookHeadingPaginationLevel = val;
										// 旧設定も同期
										this.tempSettings.preview.bookPageBreakBeforeHeadingLevel =
											this.tempSettings.preview.bookHeadingPaginationMode !== "none" ? val : 0;
										this.applySettings();
										refreshFrontmatterDisplayModeNotice?.();
									});
								},
							);

						const refreshSubSettings = () => {
							const mode = this.tempSettings.preview.bookHeadingPaginationMode ?? "none";
							subContainer.style.display = mode !== "none" ? "" : "none";
						};

							modeSelect.addEventListener("change", () => {
								const mode = modeSelect.value as "none" | "page-break" | "title-page";
								this.tempSettings.preview.bookHeadingPaginationMode = mode;
							// レベルが未設定の場合はデフォルトを設定
							if (mode !== "none" && (this.tempSettings.preview.bookHeadingPaginationLevel ?? 0) === 0) {
								this.tempSettings.preview.bookHeadingPaginationLevel = 1;
							}
							// 旧設定も同期
							this.tempSettings.preview.bookPageBreakBeforeHeadingLevel =
								mode !== "none"
									? (this.tempSettings.preview.bookHeadingPaginationLevel ?? 1)
									: 0;
								this.applySettings();
								refreshSubSettings();
								refreshFrontmatterDisplayModeNotice?.();
							});

						refreshSubSettings();
					},
				);
			},
		);

		// ─── テーマ ───
		this.createCollapsibleSection(
			container,
			"paintbrush",
			"テーマ",
			false,
			(content) => {
				this.createThemeSelector(content);
				// 1.5.0 A5 (D-A5-14): 設定画面のテーマの節にあった使い方の説明は、ここへ移した
				this.createSettingItem(
					content,
					t("settings.theme.usage.name"),
					t("settings.theme.usage.desc"),
					() => {},
				);
			},
		);
	}

	private updateToggleButton(
		button: HTMLButtonElement,
		enabled: boolean,
		onText: string,
		offText: string,
	): void {
		button.textContent = enabled ? sp(onText) : sp(offText);
		button.setAttr("aria-pressed", enabled ? "true" : "false");
		button.toggleClass("is-active", enabled);
	}

	private createSettingItem(
		container: HTMLElement,
		name: string,
		desc: string,
		controlBuilder: (
			itemEl: HTMLElement,
			context?: {
				infoContainer: HTMLElement;
				settingItem: HTMLElement;
			},
		) => void | Promise<void>,
		options?: { disabled?: boolean; disabledReason?: string; stacked?: boolean },
	): void {
		const settingItem = container.createDiv(
			"setting-item tategaki-settings-item",
		);
		// A0b round 2: a row with a wide control (the font selects) has the description above and the control below, in the full width (the description is not squeezed to a character or two)
		if (options?.stacked === true) {
			settingItem.addClass("is-stacked");
		}

		const disabled = options?.disabled === true;
		if (disabled) {
			settingItem.addClass("is-disabled");
		}

		const infoContainer = settingItem.createDiv(
			"setting-item-info tategaki-settings-item-info",
		);

		infoContainer.createDiv({
			text: sp(name),
			cls: "tategaki-settings-item-name",
		});

		infoContainer.createDiv({
			text: sp(desc),
			cls: "tategaki-settings-item-desc",
		});
		if (options?.disabledReason) {
			infoContainer.createDiv({
				text: sp(options.disabledReason),
				cls: "tategaki-settings-item-disabled-reason",
			});
		}

		const controlContainer = settingItem.createDiv(
			"setting-item-control tategaki-settings-item-control",
		);
		const result = controlBuilder(controlContainer, {
			infoContainer,
			settingItem,
		});

		if (result instanceof Promise) {
			result
				.then(() => {
					if (disabled) {
						this.disableControls(controlContainer);
					}
				})
				.catch((err) => debugError("Error building control:", err));
		} else if (disabled) {
			this.disableControls(controlContainer);
		}
	}

	private disableControls(container: HTMLElement): void {
		container.addClass("tategaki-settings-control-disabled");
		const controls = container.querySelectorAll<
			| HTMLInputElement
			| HTMLSelectElement
			| HTMLTextAreaElement
			| HTMLButtonElement
		>("input, select, textarea, button");
		controls.forEach((el) => {
			el.disabled = true;
		});
	}

	private createColorSettingItem(
		container: HTMLElement,
		name: string,
		initialColor: string,
		fallbackColor: string,
		onChange: (color: string) => void,
		options?: { disabled?: boolean; disabledReason?: string },
	): void {
		this.createSettingItem(
			container,
			name,
			sp("クリックして色を変更"),
			(itemEl) => {
				let currentColor = resolveColorForSwatch(
					initialColor,
					fallbackColor,
				);
				const colorButton = itemEl.createEl("button");
				colorButton.className = "tategaki-settings-color-button";
				const swatch = colorButton.createSpan({
					cls: "tategaki-settings-color-swatch",
				});
				swatch.style.setProperty(
					"--tategaki-color-swatch",
					currentColor,
				);

				colorButton.addEventListener("click", () => {
					const displayName = sp(name);
					openColorPicker(
						isEnglishUi()
							? `Choose ${displayName}`
							: `${displayName}を選択`,
						currentColor,
						(newColor) => {
							currentColor = resolveColorForSwatch(
								newColor,
								fallbackColor,
							);
							swatch.style.setProperty(
								"--tategaki-color-swatch",
								currentColor,
							);
							onChange(newColor);
						},
					);
				});
			},
			options,
		);
	}

	private createThemeSelector(container: HTMLElement): void {
		const themeContainer = container.createDiv("tategaki-theme-selector");

		// テーマ選択とボタンを横並びにするコンテナ
		const selectContainer = themeContainer.createDiv(
			"tategaki-theme-selector-row",
		);

		const select = selectContainer.createEl("select");
		select.className = "tategaki-theme-selector-select";

		// アプリテーマオプションを追加
		select.createEl("option", {
			text: sp("アプリテーマ"),
			value: "obsidian-base",
		});

		// ユーザー作成テーマを追加
		const themes = this.tempSettings.themes || [];
		themes.forEach((theme) => {
			select.createEl("option", {
				text: localizePresetThemeName(theme.id, theme.name),
				value: theme.id,
			});
		});

		select.value = this.tempSettings.activeTheme || "obsidian-base";

		// テーマ適用ボタン（同じテーマでも再適用可能）
		const applyButton = selectContainer.createEl("button");
		applyButton.textContent = sp("再適用");
		applyButton.className = "tategaki-theme-selector-button";

		// A0b: 「書体を適用」。スイッチが OFF のままでも、今選んでいるテーマの書体だけを 1 回適用する（アプリテーマには保存された書体がない）
		const typographyButton = selectContainer.createEl("button");
		typographyButton.textContent = t("settings.theme.applyTypography");
		typographyButton.className = "tategaki-theme-selector-button";
		const refreshTypographyButton = () => {
			const isObsidianBase = select.value === "obsidian-base";
			const colorsOnly = themes.find(theme => theme.id === select.value)?.colorsOnly === true;
			typographyButton.disabled = isObsidianBase || colorsOnly;
			const label = t(isObsidianBase
				? "settings.theme.applyTypography.obsidianBase"
				: colorsOnly ? "settings.theme.applyTypography.colorsOnly" : "settings.theme.applyTypography.desc");
			typographyButton.setAttr("aria-label", label);
			typographyButton.setAttr("title", label);
		};
		refreshTypographyButton();

		// テーマ削除ボタン
		const deleteButton = selectContainer.createEl("button");
		deleteButton.textContent = t("common.delete");
		deleteButton.className =
			"tategaki-theme-selector-button tategaki-theme-selector-button-warning mod-warning";
		// Obsidianベースとプリセットテーマは削除不可
		const isPresetTheme = (themeId: string) =>
			themeId === "obsidian-base" ||
			(PRESET_THEME_IDS as readonly string[]).includes(themeId);
		deleteButton.disabled = isPresetTheme(select.value);

		// テーマ適用処理（共通関数）
		const applyTheme = async (themeId: string) => {
			await this.plugin.loadTheme(themeId);
			// tempSettingsを更新
			this.tempSettings = JSON.parse(
				JSON.stringify(this.plugin.settings),
			) as TategakiV2Settings;
			this.onOpen();
		};

		// 適用ボタンクリック時
		applyButton.addEventListener("click", () => {
			void applyTheme(select.value);
		});

		typographyButton.addEventListener("click", () => {
			void (async () => {
				// 設定パネルの変更（色など）を先に反映してから、書体だけを適用する
				await this.plugin.updateSettings(this.tempSettings);
				await this.plugin.applyThemeTypography();
				this.tempSettings = JSON.parse(
					JSON.stringify(this.plugin.settings),
				) as TategakiV2Settings;
				this.onOpen();
			})();
		});

		select.addEventListener("change", () => {
			const selectedThemeId = select.value;

			// 削除ボタンの有効/無効を切り替え
			deleteButton.disabled = isPresetTheme(selectedThemeId);
			refreshTypographyButton();

			// テーマを適用
			void applyTheme(selectedThemeId);
		});

		// テーマ削除処理
		deleteButton.addEventListener("click", () => {
			void (async () => {
				const selectedThemeId = select.value;
				if (isPresetTheme(selectedThemeId)) {
					return;
				}

				const theme = themes.find((t) => t.id === selectedThemeId);
				if (!theme) return;

				const confirmDelete = await showConfirmModal(this.app, {
					title: t("settings.theme.deleteTitle"),
					message: t("settings.theme.deleteMessage", {
						themeName: theme.name,
					}),
					confirmText: t("common.delete"),
					cancelText: t("common.cancel"),
					confirmIsWarning: true,
				});
				if (confirmDelete) {
					await this.plugin.deleteTheme(selectedThemeId);
					// tempSettingsを更新
					this.tempSettings = JSON.parse(
						JSON.stringify(this.plugin.settings),
					) as TategakiV2Settings;
					this.onOpen();
				}
			})();
		});

		// A0b: テーマを切り替えたときに書体も切り替えるか（OFF: 色だけ。保存されるテーマは今までどおり色と書体の両方）
		this.createSettingItem(
			themeContainer,
			t("settings.theme.typography.name"),
			t("settings.theme.typography.desc"),
			(itemEl) => {
				const button = itemEl.createEl("button", {
					cls: "tategaki-toggle-button",
				});
				const refresh = (enabled: boolean) => {
					this.updateToggleButton(button, enabled, "ON", "OFF");
				};
				refresh(this.tempSettings.themeAppliesTypography === true);
				button.addEventListener("click", () => {
					const next = this.tempSettings.themeAppliesTypography !== true;
					this.tempSettings.themeAppliesTypography = next;
					refresh(next);
					// すぐ反映する（この後のテーマの切り替えが、新しい値を読むように）
					this.applySettings();
				});
			},
		);

		// テーマ保存ボタン
		const saveButton = themeContainer.createEl("button");
		saveButton.textContent = sp("現在の設定をテーマとして保存");
		saveButton.className = "mod-cta tategaki-theme-selector-save-button";

		saveButton.addEventListener("click", () => {
			try {
				// Obsidianの組み込みモーダルを使用
				const modal = new ThemeNameInputModal(this.app, (themeName) => {
					void (async () => {
						try {
							// 現在の一時設定をプラグインに反映
							await this.plugin.updateSettings(this.tempSettings);

							// テーマとして保存
							await this.plugin.createThemeFromCurrentSettings(
								themeName,
							);

							// tempSettingsを更新
							this.tempSettings = JSON.parse(
								JSON.stringify(this.plugin.settings),
							) as TategakiV2Settings;
							this.onOpen();
						} catch (error) {
							debugError(
								"Tategaki: Failed to save theme:",
								error,
							);
						}
					})();
				});
				modal.open();
			} catch (error) {
				debugError(
					"Tategaki: Failed to open theme name modal:",
					error,
				);
			}
		});
	}

	private applySettings(options?: { debounce?: boolean }): void {
		if (options?.debounce) {
			if (this.applySettingsTimer !== null) {
				window.clearTimeout(this.applySettingsTimer);
			}
			this.applySettingsTimer = window.setTimeout(() => {
				this.applySettingsTimer = null;
				this.applySettings();
			}, SettingsPanelModal.APPLY_DEBOUNCE_MS);
			return;
		}

		if (this.applySettingsTimer !== null) {
			window.clearTimeout(this.applySettingsTimer);
			this.applySettingsTimer = null;
		}

		const snapshot = JSON.stringify(this.tempSettings);
		if (snapshot === this.lastAppliedSettingsSnapshot) {
			return;
		}

		const previousSnapshot = this.lastAppliedSettingsSnapshot;
		this.lastAppliedSettingsSnapshot = snapshot;

		const nextSettings = JSON.parse(snapshot) as TategakiV2Settings;
		try {
			const result = this.onSettingsChange(nextSettings);
			if (result instanceof Promise) {
				result.catch((error) => {
					this.lastAppliedSettingsSnapshot = previousSnapshot;
					debugError(
						"Tategaki SettingsPanel: failed to apply settings",
						error,
					);
				});
			}
		} catch (error) {
			this.lastAppliedSettingsSnapshot = previousSnapshot;
			debugError(
				"Tategaki SettingsPanel: failed to apply settings",
				error,
			);
		}
	}

	private async saveAsTheme(themeName: string): Promise<void> {
		// 現在の設定をプラグインに同期
		await this.plugin.updateSettings(this.tempSettings);

		// プラグインのメソッドを使用してテーマを作成
		await this.plugin.createThemeFromCurrentSettings(
			themeName,
			t("theme.userCreatedDescription"),
		);

		// tempSettingsを更新
		this.tempSettings = JSON.parse(JSON.stringify(this.plugin.settings)) as TategakiV2Settings;
		this.onOpen(); // UIを再構築
	}

	onClose(): void {
		if (this.applySettingsTimer !== null) {
			window.clearTimeout(this.applySettingsTimer);
			this.applySettingsTimer = null;
		}
		// (a panel that is opened anew starts as it always did)
		this.sectionOpen.clear();
		const { contentEl } = this;
		contentEl.empty();
		this.panelContext.onClose?.();
	}
}
