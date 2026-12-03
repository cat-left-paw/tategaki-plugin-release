# ページビューア（書籍モード）が写したNyozeのコード

参照元はNyoze（作者の別のアプリ）のmain、固定commit `8cfd2dbd`（2026-11-13）。新執筆モードと同じく、設計書（`docs/tategaki-new-mode-design.md`）§10.2・D3の作者の許諾により、Apache-2.0として利用する。Nyozeのfileは変更していない。写したfileは先頭にSPDX、Copyright、`Origin`、`Local changes`を書いた。元のfileへのimportは残さない。

設計の元は `docs/tategaki-page-viewer-map.md`（地図）と `docs/tategaki-page-viewer-b1-brief.md`（B1の包み）。速さ・欠け・余白の測りは `tests/book-mode/B1A-SPIKE-REPORT.md`（B1a spike）。

| 写し先（`src/preview/book/`） | Nyozeの元path（`src/ui/page-viewer/`以下） | Local changes |
| --- | --- | --- |
| `column-metrics.ts` | `pageViewerColumnMetrics.ts` | `WritingMode`はこのpluginの型。Nyozeの固定の`PAGE_VIEWER_COLUMN_GAP`（40）を`gapForFontSize`に置き換えた（Chromiumが行の端から出す最大0.5emより`G/2`を大きくするため。B1a spike）。`computeFrameInsets`（frameのinset = ページ余白 − `G/2`、負も許す）を足した |
| `page-sequence.ts` | `pageViewerPageSequence.ts` | itemは表紙・flow・章扉の`BookPageItem`。組み終えていないflowは0ページで、その後ろのitemは数えない（ブロックを少しずつ足すため）。`resolveDisplayPageNumbers`（表紙は0、本文は1から、総数は本文だけ）を足した |
| `page-navigation.ts` | `pageViewerPageNavigation.ts`（`resolvePageMoveDirectionForKey`） | Home・Endを足した。横書きの↓↑（次・前）は今の書籍モードのまま残し、→←も足した。縦書きの↑↓はページ送りに使わない。modifier付きのkeyは扱わない。modal・menu・popoverが開いている間と、active leafでないときの判定（`isPageKeyBlocked`）、tap・swipeの判定を足した |
| `heading-jump.ts` | `pageViewerHeadingJump.ts`（`computeHeadingJumpLocalPageIndex`） | rectの差とpitchの割り算だけを残した。見出しは`id`でなく、flowの中の字のoffsetで引く |
| `page-turn-transition.ts` | `pageViewerPageTurnTransition.ts` | Reactなしの素のDOM。timer・`matchMedia`は要素のwindowから（popout）。効果はnone・fade・slide・blurの4つ（Nyozeのzoomを外し、blurを足した）。長さは効果ごとの固定（今の書籍モード: fade 200+200、blur 200+250、slide 350 ms）。CSSにも同じ値を直接書き、stageに変数を付けない（1.5.1 R9）。slideはmaskとoverlayを物理のx軸だけで動かし、stage・frame・flowは動かさない。fade・blurは2段（旧ページを消す→切り替え→新ページを出す） |
| `column-layout.ts` | `usePageViewerColumnLayout.ts` | React hookを素のclassに。flowの大きさ・column・padding・transformは`setCssStyles`でそのままの性質に（測った値だけ。`style`への固定の代入は審査のError。変わった時だけ書く）。CSS変数にしないのは、よその`::highlight()`の`var()`があると変数を変えるたびに本文全部を計算し直すため（1.5.1 R9）。画像の上限の2つの変数は変わった時だけ。observer・rAF・`document.fonts`は要素のwindowから。画像のload・errorはcaptureで聞く。flowのページ数は、組み終えた分だけが分かる |
| `wheel-navigation.ts` | `pageViewerWheelNavigation.ts`、`normalizeWheelDeltaToPixels`と3つの定数（`../utils/editorChapterBoundaryWheelNavigation.ts`） | B2。`WritingMode`はこのpluginの型。deltaModeの正規化は別のmoduleからのimportをやめて写した。規則・しきい値8 px・間150 ms・latchはNyozeのまま |
| `scrubber.ts` | `pageViewerScrubber.ts` | B2。`WritingMode`はこのpluginの型、`pageIndexFromProgressRatio`は`column-metrics.ts`から。`scrubberAriaProps`に、バーが出す文字（表紙は「表紙」、本文は1から）を渡せるようにした。`scrubberLabelText`（バーに出す「X / Y」。`resolveDisplayPageNumbers`の表）を足した |
| `book-scrubber.ts` | `PageViewerWindowRoot.tsx`のscrubber（rail・thumbのpointer・keyの処理と印、`:1510-1665`・`:1836-1885`）と`PageViewerWindowRoot.css`（`:695-800`） | B2。React hookとJSXを素のclassとDOMに。規則はNyozeのまま（クリックは普通のページめくり、ドラッグ中は演出なしで即時、離したら本文へfocus、railのkey）。railの端の「X / Y」の表示は足した。thumbの位置は`--`変数（`setCssProps`）。CSSは`styles.css`の書籍の欄（`tategaki-book-scrubber-*`）へ、色はこのpluginの変数 |

B3（強調の読み方）で写したもの。Nyozeの別のcommit（新執筆モードが写したのと同じ main `0e4e68b3`、2026-10-22）の読み込みの3つのfileで、写し先は`src/preview/book-emphasis.ts`（`book/`の外。`book-markdown.ts`の隣）:

| 写し先 | Nyozeの元path（`src/editor-core/io/`以下） | Local changes |
| --- | --- | --- |
| `../book-emphasis.ts` | `rescueOrphanDelimiters.ts`（token列の救済と、同じ区切りの対の畳み込み）、`fallbackEmphasis.ts`（`INLINE_PATTERN_WITH_EMPHASIS_REGEX`の強調の枝）、`escapedStarMask.ts`（`\*`の目印） | markdown-itのplugin（core ruleを2つ: `text_join`の前に目印、後に救済とfallback）。fallbackの正規表現はルビ・縦中横・highlight・下線の枝を除いた（このviewerのMarkdownの段がそれらを先にHTMLにしている）。インラインHTML（`html_inline`は全部。中身ごと。Markdownの段が作ったルビ・縦中横・ハイライトと、利用者が書いたHTML）は、周りの字の中の1字の目印にして、`**「｜漢字《かんじ》」**です`も救う（Nyozeのルビは同じ字の中で読まれる）。ハイライト（`<mark>`）は中を先に同じ救済にかけてから1字にする（Nyozeが`==…==`の中を再帰で読むのと同じ）。利用者が書いたHTMLを、新執筆モードは文字を区切るatomとして読むので、そのHTMLを含む数行は新執筆モードと違う（`tests/book-mode/B3-REPORT.md`）。目印は`\*`のほかに`\~`も（正規表現が読む区切りの字。新執筆モードは区切りになりうる字を全部守る）。Nyozeの文書nodeでなく、markdown-itのtokenを作る。新執筆モード（`src/wysiwyg/pm-mode/source/inline-reading.ts`）と同じ元から写したので、試験（`tests/playwright/book-emphasis-equivalence.spec.ts`）が各行で強調の字と印を比べる |

試験の元（Nyozeの`tests/e2e/page-viewer-window.spec.ts`の`auditPageViewerFrame`、`tests/e2e/helpers/pageColumnGapProbe.ts`）の写しは `tests/book-mode/b1a/audit.ts`（B1a spike）にある。CSS（frame・flow・両端揃え・VLB1・`break-before`・画像・見出しのorphans/widows）は`PageViewerWindowRoot.css`の`:798-1303`・`:1321-1340`・`:1354-1366`から、`styles.css`の書籍モードの欄へ写した（class名はこのpluginの`tategaki-book-*`）。

Nyozeを元にしない、このpluginのfile: `book-pager.ts`（pager本体）、`flow-builder.ts`（ブロックを少しずつ足す）、`book-position.ts`（読んでいる位置を最初の字で持つ）、B2で足した`anchor-relocate.ts`（前後の字で位置を探し直す・tabの復元のstateの読み書き）、`auto-tcy.ts`（自動の縦中横）、`image-width.ts`（画像の幅）、`render-schedule.ts`（B1ラウンド2）。

## 1.6.0 S3（2026-12-02、審査向けの整理）

上の表の file のうち、1.6.0 S3 で書き換えたもの。動きは変えていない。file の頭の出所の注は変えていない。

| 写し先（`src/preview/book/`） | 元 | Local changes |
| --- | --- | --- |
| `book-scrubber.ts` | 上の表の行 | 1.6.0 S3: scrubber の 4 つの div を Obsidian の窓の helper（`src/shared/dom-helpers.ts` の `windowDomHelpers(doc).createDiv()`）で作る |
| `column-layout.ts` | 上の表の行 | 1.6.0 S3: 窓の型を `typeof window` に（`Window & typeof globalThis` と同じ型。型だけ） |

## 1.6.0 S4（2026-12-03、審査向けの整理）

上で`PageViewerWindowRoot.css`から`styles.css`の書籍モードの欄へ写した CSS のうち、1.6.0 S4 で書き換えたもの（審査が部分的な対応に数える property を減らす。見た目は変えていない）: flow の`hanging-punctuation`はやめた（Chromium は対応していない）。flow の`column-width`・`column-gap`の初期値はやめた（`column-layout.ts`が大きさを測る前に必ず inline で書く）。見せていない frame を隠すのは`clip-path: inset(50%)`から`clip: rect(0 0 0 0)`にした（frame は`position: absolute`で、`clip`も子へ引き継がれない。1.5.1 R10 の理由のまま）。
