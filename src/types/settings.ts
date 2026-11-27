/**
 * Tategaki Plugin v2.0 設定型定義
 */

import { DEFAULT_HEADING_FONT_SCALE, normalizeHeadingFontScale } from "../core/heading-font-scale";
import {
	DEFAULT_AUTO_TCY_MAX_DIGITS,
	DEFAULT_AUTO_TCY_MIN_DIGITS,
	resolveAutoTcyDigitRange,
} from "../shared/aozora-tcy";

export type WritingMode = "vertical-rl" | "horizontal-tb";
export type EditorMode = "tiptap";
export type ThemeMode = "obsidian-base" | "custom";
export type SoTSelectionMode = "fast-click" | "native-drag";
// 1.4.0 で互換モード（"compat"）を廃止した。保存されていた "compat" は読み込みで "edit"（執筆・参照モード）にする。
export type ViewModePreference = "edit" | "preview" | "reading" | "pm";
export type HeaderFooterContent = "none" | "title" | "pageNumber";
export type HeaderFooterAlign = "left" | "center" | "right";
export type PageNumberFormat = "current" | "currentTotal";
export type PageTransitionEffect =
	| "none"
	| "fade"
	| "slide"
	| "blur";

export type HeadingAlign = "start" | "center" | "end";

// 書籍モード：フロントマター表示方式
export type BookFrontmatterDisplayMode = "inline" | "separate-page";
// 書籍モード：独立ページのレイアウト
export type BookFrontmatterPageLayout = "normal" | "center";
// 書籍モード：独立ページの文字方向
export type BookFrontmatterPageWritingMode = "inherit" | "horizontal-tb" | "vertical-rl";
// 書籍モード：見出しのページ扱い
export type BookHeadingPaginationMode = "none" | "page-break" | "title-page";
// 書籍モード：見出しレベル
export type BookHeadingLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface HeadingDividerLevels {
	h1: boolean;
	h2: boolean;
	h3: boolean;
	h4: boolean;
	h5: boolean;
	h6: boolean;
}

/**
 * ビューを開く場所
 */
export type ViewOpenPlacement = "right" | "tab" | "window";

/**
 * Obsidian のステータスバー（main window の右下）が Tategaki のビューに重なるときの扱い
 * - translucent: 重なっている間は半透明にし、スクロールバーの帯の上では素通しにする
 * - hide: Tategaki のビューが active の間は隠す
 * - off: 何もしない（Obsidian のまま）
 */
export type StatusBarOverlapMode = "translucent" | "hide" | "off";

/**
 * 新執筆モードの変換中の表示（M4b、D-M4-8）: 変換中の字の場所を本文の中に取って後ろの本文を押し出す（inline、既定）か、
 * 本文の上に重ねて描く（overlay）。範囲の上の変換は常に重ねる。変換の開始の時点で1回だけ読み、その変換の間は変えない。
 */
export type PmPreeditDisplay = "inline" | "overlay";

export function isStatusBarOverlapMode(
	value: unknown,
): value is StatusBarOverlapMode {
	return value === "translucent" || value === "hide" || value === "off";
}

/**
 * テーマプリセット
 */
export interface ThemePreset {
	id: string;
	name: string;
	description: string;
	mode: ThemeMode; // テーマモード
	colorsOnly?: boolean;
	settings: {
		fontFamily: string;
		fontSize: number;
		lineHeight: number;
		letterSpacing?: number; // 文字間（オプショナル：後方互換性のため）
		rubySize?: number; // ルビサイズ（オプショナル：後方互換性のため）
		headingFontFamily?: string; // 見出しフォント（オプショナル：後方互換性のため）
		headingMarginAfter?: number; // 見出し後マージン（オプショナル：後方互換性のため）
		headingDividerLevels?: HeadingDividerLevels; // 見出し区切り線（オプショナル：後方互換性のため）
		headingAlign?: HeadingAlign; // 見出し位置（オプショナル：後方互換性のため）
		colors: {
			text: string;
			background: string;
			pageBackground: string;
			accent: string;
			headingText?: string; // 見出し文字色（オプショナル：後方互換性のため）
		};
		spacing: {
			paragraphSpacing: number;
			headingSpacing: number;
		};
	};
}

/**
 * 行末処理の種類
 */
export type LineEndProcessing = "none" | "hanging" | "force-end" | "allow-end";
export type CaretColorMode = "text" | "accent" | "custom";

/**
 * 共通スタイル設定
 */
export interface CommonSettings {
	writingMode: WritingMode;
	fontFamily: string;
	fontSize: number;
	lineHeight: number; // 行間
	letterSpacing: number; // 文字間隔（em単位、0 = 通常）
	pageScale: number; // ページ拡大率 (1.0 = 100%)
	textColor: string;
	backgroundColor: string;
	pageBackgroundColor: string; // ページ外側の背景色
	accentColor: string; // アクセント色
	lineEndProcessing: LineEndProcessing; // 行末処理設定
	rubySize: number; // ルビの相対サイズ（1.0 = 本文と同じ）
	headingSpacing: number; // 見出し間隔
	rubyVerticalGap: number; // 縦書き時のルビの左右距離（em）
	rubyHorizontalGap: number; // 横書き時のルビの上下距離（em）
	headingFontScale: number; // 見出しの文字サイズの倍率 (%)
	headingFontFamily: string; // 見出しフォント（空の場合は本文と同じ）
	headingTextColor: string; // 見出し文字色（空の場合は本文と同じ）
	headingMarginAfter: number; // 見出し後マージン (em)
	headingDividerLevels: HeadingDividerLevels; // 見出し区切り線
	headingAlign: HeadingAlign; // 見出しの位置
	debugLogging?: boolean; // デバッグログ出力
}

/**
 * 参照モード設定
 */
export interface PreviewSettings {
	showCaret?: boolean;
	pageModeEnabled?: boolean;
	outlineOpen?: boolean;
	hideFrontmatter?: boolean; // フロントマターを非表示
	showFrontmatterTitle?: boolean; // フロントマターのtitleを表示
	showFrontmatterSubtitle?: boolean; // フロントマターのsubtitleを表示
	showFrontmatterOriginalTitle?: boolean; // フロントマターのoriginal_titleを表示
	showFrontmatterAuthor?: boolean; // フロントマターのauthorを表示
	showFrontmatterCoAuthors?: boolean; // フロントマターのco_authorsを表示
	showFrontmatterTranslator?: boolean; // フロントマターのtranslatorを表示
	showFrontmatterCoTranslators?: boolean; // フロントマターのco_translatorsを表示
	followActiveFile?: boolean; // アクティブなファイルを自動的に追従して表示
	// ヘッダー/フッター設定（書籍モード用）
	headerContent?: HeaderFooterContent; // ヘッダーに表示する内容
	headerAlign?: HeaderFooterAlign; // ヘッダーの配置
	footerContent?: HeaderFooterContent; // フッターに表示する内容
	footerAlign?: HeaderFooterAlign; // フッターの配置
	pageNumberFormat?: PageNumberFormat; // ページ番号の形式
	pageTransitionEffect?: PageTransitionEffect; // ページ遷移効果（書籍モード用）
	bookPaddingTop?: number; // 書籍モードの上余白（px）
	bookPaddingBottom?: number; // 書籍モードの下余白（px）
	bookFrontmatterAsCoverPage?: boolean; // [旧] フロントマターを表紙ページとして独立させる（後方互換用）
	bookPageBreakBeforeHeadingLevel?: 0 | 1 | 2 | 3 | 4 | 5 | 6; // [旧] 見出し前改ページのレベル（後方互換用）
	// 新設定
	bookFrontmatterDisplayMode?: BookFrontmatterDisplayMode; // フロントマター表示方式
	bookFrontmatterSeparatePageLayout?: BookFrontmatterPageLayout; // 独立ページのレイアウト
	bookFrontmatterSeparatePageWritingMode?: BookFrontmatterPageWritingMode; // 独立ページの文字方向
	bookHeadingPaginationMode?: BookHeadingPaginationMode; // 見出しのページ扱い
	bookHeadingPaginationLevel?: BookHeadingLevel; // 見出しレベル
}

export function resolveEffectiveBookHeadingPagination(
	preview: PreviewSettings,
): {
	mode: BookHeadingPaginationMode;
	level: BookHeadingLevel;
} {
	if (preview.bookHeadingPaginationMode === "none") {
		return {
			mode: "none",
			level: 0,
		};
	}

	const configuredLevel = preview.bookHeadingPaginationLevel ?? 0;
	const effectiveLevel: BookHeadingLevel =
		configuredLevel > 0
			? configuredLevel
			: (preview.bookPageBreakBeforeHeadingLevel ?? 0);
	const effectiveMode =
		preview.bookHeadingPaginationMode !== undefined
			? preview.bookHeadingPaginationMode
			: effectiveLevel > 0
				? "page-break"
				: "none";

	return {
		mode: effectiveMode,
		level: effectiveLevel,
	};
}

export function isBookHeadingTitlePageEnabled(
	preview: PreviewSettings,
): boolean {
	const pagination = resolveEffectiveBookHeadingPagination(preview);
	return pagination.mode === "title-page" && pagination.level > 0;
}

export function resolveEffectiveBookFrontmatterDisplayMode(
	preview: PreviewSettings,
): BookFrontmatterDisplayMode {
	if (isBookHeadingTitlePageEnabled(preview)) {
		return "separate-page";
	}
	return preview.bookFrontmatterDisplayMode ?? "inline";
}

/**
 * WYSIWYGモード設定
 */
export interface WysiwygSettings {
	autoSave: boolean;
	enableRuby: boolean;
	customEmphasisChars?: string[]; // 傍点候補のユーザー登録文字
	enableTcy: boolean; // 縦中横
	enableAutoTcy: boolean; // 記号を増やさない自動縦中横（表示のみ）
	autoTcyMinDigits?: number; // 自動TCY対象の最小桁数
	autoTcyMaxDigits?: number; // 自動TCY対象の最大桁数
	autoTcyDigitsOnly?: boolean; // 自動TCYを数字列だけに限定
	plainTextView?: boolean; // SoTビューの全文プレーン表示
	imeOffsetHorizontalEm?: number; // IME表示の縦方向補正（横書き）
	imeOffsetVerticalEm?: number; // IME表示の横方向補正（縦書き）
	caretColorMode?: CaretColorMode;
	caretCustomColor?: string;
	caretWidthPx?: number;
	// ceUseNativeCaret / useNativeSelection: PR5で削除。旧データは正規化時に無視される。
	sotSelectionMode?: SoTSelectionMode; // SoT選択モード
	sotPaddingTop?: number; // SoTビューの上余白（px）
	sotPaddingBottom?: number; // SoTビューの下余白（px）
	sotTypewriterMode?: boolean; // SoT Typewriter モード
	sotTypewriterOffsetRatio?: number; // SoT Typewriter 目標位置の中心相対オフセット
	sotTypewriterFollowBandRatio?: number; // SoT Typewriter 追従帯の幅比率
	sotTypewriterBlockHighlightEnabled?: boolean; // SoT Typewriter 編集ブロックハイライト
	sotTypewriterCurrentLineHighlightEnabled?: boolean; // SoT Typewriter 現在行ハイライト
	sotTypewriterNonFocusDimEnabled?: boolean; // SoT Typewriter 非フォーカス減光
	sotTypewriterBlockHighlightColor?: string; // SoT Typewriter 編集ブロックハイライト色
	sotTypewriterBlockHighlightOpacity?: number; // SoT Typewriter 編集ブロックハイライト透明度
	sotTypewriterCurrentLineHighlightColor?: string; // SoT Typewriter 現在行ハイライト色
	sotTypewriterCurrentLineHighlightOpacity?: number; // SoT Typewriter 現在行ハイライト透明度
	sotTypewriterNonFocusOpacity?: number; // SoT Typewriter 非フォーカス opacity
}

/**
 * 現在の設定バージョン
 * 新しい設定が追加された時にインクリメントする
 */
export const CURRENT_SETTINGS_VERSION = 8;

/**
 * メイン設定インターフェース
 */
export interface TategakiV2Settings {
	// 設定バージョン（マイグレーション用）
	settingsVersion?: number;

	// モード設定
	defaultMode: EditorMode;
	showModeDialog: boolean;
	lastViewMode: ViewModePreference;
	lastViewOpenPlacement: ViewOpenPlacement;
	// 互換モードの廃止（1.4.0）を知らせたか（1度だけ知らせる）
	compatModeRetiredNoticeShown?: boolean;
	// 1.5.0 A4: 「旧執筆モードを使う」（これまでの執筆・参照モード。既定 OFF。執筆モードを使えない環境では、この設定に関係なく旧執筆モードを使う）
	enableLegacyWritingMode: boolean;
	// 1.5.0 A4: 執筆モードが既定になった知らせの印。false は「知らせる（まだ出していない）」、true は「出した」、未設定は「知らせない」（新しく入れた人・最初から執筆モードの人）。
	// 版 8 への移行で、保存された lastViewMode が "edit"・"preview" だった人にだけ false が立つ
	writingModeDefaultNoticeShown?: boolean;
	pmPreeditDisplay: PmPreeditDisplay;
	// Obsidian のステータスバーが Tategaki のビューに重なるときの扱い
	statusBarOverlap: StatusBarOverlapMode;
	// 1.5.0 A1a: ツールバーを自動で隠す（打ち始める・本文をクリックすると隠れ、上端へポインタを動かすか Tab で出る。既定 OFF）
	autoHideToolbar: boolean;
	// 1.5.0 A5 (D-A5-7): ツールバーを 1 行にする（折り返さず、入りきらないボタンは横にスクロール。既定 OFF）
	toolbarSingleRow: boolean;

	// 共通設定
	common: CommonSettings;

	// モード固有設定
	preview: PreviewSettings;
	wysiwyg: WysiwygSettings;

	// テーマシステム
	themes: ThemePreset[];
	activeTheme: string; // テーマID または "obsidian-base"
	// 1.5.0 A0b: テーマを切り替えたときに、書体（フォント・文字サイズ・行間など）も切り替えるか。OFF のときは色だけを適用する（保存は色と書体の両方のまま）
	themeAppliesTypography: boolean;
	customFonts: string[];

	// コントロールパネル設定
	controlPanel: {
		enabled: boolean;
		position: "top" | "bottom" | "floating";
		autoHide: boolean;
	};
}

const DEFAULT_THEME_TYPOGRAPHY = {
	fontFamily: "Yu Mincho, Hiragino Mincho ProN, serif",
	fontSize: 18,
	lineHeight: 1.8,
};

const DEFAULT_THEME_SPACING = { paragraphSpacing: 1, headingSpacing: 2 };

const COLOR_ONLY_THEMES = [
	{
		id: "kinari",
		name: "生成り",
		description: "生成りの紙の色（色だけ）",
		colors: { text: "#3b342b", background: "#f3eee2", pageBackground: "#e2dacb", headingText: "#2a241c", accent: "#a0522d" },
	},
	{
		id: "hai-seiji",
		name: "灰青磁",
		description: "灰みの青磁の色（色だけ）",
		colors: { text: "#343a33", background: "#e5e8e3", pageBackground: "#d2d6cf", headingText: "#242a23", accent: "#62796a" },
	},
	{
		id: "hai-mihanada",
		name: "灰水縹",
		description: "灰みの水縹の色（色だけ）",
		colors: { text: "#31363c", background: "#e6e9ec", pageBackground: "#d3d8dd", headingText: "#21262c", accent: "#5d7287" },
	},
	{
		id: "fuji-nezu",
		name: "藤鼠",
		description: "紫がかった鼠色（色だけ）",
		colors: { text: "#3a3640", background: "#e9e6eb", pageBackground: "#d7d3da", headingText: "#2a2630", accent: "#7b6e88" },
	},
	{
		id: "sumi",
		name: "墨",
		description: "墨の暗い色（色だけ）",
		colors: { text: "#e6e1d8", background: "#262523", pageBackground: "#1b1a18", headingText: "#f4f0e8", accent: "#c9a86a" },
	},
	{
		id: "ai",
		name: "藍",
		description: "藍の暗い色（色だけ）",
		colors: { text: "#dde5ee", background: "#1c2633", pageBackground: "#141c27", headingText: "#eef3f9", accent: "#7fb0e0" },
	},
	{
		id: "koke",
		name: "苔",
		description: "暗い灰緑（色だけ）",
		colors: { text: "#dcdfd9", background: "#262b27", pageBackground: "#1c201d", headingText: "#ecefe9", accent: "#a2b39f" },
	},
	{
		id: "hatoba",
		name: "鳩羽",
		description: "暗い紫灰（色だけ）",
		colors: { text: "#e2dfe5", background: "#2b2930", pageBackground: "#211f25", headingText: "#f0edf2", accent: "#b0a6ba" },
	},
] as const;

/**
 * プリセットテーマID（削除不可）
 */
export const PRESET_THEME_IDS = [
	"default",
	"ashberry-light",
	"ashberry-dark",
	"dusty-navy",
	"dark",
	"paper-like",
	...COLOR_ONLY_THEMES.map(theme => theme.id),
] as const;

/**
 * デフォルト設定
 */
export const DEFAULT_V2_SETTINGS: TategakiV2Settings = {
	// 設定バージョン
	settingsVersion: CURRENT_SETTINGS_VERSION,

	// モード設定
	defaultMode: "tiptap",
	showModeDialog: true,
	lastViewMode: "pm",
	lastViewOpenPlacement: "right",
	enableLegacyWritingMode: false,
	pmPreeditDisplay: "inline",
	statusBarOverlap: "translucent",
	autoHideToolbar: false,
	toolbarSingleRow: false,

	// 共通設定
		common: {
			writingMode: "vertical-rl",
			fontFamily: "Yu Mincho, Hiragino Mincho ProN, serif",
			fontSize: 18,
		lineHeight: 1.8, // 行間
		letterSpacing: 0,
		// 1.5.0: 「ページ枠の表示」の既定は「なし」（全画面）。1 以下で枠あり、1 より大きいと全画面（設定画面の「非表示」が書く値と同じ 1.05）。保存済みの値は移行しない。
		pageScale: 1.05,
		textColor: "#2e2e2e",
		backgroundColor: "#ffffff",
		pageBackgroundColor: "#f5f5f5",
		accentColor: "#1e90ff",
			lineEndProcessing: "allow-end",
			rubySize: 0.5,
			headingSpacing: 2,
			rubyVerticalGap: 0,
			rubyHorizontalGap: 0,
			headingFontScale: DEFAULT_HEADING_FONT_SCALE,
			headingFontFamily: "", // 空の場合は本文と同じ
		headingTextColor: "", // 空の場合は本文と同じ
		headingMarginAfter: 0.45,
		headingDividerLevels: { h1: true, h2: true, h3: false, h4: false, h5: false, h6: false },
		headingAlign: "start",
		debugLogging: false,
	},

	// フロントマター設定
	preview: {
		showCaret: true,
		pageModeEnabled: false,
		outlineOpen: false,
		hideFrontmatter: true, // デフォルトでフロントマターを非表示
		showFrontmatterTitle: true,
		showFrontmatterSubtitle: true,
		showFrontmatterOriginalTitle: true,
		showFrontmatterAuthor: true,
		showFrontmatterCoAuthors: true,
		showFrontmatterTranslator: true,
		showFrontmatterCoTranslators: true,
		followActiveFile: false, // デフォルトで編集ファイルを固定
		// ヘッダー/フッター設定
		headerContent: "none",
		headerAlign: "center",
		footerContent: "pageNumber",
		footerAlign: "center",
		pageNumberFormat: "currentTotal",
		pageTransitionEffect: "fade", // デフォルトはフェード効果（最も軽量で安定）
		bookPaddingTop: 44,
		bookPaddingBottom: 32,
		bookFrontmatterAsCoverPage: false,
		bookPageBreakBeforeHeadingLevel: 0,
		bookFrontmatterDisplayMode: "inline",
		bookFrontmatterSeparatePageLayout: "normal",
		bookFrontmatterSeparatePageWritingMode: "inherit",
		bookHeadingPaginationMode: "none",
		bookHeadingPaginationLevel: 0,
	},

	// WYSIWYG設定
	wysiwyg: {
		autoSave: true,
		enableRuby: true,
		customEmphasisChars: [],
		enableTcy: true,
		enableAutoTcy: false,
		autoTcyMinDigits: DEFAULT_AUTO_TCY_MIN_DIGITS,
		autoTcyMaxDigits: DEFAULT_AUTO_TCY_MAX_DIGITS,
		autoTcyDigitsOnly: false,
		plainTextView: false,
		imeOffsetHorizontalEm: 0.1,
		imeOffsetVerticalEm: 0.5,
		caretColorMode: "accent",
		caretCustomColor: "#1e90ff",
		caretWidthPx: 3,
		sotSelectionMode: "fast-click",
		sotPaddingTop: 32,
		sotPaddingBottom: 16,
		sotTypewriterMode: false,
		sotTypewriterOffsetRatio: 0,
		sotTypewriterFollowBandRatio: 0.16,
		sotTypewriterBlockHighlightEnabled: true,
		sotTypewriterCurrentLineHighlightEnabled: true,
		sotTypewriterNonFocusDimEnabled: true,
		sotTypewriterBlockHighlightColor: "#1e90ff",
		sotTypewriterBlockHighlightOpacity: 0.16,
		sotTypewriterCurrentLineHighlightColor: "#1e90ff",
		sotTypewriterCurrentLineHighlightOpacity: 0.28,
		sotTypewriterNonFocusOpacity: 0.42,
	},

	// テーマシステム
	themes: [
		{
			id: "default",
			name: "デフォルト",
			description: "標準的な縦書きテーマ",
			mode: "custom",
			settings: {
				...DEFAULT_THEME_TYPOGRAPHY,
				headingFontFamily: "", // 本文と同じ
				colors: {
					text: "#2e2e2e",
					background: "#ffffff",
					pageBackground: "#f5f5f5",
					accent: "#1e90ff",
					headingText: "", // 本文と同じ
				},
				spacing: { ...DEFAULT_THEME_SPACING },
			},
		},
		{
			id: "ashberry-light",
			name: "アッシュベリー（ライト）",
			description: "淡いアッシュベリー調の明るいテーマ（丸ゴシック）",
			mode: "custom",
			settings: {
				fontFamily:
					"筑紫A丸ゴシック, Hiragino Maru Gothic ProN, Hiragino Sans, Noto Sans JP, Yu Gothic, Meiryo, sans-serif",
				fontSize: 20,
				lineHeight: 1.9,
				letterSpacing: 0.06,
				rubySize: 0.5,
				headingFontFamily: "", // 本文と同じ
				colors: {
					text: "#3f3d43",
					background: "#f0eaed",
					pageBackground: "#dfd4da",
					accent: "#1e90ff",
					headingText: "", // 本文と同じ
				},
				spacing: {
					paragraphSpacing: 1.5,
					headingSpacing: 2,
				},
			},
		},
		{
			id: "ashberry-dark",
			name: "アッシュベリー（ダーク）",
			description: "アッシュベリー調の落ち着いたダークテーマ（丸ゴシック）",
			mode: "custom",
			settings: {
				fontFamily:
					"筑紫A丸ゴシック, Hiragino Maru Gothic ProN, Hiragino Sans, Noto Sans JP, Yu Gothic, Meiryo, sans-serif",
				fontSize: 20,
				lineHeight: 1.9,
				letterSpacing: 0.06,
				rubySize: 0.5,
				headingFontFamily: "", // 本文と同じ
				colors: {
					text: "#f0eaed",
					background: "#956a7f",
					pageBackground: "#b495a4",
					accent: "#1e90ff",
					headingText: "", // 本文と同じ
				},
				spacing: {
					paragraphSpacing: 1.5,
					headingSpacing: 2,
				},
			},
		},
		{
			id: "dusty-navy",
			name: "ダスティネイビー",
			description: "くすんだダークブルーの落ち着いたテーマ（明朝）",
			mode: "custom",
			settings: {
				fontFamily:
					'"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", "Noto Serif CJK JP", "Source Han Serif", Georgia, "Times New Roman", serif',
				fontSize: 20,
				lineHeight: 1.9,
				letterSpacing: 0.06,
				rubySize: 0.5,
				headingFontFamily: "", // 本文と同じ
				colors: {
					text: "#d5d9e1",
					background: "#30354a",
					pageBackground: "#3b415a",
					accent: "#1e90ff",
					headingText: "", // 本文と同じ
				},
				spacing: {
					paragraphSpacing: 1.5,
					headingSpacing: 2,
				},
			},
		},
		{
			id: "dark",
			name: "ダーク",
			description: "ダークモード縦書きテーマ",
			mode: "custom",
			settings: {
				fontFamily: "Yu Mincho, Hiragino Mincho ProN, serif",
				fontSize: 18,
				lineHeight: 1.8,
				headingFontFamily: "", // 本文と同じ
				colors: {
					text: "#e0e0e0",
					background: "#1a1a1a",
					pageBackground: "#0f0f0f",
					accent: "#4a9eff",
					headingText: "", // 本文と同じ
				},
				spacing: {
					paragraphSpacing: 1,
					headingSpacing: 2,
				},
			},
		},
		{
			id: "paper-like",
			name: "紙風",
			description: "紙のような温かみのあるテーマ",
			mode: "custom",
			settings: {
				fontFamily: "Yu Mincho, Hiragino Mincho ProN, serif",
				fontSize: 17,
				lineHeight: 1.9,
				headingFontFamily: "", // 本文と同じ
				colors: {
					text: "#3a3330",
					background: "#f9f7f3",
					pageBackground: "#e8e4df",
					accent: "#b8860b",
					headingText: "", // 本文と同じ
				},
				spacing: {
					paragraphSpacing: 1.3,
					headingSpacing: 2.2,
				},
			},
		},
		...COLOR_ONLY_THEMES.map(({ id, name, description, colors }): ThemePreset => ({
			id,
			name,
			description,
			mode: "custom",
			colorsOnly: true,
			settings: {
				...DEFAULT_THEME_TYPOGRAPHY,
				colors: { ...colors },
				spacing: { ...DEFAULT_THEME_SPACING },
			},
		})),
	],
	activeTheme: "obsidian-base",
	themeAppliesTypography: false,
	customFonts: [],

	// コントロールパネル
	controlPanel: {
		enabled: true,
		position: "top",
		autoHide: false,
	},
};

type UnknownRecord = Record<string, unknown>;

/** An object (arrays included, as `typeof` says) or null. The input of a settings load is whatever the data file held. */
function asRecord(value: unknown): UnknownRecord | null {
	return typeof value === "object" && value !== null
		? (value as UnknownRecord)
		: null;
}

/**
 * 1.5.0 A0b: the retired `temporaryOverrides` of a saved data file, folded into `common` so that the display is what it was (the old effective settings were `common` with the overrides over it).
 * Only the keys the old effective settings took, and only values of the kind the key holds (a string for a font or a color, a finite number for a size, an object for the dividers, a string for the alignment);
 * anything else is dropped. The overrides win over what `common` has. With none to fold, `common` is returned as it is.
 */
const OVERRIDE_STRING_KEYS = ["fontFamily", "textColor", "backgroundColor", "pageBackgroundColor", "accentColor", "headingFontFamily", "headingTextColor", "headingAlign"] as const;
const OVERRIDE_NUMBER_KEYS = ["fontSize", "lineHeight", "letterSpacing", "rubySize", "headingSpacing", "rubyVerticalGap", "rubyHorizontalGap", "headingMarginAfter"] as const;
export function foldTemporaryOverrides(common: UnknownRecord | null, overrides: UnknownRecord | null): UnknownRecord | null {
	if (!overrides) return common;
	const folded: UnknownRecord = {};
	for (const key of OVERRIDE_STRING_KEYS) if (typeof overrides[key] === "string") folded[key] = overrides[key];
	for (const key of OVERRIDE_NUMBER_KEYS) if (typeof overrides[key] === "number" && Number.isFinite(overrides[key])) folded[key] = overrides[key];
	const dividers = overrides.headingDividerLevels;
	if (dividers && typeof dividers === "object" && !Array.isArray(dividers)) folded.headingDividerLevels = dividers;
	return Object.keys(folded).length > 0 ? { ...(common ?? {}), ...folded } : common;
}

/** Reads and deletes keys that the typed settings no longer (or not yet) declare. */
function loose(value: object): UnknownRecord {
	return value as UnknownRecord;
}

export function validateV2Settings(input: unknown): TategakiV2Settings {
	const validated = { ...DEFAULT_V2_SETTINGS };
	const settings = asRecord(input);

	if (settings) {
		validated.defaultMode = "tiptap";
		// 1.5.0 A4（版 8）: 執筆モードが既定になった。版 8 より前の設定は、保存された「最後に使ったモード」が旧執筆モード（"edit"・"preview"）・廃止した互換モード（"compat"）なら "pm"（執筆モード）にする。
		// 一度だけ（移行した設定は版 8 で保存され、2 回目は何もしない）。"edit"・"preview" から移した人と、"pm" だが執筆モードの設定が ON でなかった人（実際は旧執筆モードで開いていた）にだけ、既定になった知らせの印（false）を立てる。"reading"・"pm"・壊れた値は、そのまま・既定のまま。
		const migrating = !(typeof settings.settingsVersion === "number" && settings.settingsVersion >= 8);
		if (
			settings.lastViewMode === "edit" ||
			settings.lastViewMode === "preview" ||
			settings.lastViewMode === "reading" ||
			settings.lastViewMode === "pm"
		) {
			if (migrating && (settings.lastViewMode === "edit" || settings.lastViewMode === "preview")) {
				validated.lastViewMode = "pm";
				validated.writingModeDefaultNoticeShown = false;
			} else if (migrating && settings.lastViewMode === "pm" && settings.enablePmMode !== true) {
				// 1.5.0 A4 (D-A4-15): 1.4.x の "pm" は、執筆モードの設定（enablePmMode）が ON でなければ実際には旧執筆モードで開いていた（開けないモードは旧執筆モードへ落ちる）。この人にも知らせる
				validated.lastViewMode = "pm";
				validated.writingModeDefaultNoticeShown = false;
			} else {
				validated.lastViewMode = settings.lastViewMode;
			}
		} else if (settings.lastViewMode === "compat") {
			// 1.4.0: 互換モードを廃止した。1.5.0 から執筆モードで開く。
			validated.lastViewMode = "pm";
		}
		if (typeof settings.compatModeRetiredNoticeShown === "boolean") {
			validated.compatModeRetiredNoticeShown = settings.compatModeRetiredNoticeShown;
		}
		if (typeof settings.enableLegacyWritingMode === "boolean") {
			validated.enableLegacyWritingMode = settings.enableLegacyWritingMode;
		}
		if (!migrating && typeof settings.writingModeDefaultNoticeShown === "boolean") {
			validated.writingModeDefaultNoticeShown = settings.writingModeDefaultNoticeShown;
		}
		if (settings.pmPreeditDisplay === "inline" || settings.pmPreeditDisplay === "overlay") {
			validated.pmPreeditDisplay = settings.pmPreeditDisplay;
		}
		if (isStatusBarOverlapMode(settings.statusBarOverlap)) {
			validated.statusBarOverlap = settings.statusBarOverlap;
		}
		if (typeof settings.autoHideToolbar === "boolean") {
			validated.autoHideToolbar = settings.autoHideToolbar;
		}
		if (typeof settings.toolbarSingleRow === "boolean") {
			validated.toolbarSingleRow = settings.toolbarSingleRow;
		}
		if (typeof settings.themeAppliesTypography === "boolean") {
			validated.themeAppliesTypography = settings.themeAppliesTypography;
		}

		// ビューを開く場所のバリデーション
		if (
			settings.lastViewOpenPlacement === "right" ||
			settings.lastViewOpenPlacement === "tab" ||
			settings.lastViewOpenPlacement === "window"
		) {
			validated.lastViewOpenPlacement = settings.lastViewOpenPlacement;
		}

		// showModeDialog: バージョン2で追加。保存済み boolean は後続 migration でも保持する。
		if (typeof settings.showModeDialog === "boolean") {
			validated.showModeDialog = settings.showModeDialog;
		}

		// 設定バージョンを更新
		validated.settingsVersion = CURRENT_SETTINGS_VERSION;

		// 1.5.0 A0b: `temporaryOverrides`（アプリテーマ使用中の一時的な上書き）は廃止した。古い data.json に値が残っていれば、表示を変えないよう common へ畳み込む。
		const commonInput = foldTemporaryOverrides(
			asRecord(settings.common),
			asRecord(settings.temporaryOverrides),
		);
		if (commonInput) {
			const mergedCommon: CommonSettings = {
				...validated.common,
				...(commonInput as Partial<CommonSettings>),
			};
			mergedCommon.rubySize = normalizeRubySize(
				commonInput.rubySize ?? mergedCommon.rubySize
			);
			mergedCommon.rubyVerticalGap = normalizeRubyGap(
				commonInput.rubyVerticalGap ??
					mergedCommon.rubyVerticalGap,
				DEFAULT_V2_SETTINGS.common.rubyVerticalGap
			);
			mergedCommon.rubyHorizontalGap = normalizeRubyGap(
				commonInput.rubyHorizontalGap ??
					mergedCommon.rubyHorizontalGap,
				DEFAULT_V2_SETTINGS.common.rubyHorizontalGap
			);
			// pageScale（ページ枠の表示）: 値が無いときは既定（上の展開が入れる）。数でない値のときも既定へ落とす。保存済みの数は、1 でも、そのまま残す
			const storedPageScale = loose(mergedCommon).pageScale;
			if (typeof storedPageScale !== "number" || !Number.isFinite(storedPageScale)) {
				mergedCommon.pageScale = DEFAULT_V2_SETTINGS.common.pageScale;
			}
			if (typeof loose(mergedCommon).debugLogging !== "boolean") {
				mergedCommon.debugLogging =
					DEFAULT_V2_SETTINGS.common.debugLogging;
			}
			mergedCommon.headingFontScale = normalizeHeadingFontScale(mergedCommon.headingFontScale);
			// headingMarginAfter
			const headingMarginAfter = Number(mergedCommon.headingMarginAfter);
			mergedCommon.headingMarginAfter = Number.isFinite(headingMarginAfter)
				? Math.max(0, Math.min(1.5, headingMarginAfter))
				: DEFAULT_V2_SETTINGS.common.headingMarginAfter;
			// headingDividerLevels
			const rawDividers: unknown = mergedCommon.headingDividerLevels;
			if (!rawDividers || typeof rawDividers !== "object") {
				mergedCommon.headingDividerLevels = { ...DEFAULT_V2_SETTINGS.common.headingDividerLevels };
			} else {
				const d = rawDividers as Record<string, unknown>;
				const def = DEFAULT_V2_SETTINGS.common.headingDividerLevels;
				mergedCommon.headingDividerLevels = {
					h1: typeof d["h1"] === "boolean" ? d["h1"] : def.h1,
					h2: typeof d["h2"] === "boolean" ? d["h2"] : def.h2,
					h3: typeof d["h3"] === "boolean" ? d["h3"] : def.h3,
					h4: typeof d["h4"] === "boolean" ? d["h4"] : def.h4,
					h5: typeof d["h5"] === "boolean" ? d["h5"] : def.h5,
					h6: typeof d["h6"] === "boolean" ? d["h6"] : def.h6,
				};
			}
			// headingAlign
			const rawAlign: unknown = mergedCommon.headingAlign;
			if (rawAlign !== "start" && rawAlign !== "center" && rawAlign !== "end") {
				mergedCommon.headingAlign = DEFAULT_V2_SETTINGS.common.headingAlign;
			}
			validated.common = mergedCommon;
		} else {
			validated.common = {
				...validated.common,
				rubySize: normalizeRubySize(validated.common.rubySize),
				rubyVerticalGap: normalizeRubyGap(
					validated.common.rubyVerticalGap,
					DEFAULT_V2_SETTINGS.common.rubyVerticalGap
				),
				rubyHorizontalGap: normalizeRubyGap(
					validated.common.rubyHorizontalGap,
					DEFAULT_V2_SETTINGS.common.rubyHorizontalGap
				),
			};
		}

		const previewInput = asRecord(settings.preview);
		if (previewInput) {
			validated.preview = {
				...validated.preview,
				...(previewInput as Partial<PreviewSettings>),
			};
			// 1.4.0: 互換モードを廃止したので、その設定の保存値は読み込みで消す。
			delete loose(validated.preview).syncCursor;
			delete loose(validated.preview).updateInterval;
		}
		const bookPaddingTop = Number(loose(validated.preview).bookPaddingTop);
		validated.preview.bookPaddingTop = Number.isFinite(bookPaddingTop)
			? Math.max(0, Math.min(200, bookPaddingTop))
			: DEFAULT_V2_SETTINGS.preview.bookPaddingTop ?? 44;
		const bookPaddingBottom = Number(
			loose(validated.preview).bookPaddingBottom
		);
		validated.preview.bookPaddingBottom = Number.isFinite(bookPaddingBottom)
			? Math.max(0, Math.min(200, bookPaddingBottom))
			: DEFAULT_V2_SETTINGS.preview.bookPaddingBottom ?? 32;

		// 旧設定→新設定へのマイグレーション
		// bookFrontmatterAsCoverPage → bookFrontmatterDisplayMode
		if (
			validated.preview.bookFrontmatterDisplayMode === undefined ||
			(validated.preview.bookFrontmatterDisplayMode as string) === ""
		) {
			validated.preview.bookFrontmatterDisplayMode =
				validated.preview.bookFrontmatterAsCoverPage
					? "separate-page"
					: "inline";
		}
		// bookPageBreakBeforeHeadingLevel → bookHeadingPaginationMode + Level
		if (
			validated.preview.bookHeadingPaginationMode === undefined ||
			(validated.preview.bookHeadingPaginationMode as string) === ""
		) {
			const oldLevel = validated.preview.bookPageBreakBeforeHeadingLevel ?? 0;
			if (oldLevel > 0) {
				validated.preview.bookHeadingPaginationMode = "page-break";
				validated.preview.bookHeadingPaginationLevel = oldLevel;
			} else {
				validated.preview.bookHeadingPaginationMode = "none";
				validated.preview.bookHeadingPaginationLevel = 0;
			}
		}
		// 新設定のバリデーション
		const fmMode = validated.preview.bookFrontmatterDisplayMode;
		if (fmMode !== "inline" && fmMode !== "separate-page") {
			validated.preview.bookFrontmatterDisplayMode = "inline";
		}
		const fmLayout = validated.preview.bookFrontmatterSeparatePageLayout;
		if (fmLayout !== "normal" && fmLayout !== "center") {
			validated.preview.bookFrontmatterSeparatePageLayout = "normal";
		}
		const fmWm = validated.preview.bookFrontmatterSeparatePageWritingMode;
		if (fmWm !== "inherit" && fmWm !== "horizontal-tb" && fmWm !== "vertical-rl") {
			validated.preview.bookFrontmatterSeparatePageWritingMode = "inherit";
		}
		const hpMode = validated.preview.bookHeadingPaginationMode;
		if (hpMode !== "none" && hpMode !== "page-break" && hpMode !== "title-page") {
			validated.preview.bookHeadingPaginationMode = "none";
		}
		const hpLevel = Number(validated.preview.bookHeadingPaginationLevel);
		if (!Number.isFinite(hpLevel) || hpLevel < 0 || hpLevel > 6) {
			validated.preview.bookHeadingPaginationLevel = 0;
		}
		// 旧設定を新設定と同期（旧設定を参照するコードの後方互換）
		validated.preview.bookFrontmatterAsCoverPage =
			validated.preview.bookFrontmatterDisplayMode === "separate-page";
		validated.preview.bookPageBreakBeforeHeadingLevel =
			validated.preview.bookHeadingPaginationMode !== "none"
				? validated.preview.bookHeadingPaginationLevel
				: 0;

		const wysiwygInput = asRecord(settings.wysiwyg);
		if (wysiwygInput) {
			validated.wysiwyg = {
				...validated.wysiwyg,
				...(wysiwygInput as Partial<WysiwygSettings>),
			};
			// 1.4.0: 互換モードを廃止したので、その設定の保存値は読み込みで消す。
			delete loose(validated.wysiwyg).syncMode;
			delete loose(validated.wysiwyg).syncCursor;
			delete loose(validated.wysiwyg).enableAssistantInput;
			delete loose(validated.wysiwyg).enableSyncBackup;
			delete loose(validated.wysiwyg).appCloseAction;
			if (typeof loose(validated.wysiwyg).enableAutoTcy !== "boolean") {
				validated.wysiwyg.enableAutoTcy =
					DEFAULT_V2_SETTINGS.wysiwyg.enableAutoTcy;
			}
			validated.wysiwyg.autoTcyDigitsOnly = normalizeBooleanSetting(
				loose(validated.wysiwyg).autoTcyDigitsOnly,
				DEFAULT_V2_SETTINGS.wysiwyg.autoTcyDigitsOnly ?? false,
			);
			const autoTcyDigitRange = resolveAutoTcyDigitRange({
				minDigits: loose(validated.wysiwyg).autoTcyMinDigits,
				maxDigits: loose(validated.wysiwyg).autoTcyMaxDigits,
			});
			validated.wysiwyg.autoTcyMinDigits = autoTcyDigitRange.minDigits;
			validated.wysiwyg.autoTcyMaxDigits = autoTcyDigitRange.maxDigits;
			if (typeof loose(validated.wysiwyg).plainTextView !== "boolean") {
				validated.wysiwyg.plainTextView =
					DEFAULT_V2_SETTINGS.wysiwyg.plainTextView;
			}
			validated.wysiwyg.imeOffsetHorizontalEm = normalizeImeOffset(
				loose(validated.wysiwyg).imeOffsetHorizontalEm,
				DEFAULT_V2_SETTINGS.wysiwyg.imeOffsetHorizontalEm ?? 0.1
			);
			validated.wysiwyg.imeOffsetVerticalEm = normalizeImeOffset(
				loose(validated.wysiwyg).imeOffsetVerticalEm,
				DEFAULT_V2_SETTINGS.wysiwyg.imeOffsetVerticalEm ?? 0.5
			);
			const caretMode = loose(validated.wysiwyg).caretColorMode;
			if (
				caretMode !== "text" &&
				caretMode !== "accent" &&
				caretMode !== "custom"
			) {
				validated.wysiwyg.caretColorMode =
					DEFAULT_V2_SETTINGS.wysiwyg.caretColorMode;
			}
			const caretWidth = Number(
				loose(validated.wysiwyg).caretWidthPx
			);
			if (!Number.isFinite(caretWidth)) {
				validated.wysiwyg.caretWidthPx =
					DEFAULT_V2_SETTINGS.wysiwyg.caretWidthPx;
			} else {
				validated.wysiwyg.caretWidthPx = Math.max(
					CARET_WIDTH_MIN,
					Math.min(CARET_WIDTH_MAX, caretWidth)
				);
			}
			if (
				typeof loose(validated.wysiwyg).caretCustomColor !== "string"
			) {
				validated.wysiwyg.caretCustomColor =
					DEFAULT_V2_SETTINGS.wysiwyg.caretCustomColor;
			}
			// PR5: ceUseNativeCaret / useNativeSelection は削除済み。
			// 旧データに残っていても無視（delete で除去）。
			delete loose(validated.wysiwyg).ceUseNativeCaret;
			delete loose(validated.wysiwyg).useNativeSelection;
			// sotSelectionMode のバリデーション
			const sotSelMode = loose(validated.wysiwyg).sotSelectionMode;
			if (sotSelMode !== "fast-click" && sotSelMode !== "native-drag") {
				validated.wysiwyg.sotSelectionMode =
					DEFAULT_V2_SETTINGS.wysiwyg.sotSelectionMode;
			}
			// SoT余白のバリデーション
			const sotPaddingTop = Number(loose(validated.wysiwyg).sotPaddingTop);
			validated.wysiwyg.sotPaddingTop = Number.isFinite(sotPaddingTop)
				? Math.max(0, Math.min(200, sotPaddingTop))
				: DEFAULT_V2_SETTINGS.wysiwyg.sotPaddingTop;
			const sotPaddingBottom = Number(loose(validated.wysiwyg).sotPaddingBottom);
			validated.wysiwyg.sotPaddingBottom = Number.isFinite(sotPaddingBottom)
				? Math.max(0, Math.min(200, sotPaddingBottom))
				: DEFAULT_V2_SETTINGS.wysiwyg.sotPaddingBottom;
			if (typeof loose(validated.wysiwyg).sotTypewriterMode !== "boolean") {
				validated.wysiwyg.sotTypewriterMode =
					DEFAULT_V2_SETTINGS.wysiwyg.sotTypewriterMode;
			}
			// 1.4.0 で表示補正（縦書きの列境界 nudge）を廃止した。保存されていた値は読み込みで消す。
			delete loose(validated.wysiwyg).verticalLayoutNudgeEnabled;
			delete loose(validated.wysiwyg).sotVerticalLayoutNudgeEnabled;
			validated.wysiwyg.sotTypewriterOffsetRatio =
				normalizeSoTTypewriterOffsetRatio(
					loose(validated.wysiwyg).sotTypewriterOffsetRatio
				);
			validated.wysiwyg.sotTypewriterFollowBandRatio =
				normalizeSoTTypewriterFollowBandRatio(
					loose(validated.wysiwyg).sotTypewriterFollowBandRatio
				);
			validated.wysiwyg.sotTypewriterBlockHighlightEnabled =
				normalizeBooleanSetting(
					loose(validated.wysiwyg).sotTypewriterBlockHighlightEnabled,
					DEFAULT_V2_SETTINGS.wysiwyg
						.sotTypewriterBlockHighlightEnabled ?? true
				);
			validated.wysiwyg.sotTypewriterCurrentLineHighlightEnabled =
				normalizeBooleanSetting(
					loose(validated.wysiwyg)
						.sotTypewriterCurrentLineHighlightEnabled,
					DEFAULT_V2_SETTINGS.wysiwyg
						.sotTypewriterCurrentLineHighlightEnabled ?? true
				);
			validated.wysiwyg.sotTypewriterNonFocusDimEnabled =
				normalizeBooleanSetting(
					loose(validated.wysiwyg).sotTypewriterNonFocusDimEnabled,
					DEFAULT_V2_SETTINGS.wysiwyg
						.sotTypewriterNonFocusDimEnabled ?? true
				);
			validated.wysiwyg.sotTypewriterBlockHighlightColor =
				normalizeColorSetting(
					loose(validated.wysiwyg).sotTypewriterBlockHighlightColor,
					DEFAULT_V2_SETTINGS.wysiwyg
						.sotTypewriterBlockHighlightColor ?? "#1e90ff"
				);
			validated.wysiwyg.sotTypewriterBlockHighlightOpacity =
				normalizeSoTTypewriterHighlightOpacity(
					loose(validated.wysiwyg).sotTypewriterBlockHighlightOpacity,
					DEFAULT_V2_SETTINGS.wysiwyg
						.sotTypewriterBlockHighlightOpacity ?? 0.16
				);
			validated.wysiwyg.sotTypewriterCurrentLineHighlightColor =
				normalizeColorSetting(
					loose(validated.wysiwyg)
						.sotTypewriterCurrentLineHighlightColor,
					DEFAULT_V2_SETTINGS.wysiwyg
						.sotTypewriterCurrentLineHighlightColor ?? "#1e90ff"
				);
			validated.wysiwyg.sotTypewriterCurrentLineHighlightOpacity =
				normalizeSoTTypewriterHighlightOpacity(
					loose(validated.wysiwyg)
						.sotTypewriterCurrentLineHighlightOpacity,
					DEFAULT_V2_SETTINGS.wysiwyg
						.sotTypewriterCurrentLineHighlightOpacity ?? 0.28
				);
			validated.wysiwyg.sotTypewriterNonFocusOpacity =
				normalizeSoTTypewriterNonFocusOpacity(
					loose(validated.wysiwyg).sotTypewriterNonFocusOpacity
				);
			validated.wysiwyg.customEmphasisChars = normalizeCustomEmphasisChars(
				validated.wysiwyg.customEmphasisChars
			);
		}
		if (!settings.wysiwyg) {
			validated.wysiwyg.imeOffsetHorizontalEm = normalizeImeOffset(
				validated.wysiwyg.imeOffsetHorizontalEm,
				DEFAULT_V2_SETTINGS.wysiwyg.imeOffsetHorizontalEm ?? 0.1
			);
			validated.wysiwyg.imeOffsetVerticalEm = normalizeImeOffset(
				validated.wysiwyg.imeOffsetVerticalEm,
				DEFAULT_V2_SETTINGS.wysiwyg.imeOffsetVerticalEm ?? 0.5
			);
				const caretWidth = Number(validated.wysiwyg.caretWidthPx);
				validated.wysiwyg.caretWidthPx = Number.isFinite(caretWidth)
					? Math.max(CARET_WIDTH_MIN, Math.min(CARET_WIDTH_MAX, caretWidth))
					: DEFAULT_V2_SETTINGS.wysiwyg.caretWidthPx;
				validated.wysiwyg.customEmphasisChars =
					normalizeCustomEmphasisChars(
						validated.wysiwyg.customEmphasisChars
					);
				const autoTcyDigitRange = resolveAutoTcyDigitRange({
					minDigits: validated.wysiwyg.autoTcyMinDigits,
					maxDigits: validated.wysiwyg.autoTcyMaxDigits,
				});
				validated.wysiwyg.autoTcyMinDigits =
					autoTcyDigitRange.minDigits;
				validated.wysiwyg.autoTcyMaxDigits =
					autoTcyDigitRange.maxDigits;
				validated.wysiwyg.autoTcyDigitsOnly = normalizeBooleanSetting(
					validated.wysiwyg.autoTcyDigitsOnly,
					DEFAULT_V2_SETTINGS.wysiwyg.autoTcyDigitsOnly ?? false,
				);
			}

		const controlPanelInput = asRecord(settings.controlPanel);
		if (controlPanelInput) {
			validated.controlPanel = {
				...validated.controlPanel,
				...(controlPanelInput as Partial<typeof validated.controlPanel>),
			};
		}

		if (Array.isArray(settings.themes)) {
			const merged = new Map<string, (typeof validated.themes)[number]>();
			for (const theme of validated.themes) {
				merged.set(theme.id, theme);
			}
			for (const rawTheme of settings.themes as unknown[]) {
				const theme = asRecord(rawTheme);
				if (theme && typeof theme.id === "string") {
					// マイグレーション: modeプロパティがない古いテーマは"custom"として扱う
					if (!theme.mode) {
						theme.mode = "custom";
					}
					merged.set(theme.id, theme as unknown as ThemePreset);
				}
			}
			validated.themes = Array.from(merged.values());
		}

		if (typeof settings.activeTheme === "string") {
			validated.activeTheme = settings.activeTheme;
		}

		if (Array.isArray(settings.customFonts)) {
			const customFontsSource = settings.customFonts as unknown[];
			const normalizedFonts = customFontsSource
				.filter((font): font is string => typeof font === "string")
				.map((font: string) => font.trim())
				.filter((font: string) => font.length > 0);
			const mergedFonts = [
				...DEFAULT_V2_SETTINGS.customFonts,
				...normalizedFonts,
			];
			const seen = new Set<string>();
			validated.customFonts = mergedFonts.filter((font: string) => {
				const key = font.toLowerCase();
				if (seen.has(key)) return false;
				seen.add(key);
				return true;
			});
		} else {
			validated.customFonts = [...DEFAULT_V2_SETTINGS.customFonts];
		}
	}

	validated.common.rubySize = normalizeRubySize(validated.common.rubySize);
	validated.common.rubyVerticalGap = normalizeRubyGap(
		validated.common.rubyVerticalGap,
		DEFAULT_V2_SETTINGS.common.rubyVerticalGap
	);
	validated.common.rubyHorizontalGap = normalizeRubyGap(
		validated.common.rubyHorizontalGap,
		DEFAULT_V2_SETTINGS.common.rubyHorizontalGap
	);
	validated.customFonts = Array.isArray(validated.customFonts)
		? [...validated.customFonts]
		: [...DEFAULT_V2_SETTINGS.customFonts];

	return validated;
}

const RUBY_SIZE_MIN = 0.2;
const RUBY_SIZE_MAX = 1.0;
const RUBY_GAP_MIN = -5;
const RUBY_GAP_MAX = 5;
const IME_OFFSET_RELATIVE_RANGE = 1;
const CARET_WIDTH_MIN = 1;
const CARET_WIDTH_MAX = 8;
const MAX_CUSTOM_EMPHASIS_COUNT = 20;
const SOT_TYPEWRITER_OFFSET_RATIO_MIN = -0.4;
const SOT_TYPEWRITER_OFFSET_RATIO_MAX = 0.4;
const SOT_TYPEWRITER_FOLLOW_BAND_RATIO_MIN = 0.05;
const SOT_TYPEWRITER_FOLLOW_BAND_RATIO_MAX = 0.25;
const SOT_TYPEWRITER_HIGHLIGHT_OPACITY_MIN = 0;
const SOT_TYPEWRITER_HIGHLIGHT_OPACITY_MAX = 1;
const SOT_TYPEWRITER_NONFOCUS_OPACITY_MIN = 0.1;
const SOT_TYPEWRITER_NONFOCUS_OPACITY_MAX = 1;
const HEX_COLOR_PATTERN =
	/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function normalizeRubySize(value: unknown): number {
	const num = Number(value);
	if (!Number.isFinite(num)) {
		return DEFAULT_V2_SETTINGS.common.rubySize;
	}
	if (num < RUBY_SIZE_MIN) return RUBY_SIZE_MIN;
	if (num > RUBY_SIZE_MAX) return RUBY_SIZE_MAX;
	return num;
}

function normalizeRubyGap(value: unknown, fallback: number): number {
	const num = Number(value);
	if (!Number.isFinite(num)) {
		return fallback;
	}
	if (num < RUBY_GAP_MIN) return RUBY_GAP_MIN;
	if (num > RUBY_GAP_MAX) return RUBY_GAP_MAX;
	return num;
}

function normalizeImeOffset(
	value: unknown,
	fallback: number,
	relativeRange = IME_OFFSET_RELATIVE_RANGE,
): number {
	const num = Number(value);
	if (!Number.isFinite(num)) {
		return fallback;
	}
	const min = fallback - relativeRange;
	const max = fallback + relativeRange;
	if (num < min) return min;
	if (num > max) return max;
	return num;
}

function normalizeSoTTypewriterOffsetRatio(value: unknown): number {
	const num = Number(value);
	if (!Number.isFinite(num)) {
		return DEFAULT_V2_SETTINGS.wysiwyg.sotTypewriterOffsetRatio ?? 0;
	}
	if (num < SOT_TYPEWRITER_OFFSET_RATIO_MIN) {
		return SOT_TYPEWRITER_OFFSET_RATIO_MIN;
	}
	if (num > SOT_TYPEWRITER_OFFSET_RATIO_MAX) {
		return SOT_TYPEWRITER_OFFSET_RATIO_MAX;
	}
	return num;
}

function normalizeSoTTypewriterFollowBandRatio(value: unknown): number {
	const num = Number(value);
	if (!Number.isFinite(num)) {
		return DEFAULT_V2_SETTINGS.wysiwyg.sotTypewriterFollowBandRatio ?? 0.16;
	}
	if (num < SOT_TYPEWRITER_FOLLOW_BAND_RATIO_MIN) {
		return SOT_TYPEWRITER_FOLLOW_BAND_RATIO_MIN;
	}
	if (num > SOT_TYPEWRITER_FOLLOW_BAND_RATIO_MAX) {
		return SOT_TYPEWRITER_FOLLOW_BAND_RATIO_MAX;
	}
	return num;
}

function normalizeBooleanSetting(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

function normalizeColorSetting(value: unknown, fallback: string): string {
	if (typeof value !== "string") return fallback;
	const trimmed = value.trim();
	return HEX_COLOR_PATTERN.test(trimmed) ? trimmed : fallback;
}

function normalizeSoTTypewriterHighlightOpacity(
	value: unknown,
	fallback: number,
): number {
	const num = Number(value);
	if (!Number.isFinite(num)) {
		return fallback;
	}
	if (num < SOT_TYPEWRITER_HIGHLIGHT_OPACITY_MIN) {
		return SOT_TYPEWRITER_HIGHLIGHT_OPACITY_MIN;
	}
	if (num > SOT_TYPEWRITER_HIGHLIGHT_OPACITY_MAX) {
		return SOT_TYPEWRITER_HIGHLIGHT_OPACITY_MAX;
	}
	return num;
}

function normalizeSoTTypewriterNonFocusOpacity(value: unknown): number {
	const num = Number(value);
	if (!Number.isFinite(num)) {
		return DEFAULT_V2_SETTINGS.wysiwyg.sotTypewriterNonFocusOpacity ?? 0.42;
	}
	if (num < SOT_TYPEWRITER_NONFOCUS_OPACITY_MIN) {
		return SOT_TYPEWRITER_NONFOCUS_OPACITY_MIN;
	}
	if (num > SOT_TYPEWRITER_NONFOCUS_OPACITY_MAX) {
		return SOT_TYPEWRITER_NONFOCUS_OPACITY_MAX;
	}
	return num;
}

function normalizeCustomEmphasisChars(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	const normalized: string[] = [];
	for (const entry of value) {
		if (typeof entry !== "string") continue;
		const trimmed = entry.trim();
		if (!trimmed) continue;
		const firstChar = Array.from(trimmed)[0] ?? "";
		if (!firstChar || seen.has(firstChar)) continue;
		seen.add(firstChar);
		normalized.push(firstChar);
		if (normalized.length >= MAX_CUSTOM_EMPHASIS_COUNT) break;
	}
	return normalized;
}
