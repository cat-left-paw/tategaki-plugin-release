export type Locale = "ja" | "en";

const jaDict = {
	"common.cancel": "キャンセル",
	"common.ok": "OK",
	"common.open": "開く",
	"common.move": "移動",
	"common.save": "保存",
	"common.cut": "切り取り",
	"common.copy": "コピー",
	"common.paste": "貼り付け",
	"common.selectAll": "すべて選択",
	"common.delete": "削除",
	"common.confirmation": "確認",
	"common.displaySettings": "表示設定",
	"common.close": "閉じる",
	"common.loading": "読み込み中…",

	"command.openView": "縦書きビューを開く",
	"command.listMoveUp": "旧執筆モード: リスト項目を上へ移動",
	"command.listMoveDown": "旧執筆モード: リスト項目を下へ移動",
	"command.headingFoldToggle": "見出しの折りたたみを切り替え（執筆モード）",
	"command.headingFoldAll": "すべての見出しを折りたたむ（執筆モード）",
	"command.headingUnfoldAll": "すべての見出しを展開（執筆モード）",
	"toolbar.writingMode.toggle": "書字方向切り替え",
	"toolbar.writingMode.toHorizontal": "横書きに切り替え",
	"toolbar.writingMode.toVertical": "縦書きに切り替え",
	"toolbar.fileSwitch": "ファイル切替",
	"toolbar.readingMode.enter": "ページビューアへ移動",
	"toolbar.readingMode.exit": "ページビューアを終了",
	"toolbar.undo": "元に戻す",
	"toolbar.redo": "やり直す",
	"toolbar.bold": "太字",
	"toolbar.italic": "斜体",
	"toolbar.strikethrough": "取り消し線",
	"toolbar.underline": "下線",
	"toolbar.highlight": "ハイライト",
	"toolbar.inlineCode": "インラインコード",
	"toolbar.heading": "見出し",
	"toolbar.heading.level": "見出し{level}",
	"toolbar.heading.clear": "見出しを解除",
	"toolbar.bulletList": "箇条書き",
	"toolbar.taskList": "チェックリスト",
	"toolbar.orderedList": "番号付きリスト",
	"toolbar.blockquote": "引用",
	"toolbar.codeBlock": "コードブロック",
	"toolbar.linkInsert": "リンク",
	"toolbar.rubyInsert": "ルビ",
	"toolbar.tcyInsert": "縦中横",
	"toolbar.tcyClear": "縦中横解除",
	"toolbar.horizontalRule": "区切り線",
	"toolbar.clearFormatting": "書式をクリア",
	"toolbar.ruby.toggle": "ルビ表示のオン/オフ",
	"toolbar.ruby.enable": "ルビ表示をオンにする",
	"toolbar.ruby.disable": "ルビ表示をオフにする",
	"toolbar.display": "ツールバーの表示",
	"toolbar.display.always": "常に表示",
	"toolbar.display.autoHide": "自動で隠す",
	"toolbar.display.wrap": "折り返して表示",
	"toolbar.display.singleRow": "1 行にしてスクロール",
	"toolbar.typewriter.menu": "タイプライターモード",
	"toolbar.typewriter.scroll": "Typewriter scroll",
	"toolbar.typewriter.blockHighlight": "編集ブロックのハイライト",
	"toolbar.typewriter.currentLineHighlight": "現在行のハイライト",
	"toolbar.typewriter.nonFocusDim": "編集ブロック以外を薄くする",
	"toolbar.plainText.toggle": "全文プレーン表示",
	"toolbar.plainText.enable": "全文プレーン表示をオンにする",
	"toolbar.plainText.disable": "全文プレーン表示をオフにする",
	"toolbar.source.toggle": "段落プレーン編集",
	"toolbar.source.enable": "段落プレーン編集",
	"toolbar.source.disable": "段落プレーン編集を終える",
	"toolbar.outline": "アウトライン",
	"toolbar.reading.returnTo": "{view}へ戻る",
	"reading.returnLabel.sot": "旧執筆モード",
	"reading.returnLabel.pm": "執筆モード",
	"view.reading.display": "ページビューア",
	"view.reading.scrubber.label": "読書位置",
	"view.reading.scrubber.cover": "表紙",
	"badge.pairedMarkdown.short": "縦",
	"badge.pairedMarkdown.title": "Tategaki編集中",
	"badge.legacyTab.title": "Tategaki 旧執筆モード",
	"outline.title": "アウトライン",
	"outline.empty": "見出しがありません",
	"outline.untitledHeading": "（無題）",
	"pm.outline.fold": "一覧でこの見出しの下を隠す",
	"pm.outline.unfold": "一覧でこの見出しの下を出す",
	"pm.outline.manuscriptFolded": "原稿で折りたたんでいます",
	"pm.outline.opening": "冒頭を表示",
	"pm.outline.jumpBlocked": "執筆モード: アウトラインの見出しへは移動しませんでした（{reason}）。",
	"heading.toggle.expand": "見出しを展開",
	"heading.toggle.collapse": "見出しを折りたたむ",
	"task.checked": "完了",
	"task.unchecked": "未完了",

	"plugin.syncBackupTrash.title": "同期バックアップをゴミ箱へ移動",
	"plugin.syncBackupTrash.message":
		"同期バックアップをゴミ箱へ移動しますか？\n\n移動すると、バックアップからの復元はできなくなります。",
	"plugin.syncBackupTrash.confirm": "移動する",
	"plugin.notice.syncBackup.none": "同期バックアップは見つかりませんでした。",
	"plugin.notice.syncBackup.movedSystem":
		"同期バックアップをゴミ箱へ移動しました。",
	"plugin.notice.syncBackup.movedDotTrash":
		"同期バックアップを .trash に移動しました。",
	"plugin.notice.syncBackup.moveFailed":
		"同期バックアップの移動に失敗しました。",

	"settings.section.main": "一般",
	// 1.5.0 A4 (D-A4-6): 「旧執筆モード」の節（設定画面の最後のほう）。執筆モードは設定で入れ切りしない（環境が許す限り使える）
	"settings.section.legacyWritingMode": "旧執筆モード",
	"settings.legacyWritingMode.name": "旧執筆モードを使う",
	"settings.legacyWritingMode.desc": "これまでの執筆・参照モードです。執筆モードで足りないときにお使いください。ゆくゆくなくなる予定です。",
	"settings.legacyWritingMode.forced": "この環境では執筆モードを使えないため、設定に関係なく旧執筆モードを使います。理由: ",
	"pm.settings.preeditDisplay.name": "執筆モード: 変換中の表示",
	"pm.settings.preeditDisplay.desc": "変換中の字を、本文の中に場所を取って表示する（後ろの本文が押し出される）か、本文の上に重ねて表示するかを選びます。変換を始めるときに読むので、変えた設定は次の変換から効きます。範囲を選んだまま始める変換は、いつも重ねて表示します。",
	"pm.settings.preeditDisplay.inline": "押し出す（既定）",
	"pm.settings.preeditDisplay.overlay": "重ねる",
	"toolbar.disabledReason": "{title}（{reason}）",
	"pm.command.disabled.composing": "変換中は使えません",
	"pm.command.disabled.committing": "確定の処理中は使えません",
	"pm.command.disabled.retained": "書き込めなかった字が残っているため使えません",
	"pm.command.disabled.readOnly": "元のノートが書き込めない状態のため使えません",
	"pm.command.disabled.noNote": "ノートが開いていないため使えません",
	"pm.command.disabled.inline.no-selection": "選択がないため使えません",
	"pm.command.disabled.inline.multi-line": "2行以上にまたがる選択には使えません",
	"pm.command.disabled.inline.not-text": "コードブロック・区切り線・数式・frontmatterの中には使えません",
	"pm.command.disabled.inline.has-atom": "数式・画像などを含む選択には使えません",
	"pm.command.disabled.inline.backtick": "選択に ` を含むためインラインコードにできません",
	"pm.command.disabled.inline.plain-text": "プレーンテキスト表示の間は使えません",
	"pm.command.disabled.inline.html": "HTMLのブロックの中には使えません",
	"pm.command.disabled.inline.splits": "選択の端がコメント・リンク・タグ・URL・HTML・表の区切りの途中にあるため使えません",
	"pm.command.disabled.inline.partial-box": "ルビの親文字・縦中横の一部だけを選んでいるため使えません",
	"pm.command.disabled.inline.ruby-off": "ルビ表示がオフの間は使えません",
	"pm.command.disabled.inline.has-ruby": "ルビを含む選択には使えません",
	"pm.command.disabled.inline.in-code": "インラインコードの中には使えません",
	"pm.command.disabled.inline.blank": "空白だけの選択には使えません",
	"pm.command.disabled.inline.in-link": "リンクの中・リンクを含む選択には使えません",
	"pm.command.disabled.inline.has-tcy": "縦中横を含む選択には使えません",
	"pm.command.disabled.inline.split-char": "1つの字（濁点などの結合文字・異体字）の途中を選んでいるため使えません",
	"pm.command.disabled.block.frontmatter": "frontmatterの行には使えません",
	"pm.command.disabled.block.part": "コールアウト・表・数式・定義リスト・画像などの行には使えません",
	"pm.command.disabled.block.folded": "折りたたんだ節の隠れた行には使えません",
	"pm.command.disabled.block.rule": "水平線の行には使えません",
	"pm.command.disabled.block.definition": "脚注・リンクの定義の行には使えません",
	"pm.command.disabled.block.html": "HTMLのブロックの行には使えません",
	"pm.command.disabled.block.code": "コードブロックの行には使えません",
	"pm.command.disabled.block.quote-list": "引用の中のリストは、執筆モードではまだ表示できません",
	"pm.command.disabled.block.code-partial": "コードブロックの一部だけを含む選択には使えません",
	"pm.command.disabled.block.plain-text": "プレーンテキスト表示の間は使えません",
	"pm.notice.block": "執筆モード: ここには{command}を適用できません（{reason}）。",
	"pm.notice.format.reason.busy": "変換中か、書き込めなかった字が残っているため",
	"pm.notice.format.add": "執筆モード: ここには{format}を付けられません（{reason}）。",
	"pm.notice.format.remove": "執筆モード: ここでは{format}を外せません（{reason}）。",
	"pm.notice.format.reason.structure": "記法が成り立たないため",
	"pm.notice.format.reason.inside-inline": "Rubyの親文字・縦中横の一部だけを選んでいるため",
	"pm.notice.format.reason.partial-ruby": "Rubyの一部だけを選んでいるため",
	"pm.notice.format.reason.location": "ここには書けないため",
	"pm.notice.format.reason.setext": "すぐ下の --- や === と合わせて、Markdownでは見出しに読まれるため",
	"pm.notice.format.reason.html-start": "HTMLのブロックが始まり、続く行がHTMLとして読まれるため",
	"pm.notice.format.reason.callout-join": "すぐ下のコールアウトが上の引用とつながり、コールアウトでなくなるため",
	"pm.notice.unavailable": "この環境では執筆モードを使えないため、旧執筆モードで開きます: ",
	"pm.notice.cmMissing": "Markdownの編集画面を取得できません。設定の「旧執筆モードを使う」を ON にして、旧執筆モードを使ってください。",
	"pm.notice.pairClosed": "対応するMarkdownが閉じたか別の文書に変わったため、執筆モードを閉じました。",
	"pm.notice.keyBlocked": "執筆モード: 編集しませんでした（{reason}）。",
	"pm.notice.deleted": "執筆モード: {parts}元に戻すには Ctrl/Cmd+Z。",
	"pm.notice.deleted.folded": "折りたたんだ節の中身（{n}行）も一緒に消しました。",
	"pm.notice.deleted.silent": "表示されない記法（{n}個）も一緒に消しました。",
	"pm.notice.key.inside-inline": "Ruby・縦中横の途中では改行できないため",
	"pm.notice.inputRetained": "執筆モード: 書き込みませんでした（{reason}）。入力欄の文字はBackspaceで消すか、コピーして使ってください。",
	"pm.notice.inputBlocked": "執筆モード: ここには打てません（{reason}）。",
	"pm.notice.inputBlockedComposition": "執筆モード: ここで確定しても書き込みません（{reason}）。確定した字は入力欄に残ります。",
	"pm.notice.inputMismatch": "書き込みが計画と違う形で本文に入ったため、執筆モードの書き込みを止めました。Markdownの編集画面で本文を確かめてください（Undoで戻せます）。執筆モードを開き直すと再開します。",
	"pm.notice.input.stale": "本文が変わったため",
	"pm.notice.input.newline-in-payload": "改行を含むため",
	"pm.notice.input.dispatch-rejected": "ほかの処理が書き込みを変えたため",
	"pm.notice.input.structure": "表示の形を保てないため",
	"pm.notice.input.partial-ruby": "Rubyの一部だけを選んでいるため",
	"pm.notice.input.inside-inline": "Rubyの親文字・縦中横の中には書けない字を含むため",
	"pm.notice.input.location": "ここには書けないため",
	"pm.notice.input.setext": "見出しに読まれるため",
	"pm.notice.input.html-start": "HTMLのブロックが始まるため",
	"pm.notice.input.callout-join": "コールアウトがつながるため",
	"pm.notice.input.reading-view": "Markdownの編集画面が閲覧表示のため",
	"pm.notice.input.out-of-scope": "この文書には書き込みません（Markdownのnoteでないか、この環境では範囲の見せ方が書き込みに向かないため）",
	"pm.notice.input.stopped": "書き込みを止めています。執筆モードを開き直すと再開します",
	"pm.notice.input.keyless-range": "範囲の上では、打鍵で始まっていない変換は書かないため",
	"pm.notice.input.keyless-after-input": "再変換と思われる変換は書かないため",
	"pm.notice.clipboard.composing": "変換中のため",
	"pm.notice.clipboard.retained": "書き込めなかった字が入力欄に残っているため",
	"pm.notice.leaveBlocked.composing": "執筆モード: 変換中のため、何もしませんでした。変換を終えてから、もう一度行ってください。",
	"pm.notice.leaveBlocked.retained": "執筆モード: 書き込めなかった字が入力欄に残っているため、何もしませんでした。字をBackspaceで消すか、コピーしてから、もう一度行ってください。",
	"pm.notice.lostText": "執筆モードを閉じました。入力欄にあった字は本文に書き込まれていません（クリップボードにも書いていません）: 「{text}」",
	"pm.notice.plainEdit.targetChanged": "執筆モード: ノートがほかの所で変わったので、段落プレーン編集の字は書き込みませんでした。欄の字は残してあります（コピーできます）。もう一度閉じると捨てます。",
	"pm.notice.plainEdit.discarded": "執筆モード: 書き込まなかった段落プレーン編集の字を捨てました（クリップボードにも書いていません）: 「{text}」",
	"pm.notice.plainEdit.leaveBlocked": "執筆モード: 段落プレーン編集の字を書き込めなかったので、何もしませんでした。",
	"pm.notice.plainEdit.unavailable.plain-text-view": "執筆モード: 全文プレーン表示では、段落プレーン編集は使えません。",
	"pm.notice.plainEdit.unavailable.busy": "執筆モード: 変換中か、書き込めなかった字が残っているため、段落プレーン編集を始めませんでした。",
	"pm.notice.plainEdit.unavailable.read-only": "執筆モード: このノートは書き込めないため、段落プレーン編集は使えません。",
	"pm.notice.plainEdit.unavailable.no-block": "執筆モード: ここでは段落プレーン編集を始められません（折りたたまれた行の中など）。",
	"pm.command.disabled.plainEdit": "段落プレーン編集中は使えません",
	"command.paragraphPlainEdit": "段落プレーン編集の切り替え",
	"pm.command.discardComposition": "執筆モード: 終わらない変換を捨てる",
	"pm.command.recordInput": "Tategaki（開発用）: 執筆モードの入力の記録（M2-4）の開始・終了",
	"pm.record.label": "記録のラベル（例: mac-standard）",
	"pm.record.start": "記録を開始",
	"pm.record.cancel": "キャンセル",
	"pm.record.started": "執筆モードの入力の記録を始めました。終わったら同じcommandを実行してください。",
	"pm.record.saved": "入力の記録を保存しました:",
	"pm.record.limit": "上限に達したため記録を停止",
	"pm.record.failed": "入力の記録を保存できませんでした:",
	"pm.notice.discardCompositionRetained": "執筆モード: 変換を捨てませんでした（変換の開始時に入力欄へ保持した文字があるため）。",
	"pm.notice.discardCompositionFirst": "執筆モード: 変換中です。同じ変換が終わらない場合は、もう一度このコマンドを実行すると、捨てるかを確認します。",
	"pm.recovery.title": "終わらない変換を捨てますか？",
	"pm.recovery.message": "変換中の文字を捨てます。本文には書き込みません。",
	"pm.recovery.cancel": "キャンセル",
	"pm.recovery.discard": "変換を捨てる",
	"pm.notice.discardHint": "変換が終わらないときは「変換を捨てる」を押してください。",
	"pm.input.label": "執筆モードの入力欄",
	"settings.showModeDialog.name": "ビュー起動時にモード選択を表示",
	"settings.showModeDialog.desc":
		"縦書きビューを開くときに、表示モードを選ぶダイアログを表示します",
	"settings.toolbarSingleRow.name": "ツールバーを 1 行にする（入りきらないボタンは横にスクロール）",
	"settings.toolbarSingleRow.desc":
		"ON のとき、ツールバーは折り返さず 1 行になり、入りきらないボタンは横にスクロールして使います（ツールバーの上で縦のホイールを回しても横に動きます）。ツールバーの右端のボタンからも切り替えられます。",
	"settings.autoHideToolbar.name": "ツールバーを自動で隠す",
	"settings.autoHideToolbar.desc":
		"ON のとき、本文を打ち始める・本文をクリックすると、本文の編集のボタンの行が見えなくなります（場所はそのままなので、本文の位置は動きません）。ボタンの行のあった所へポインタを動かすか、ヘッダーのボタンから Tab キーでボタンの行へ移動すると、また出ます。ヘッダーのボタンは隠れません。ツールバーの右端のボタンからも切り替えられます。",
	"settings.statusBarOverlap.name": "ステータスバーとの重なり",
	"settings.statusBarOverlap.desc":
		"Obsidianのステータスバー（右下）が縦書きビューのスクロールバーに重なるときの扱いです。「半透明」は、重なっている間ステータスバーを半透明にし、スクロールバーの上にポインタが来たときだけ下のスクロールバーを操作できるようにします。「隠す」は、縦書きビューがアクティブな間ステータスバーを隠します",
	"settings.statusBarOverlap.translucent": "半透明にしてスクロールバーを操作できるようにする",
	"settings.statusBarOverlap.hide": "縦書きビューがアクティブな間は隠す",
	"settings.statusBarOverlap.off": "何もしない（Obsidianのまま）",
	"settings.typewriter.section": "タイプライターモード",
	"settings.value.enabled": "有効",
	"settings.value.disabled": "無効",
	"settings.sotTypewriterMode.name": "タイプライタースクロール",
	"settings.sotTypewriterMode.desc":
		"キャレットを追従帯の範囲に保つようスクロールを追従させます。ビジュアルフォーカス（編集ブロック / 現在行 / 編集ブロック以外を薄くする）はこの設定に依存せず個別に切り替えられます",
	"settings.sotTypewriterOffsetRatio.name": "追従位置",
	"settings.sotTypewriterOffsetRatio.desc":
		"画面中央からの相対位置です。正の値ほど進行方向へ寄ります",
	"settings.sotTypewriterFollowBandRatio.name": "追従帯の幅",
	"settings.sotTypewriterFollowBandRatio.desc":
		"追従帯の幅です。この範囲内では追加スクロールしません",
	"settings.sotTypewriterVisualFocus.section": "ビジュアルフォーカス",
	"settings.sotTypewriterBlockHighlightEnabled.name":
		"編集ブロックのハイライト",
	"settings.sotTypewriterBlockHighlightEnabled.desc":
		"現在の編集ブロックに背景ハイライトを表示します",
	"settings.sotTypewriterCurrentLineHighlightEnabled.name":
		"現在行のハイライト",
	"settings.sotTypewriterCurrentLineHighlightEnabled.desc":
		"キャレットがある現在行を強調表示します",
	"settings.sotTypewriterNonFocusDimEnabled.name":
		"編集ブロック以外を薄くする",
	"settings.sotTypewriterNonFocusDimEnabled.desc":
		"現在の編集ブロック以外を opacity で減光します",
	"settings.sotTypewriterBlockHighlightColor.name":
		"編集ブロック色",
	"settings.sotTypewriterBlockHighlightOpacity.name":
		"編集ブロック透明度",
	"settings.sotTypewriterBlockHighlightOpacity.desc":
		"編集ブロックのハイライトの濃さです",
	"settings.sotTypewriterCurrentLineHighlightColor.name":
		"現在行色",
	"settings.sotTypewriterCurrentLineHighlightOpacity.name":
		"現在行透明度",
	"settings.sotTypewriterCurrentLineHighlightOpacity.desc":
		"現在行のハイライトの濃さです",
	"settings.sotTypewriterNonFocusOpacity.name":
		"非フォーカス透明度",
	"settings.sotTypewriterNonFocusOpacity.desc":
		"非フォーカス段落/ブロックの透明度です",
	"settings.sotTypewriter.unavailable.sourceMode":
		"段落プレーン編集中はタイプライター機能が一時的に利用できません。通常の表示に戻ると、保存されている設定がそのまま復帰します",
	"settings.sotTypewriter.unavailable.plainTextView":
		"プレーンテキスト表示中はタイプライター機能が一時的に利用できません。プレーンテキスト表示を解除すると、保存されている設定がそのまま復帰します",
	"settings.sotTypewriter.unavailable.plainEdit":
		"段落プレーン編集中はタイプライター機能が一時的に利用できません。プレーン編集を抜けると、保存されている設定がそのまま復帰します",
	"settings.syncBackupMove.name": "互換モードの古いバックアップをゴミ箱へ移す",
	"settings.syncBackupMove.desc":
		"互換モード（1.4.0 で廃止）が同期の安全策として作っていたバックアップを、ゴミ箱へ移します（復元できなくなるので注意）",
	"settings.releasePage": "リリースページ",
	"settings.section.writingModeKeys": "執筆モードのキー操作",
	"settings.writingModeKeys.intro": "これらのキーは執筆モードに組み込まれていて、Obsidian のホットキーの設定には出ません。",
	"settings.writingModeKeys.listMove.name": "リスト項目を移動",
	"settings.writingModeKeys.listMove.keys": "{mod} + 方向キー（縦書きは → で前へ・← で後ろへ、横書きは ↑ で上へ・↓ で下へ）",
	"settings.writingModeKeys.listIndent.name": "リストの字下げ・字上げ",
	"settings.writingModeKeys.listIndent.keys": "Tab（字下げ）/ Shift + Tab（字上げ）",
	"settings.writingModeKeys.linkOpen.name": "リンクを開く",
	"settings.writingModeKeys.linkOpen.keys": "{mod} + クリック（新しいタブ）/ {mod} + {alt} + クリック（分割）/ {mod} + {alt} + Shift + クリック（新しいウィンドウ）",
	"settings.writingModeKeys.plainEditClose.name": "段落プレーン編集の欄を閉じる",
	"settings.writingModeKeys.plainEditClose.keys": "Esc",
	"settings.writingModeKeys.rangeClose.name": "範囲選択を解除",
	"settings.writingModeKeys.rangeClose.keys": "Esc",
	"settings.support.funding": "開発を支援する（Buy Me a Coffee）",
	"settings.releasePage.name": "リリースノート",
	"settings.support.bugReport.name": "不具合報告",
	"settings.support.bugReport.desc": "不具合報告のフォームを開きます",
	"settings.support.bugReport.button": "不具合を報告",
	"settings.support.feedback.name": "フィードバック",
	"settings.support.feedback.desc": "感想・要望のフォームを開きます",
	"settings.support.feedback.button": "フィードバックを送る",
	"settings.notice.linkOpenFailed": "リンクを開けませんでした。",
	"settings.section.support": "サポート",
	"settings.supportDonation.name": "サポート（寄付）",
	"settings.supportDonation.desc":
		"このプラグインを気に入っていただけたらサポートをしていただくと幸いです（任意）",
	"settings.theme.preset.default.name": "デフォルト",
	"settings.theme.preset.default.desc": "標準的な縦書きテーマ",
	"settings.theme.preset.ashberryLight.name": "アッシュベリー（ライト）",
	"settings.theme.preset.ashberryLight.desc":
		"淡いアッシュベリー調の明るいテーマ（丸ゴシック）",
	"settings.theme.preset.ashberryDark.name": "アッシュベリー（ダーク）",
	"settings.theme.preset.ashberryDark.desc":
		"アッシュベリー調の落ち着いたダークテーマ（丸ゴシック）",
	"settings.theme.preset.dustyNavy.name": "ダスティネイビー",
	"settings.theme.preset.dustyNavy.desc":
		"くすんだダークブルーの落ち着いたテーマ（明朝）",
	"settings.theme.preset.dark.name": "ダーク",
	"settings.theme.preset.dark.desc": "ダークモード縦書きテーマ",
	"settings.theme.preset.paperLike.name": "紙風",
	"settings.theme.preset.paperLike.desc": "紙のような温かみのあるテーマ",
	"settings.theme.preset.kinari.name": "生成り",
	"settings.theme.preset.kinari.desc": "生成りの紙の色（色だけ）",
	"settings.theme.preset.haiSeiji.name": "灰青磁",
	"settings.theme.preset.haiSeiji.desc": "灰みの青磁の色（色だけ）",
	"settings.theme.preset.haiMihanada.name": "灰水縹",
	"settings.theme.preset.haiMihanada.desc": "灰みの水縹の色（色だけ）",
	"settings.theme.preset.fujiNezu.name": "藤鼠",
	"settings.theme.preset.fujiNezu.desc": "紫がかった鼠色（色だけ）",
	"settings.theme.preset.sumi.name": "墨",
	"settings.theme.preset.sumi.desc": "墨の暗い色（色だけ）",
	"settings.theme.preset.ai.name": "藍",
	"settings.theme.preset.ai.desc": "藍の暗い色（色だけ）",
	"settings.theme.preset.koke.name": "苔",
	"settings.theme.preset.koke.desc": "暗い灰緑（色だけ）",
	"settings.theme.preset.hatoba.name": "鳩羽",
	"settings.theme.preset.hatoba.desc": "暗い紫灰（色だけ）",
	"settings.theme.deleteTitle": "テーマの削除",
	"settings.theme.deleteMessage":
		"テーマ「{themeName}」を削除しますか？この操作は元に戻せません。",
	"settings.theme.usage.name": "テーマの使用方法",
	"settings.theme.usage.desc":
		"設定パネルで見た目を調整した後、「現在の設定をテーマとして保存」ボタンから新しいテーマとして保存できます。保存されたテーマはここで管理できます。",
	"theme.userCreatedDescription": "ユーザー作成テーマ",
	"settings.theme.typography.name": "テーマを切り替えたときに、書体も切り替える",
	"settings.theme.typography.desc":
		"OFF のときは、テーマを切り替えても色だけが変わり、フォント・文字サイズ・行間・文字間・ルビ・見出しの書体と配置は今の設定のまま残ります。",
	"settings.theme.applyTypography": "書体を適用",
	"settings.theme.applyTypography.desc":
		"選んでいるテーマの書体（フォント・文字サイズ・行間・文字間・ルビ・見出しの書体と配置）だけを、今の設定へ適用します。色は変わりません。",
	"settings.theme.applyTypography.colorsOnly": "このテーマは色だけです",
	"settings.theme.applyTypography.obsidianBase":
		"アプリテーマには保存された書体がありません。",
	"settings.font.obsidianBody": "Obsidian の本文フォントに合わせる（今は {font}）",
	"settings.font.obsidianBody.plain": "Obsidian の本文フォントに合わせる",
	"settings.font.obsidianHeading": "Obsidian の見出しフォントに合わせる",

	"modal.viewMode.title": "縦書きビューを開く",
	"modal.viewMode.prompt": "表示モードを選択してください。",
	"modal.viewMode.pm.title": "執筆モード",
	"modal.viewMode.pm.desc":
		"縦書きの画面のまま、文字を入力して編集します。開いたノートへ直接書き込みます。",
	"modal.viewMode.edit.title": "旧執筆モード",
	"modal.viewMode.edit.desc":
		"旧執筆モードで編集・参照を行います。",
	"modal.viewMode.reading.title": "ページビューア",
	"modal.viewMode.reading.desc":
		"縦書き読書モードで、ページめくりスタイルで閲覧します。",
	"modal.viewMode.placement.right": "右側に開く",
	"modal.viewMode.placement.tab": "隣のタブに開く",
	"modal.viewMode.placement.window": "新規ウィンドウで開く",

	"modal.viewAlreadyOpen.title": "縦書きビューは既に開かれています",
	"modal.viewAlreadyOpen.desc":
		"既に縦書きビューが開かれています。新しいビューを開くには、既存のビューを閉じてください。",


	"modal.settingsPanel.title": "表示設定",
	"modal.settingsPanel.pluginSettingsHint":
		"起動方法や一般項目はプラグイン設定から変更できます。",
	"modal.settingsPanel.openPluginSettings": "プラグイン設定を開く",
	"settings.headingFontScale": "見出しの文字サイズ",
	"settings.headingFontScale.desc": "見出しの大きさに掛ける割合です。100% で今までと同じ大きさです。執筆モード・旧執筆モード・ページビューアに効きます。",
	"settings.headingMarginAfter": "見出し後マージン",
	"settings.headingMarginAfter.desc": "見出しの後（縦書き：左側、横書き：下側）のマージン（em）",
	"settings.headingDividerLevels": "見出し区切り線",
	"settings.headingDividerLevels.desc": "区切り線を表示する見出しレベルを選択",
	"settings.headingAlign": "見出しの位置",
	"settings.headingAlign.desc": "見出しテキストの配置位置",
	"settings.headingAlign.start.vertical": "上",
	"settings.headingAlign.center.vertical": "中央",
	"settings.headingAlign.end.vertical": "下",
	"settings.headingAlign.start.horizontal": "左",
	"settings.headingAlign.center.horizontal": "中央",
	"settings.headingAlign.end.horizontal": "右",
	"modal.newNote.title": "新規ノートを作成",
	"modal.newNote.desc": "ファイル名を入力してください（.md は省略可）",
	"modal.newNote.destination": "作成先: {folder}",
	"modal.newNote.placeholder": "新規ノート名",
	"modal.newNote.create": "作成",
	"modal.fileSwitch.placeholder": "切り替えるファイルを選択",
	"modal.fileSwitch.createNew": "新規ノートを作成",
	"modal.linkInput.title": "リンクの挿入",
	"modal.linkInput.urlLabel": "URL",
	"modal.linkInput.textLabel": "リンクテキスト",
	"modal.linkInput.textPlaceholder": "リンクのテキスト",
	"modal.linkInput.insert": "挿入",
	"modal.rubyInput.title": "ルビの挿入",
	"modal.rubyInput.targetLabel": "対象テキスト:",
	"modal.rubyInput.rubyLabel": "ルビ:",
	"modal.rubyInput.rubyPlaceholder": "ふりがな",
	"modal.rubyInput.emphasisLabel": "傍点:",
	"modal.rubyInput.emphasisNone": "使用しない",
	"modal.rubyInput.customPlaceholder": "傍点用文字を1文字入力",
	"modal.rubyInput.customAdd": "登録",
	"modal.rubyInput.customRemove": "選択を削除",
	"modal.rubyInput.customInvalid":
		"傍点として登録する1文字を入力してください。",
	"modal.rubyInput.customRemoveNotFound":
		"削除する登録傍点を選択してください。",
	"modal.rubyInput.customRemoveDefault":
		"標準候補は削除できません。",
	"modal.rubyInput.customRemoved": "登録傍点を削除しました。",
	"modal.rubyInput.emphasisNote":
		"※ 傍点文字（﹅/﹆/⚬など）はフォント・OSにより見え方が変わる場合があります。",
	"modal.rubyInput.insert": "挿入",



	"link.defaultText": "リンクテキスト",
	"widget.math.parseFailed": "数式ブロックの解析に失敗しました。",
	"widget.math.rendering": "数式をレンダリング中…",
	"widget.math.rangeInvalid": "数式ブロック範囲が不正です。",
	"widget.math.renderFailed": "数式のレンダリングに失敗しました。",
	"widget.callout.parseFailed": "コールアウトの解析に失敗しました。",
	"widget.callout.rendering": "コールアウトをレンダリング中…",
	"widget.callout.renderFailed": "コールアウトのレンダリングに失敗しました。",
	"widget.table.parseFailed": "テーブルの解析に失敗しました。",
	"widget.table.rendering": "テーブルをレンダリング中…",
	"widget.table.renderFailed": "テーブルのレンダリングに失敗しました。",
	"widget.deflist.parseFailed": "定義リストの解析に失敗しました。",
	"widget.deflist.rendering": "定義リストをレンダリング中…",
	"widget.deflist.renderFailed": "定義リストのレンダリングに失敗しました。",
	"widget.embed.loading": "埋め込みを読み込み中…",
	"widget.embed.empty": "埋め込み先が空です。",
	"widget.embed.invalidFormat": "埋め込みの形式が不正です: {target}",
	"widget.embed.notFound": "埋め込み先が見つかりません: {linkpath}",
	"widget.embed.headingNotFound": "見出しが見つかりません: {heading}",
	"widget.embed.blockNotFound": "ブロックが見つかりません: {blockId}",
	"widget.embed.renderFailed": "埋め込みのレンダリングに失敗しました。",
	"notice.compatMode.retired":
		"互換モードは 1.4.0 で廃止しました。執筆モードで開きます。",
	"notice.writingModeDefault":
		"1.5.0 から、執筆モード（これまでの新執筆モード）が既定になりました。これまでの執筆・参照モードは「旧執筆モード」として、設定の「旧執筆モードを使う」から使えます。",
	"notice.writingMode.toggleFailed": "書字方向の切り替えに失敗しました。",
	"notice.targetFileNotFound": "対象ファイルが見つかりません。",
	"notice.targetFileNotFoundAlt": "対象のファイルが見つかりません。",
	"notice.switchableFilesNotFound": "切り替え可能なファイルが見つかりません。",
	"notice.fileNameRequired": "ファイル名を入力してください。",
	"notice.openExistingNote": "既存ノートを開きます。",
	"notice.createFolderFailed": "フォルダの作成に失敗しました。",
	"notice.invalidFolderName": "フォルダ名が不正です。",
	"notice.createNoteFailed": "新規ノートの作成に失敗しました。",
	"notice.fileAlreadyDisplayed": "既に表示中のファイルです。",
	"notice.markdownViewMissingClose":
		"Markdown ビューが見つからないため閉じます。",
	"notice.markdownViewMissingExecute":
		"Markdown ビューが見つからないため実行できません。",
	"notice.markdownPairMissingSwitch":
		"ペアの Markdown ビューが見つからないため切り替えできません。",
	"notice.sotReadingViewInputRetained": "書き込みませんでした（Markdownの編集画面が閲覧表示のため）。入力欄の文は残しています。",
	"notice.sotPlainTargetChangedRetained": "本文が外で変わったため、書き込みませんでした。入力欄の文は残しています。必要ならコピーしてから入力欄を閉じてください。",
	"notice.sotPlainTargetChanged": "本文が外で変わったため、書き込みませんでした。",
	"notice.sotPlainTargetChangedClosed": "本文が外で変わったため、入力欄の文を書かずに閉じました。入力は保存されていません。",
	"notice.sotEditingModeFailed": "Markdownの画面を編集の表示に切り替えられなかったため、開けませんでした。",
	"notice.sotReadingViewWriteBlocked": "書き込みませんでした（Markdownの編集画面が閲覧表示のため）。入力は保存されていません。",
	"notice.fileSwitchFailed": "ファイル切り替えに失敗しました。",
	"notice.markdownPairMismatchClose":
		"ペアの Markdown ビューが対象ファイルと一致しないため閉じます。",
	"notice.ruby.enabled": "ルビ表示をオンにしました。",
	"notice.ruby.disabled": "ルビ表示をオフにしました。",
	"notice.ruby.toggleFailed": "ルビ表示の切り替えに失敗しました。",
	"notice.ruby.singleLineOnly": "ルビは1行内の選択のみ対応しています。",
	"notice.customEmphasis.saveFailed": "傍点候補の保存に失敗しました。",
	"notice.bookMode.opened": "ページビューアを開きました。",
	"notice.bookMode.closed": "ページビューアを閉じました。",
	"notice.outline.openFailed": "アウトラインを開けませんでした。",
	"notice.sourceEdit.unavailableInPlainText":
		"全文プレーン表示中は段落プレーン編集を使えません。",
	"notice.ceIme.suspended":
		"CE補助モードを一時停止しました ({reason})",
	"notice.ceIme.reason.selectionRestoreFailed": "選択の復元に失敗",
	"notice.ceIme.reason.externalUpdated": "外部更新を検知",
	"notice.ceIme.reason.caretVerification": "キャレット整合性チェック",
	"notice.tcy.invalidSelection":
		"縦中横は半角英数字/!? の1〜4文字のみ対応です。",
} as const;

type I18nKey = keyof typeof jaDict;

const enDict: Record<I18nKey, string> = {
	"common.cancel": "Cancel",
	"common.ok": "OK",
	"common.open": "Open",
	"common.move": "Move",
	"common.save": "Save",
	"common.cut": "Cut",
	"common.copy": "Copy",
	"common.paste": "Paste",
	"common.selectAll": "Select all",
	"common.delete": "Delete",
	"common.confirmation": "Confirmation",
	"common.displaySettings": "Display settings",
	"common.close": "Close",
	"common.loading": "Loading...",

	"command.openView": "Open vertical writing view",
	"command.listMoveUp": "Legacy writing mode: move list item up",
	"command.listMoveDown": "Legacy writing mode: move list item down",
	"command.headingFoldToggle": "Toggle heading fold (writing mode)",
	"command.headingFoldAll": "Fold all headings (writing mode)",
	"command.headingUnfoldAll": "Unfold all headings (writing mode)",
	"toolbar.writingMode.toggle": "Toggle writing direction",
	"toolbar.writingMode.toHorizontal": "Switch to horizontal writing",
	"toolbar.writingMode.toVertical": "Switch to vertical writing",
	"toolbar.fileSwitch": "Switch file",
	"toolbar.readingMode.enter": "Enter page viewer",
	"toolbar.readingMode.exit": "Exit page viewer",
	"toolbar.undo": "Undo",
	"toolbar.redo": "Redo",
	"toolbar.bold": "Bold",
	"toolbar.italic": "Italic",
	"toolbar.strikethrough": "Strikethrough",
	"toolbar.underline": "Underline",
	"toolbar.highlight": "Highlight",
	"toolbar.inlineCode": "Inline code",
	"toolbar.heading": "Heading",
	"toolbar.heading.level": "Heading {level}",
	"toolbar.heading.clear": "Clear heading",
	"toolbar.bulletList": "Bullet list",
	"toolbar.taskList": "Checklist",
	"toolbar.orderedList": "Numbered list",
	"toolbar.blockquote": "Blockquote",
	"toolbar.codeBlock": "Code block",
	"toolbar.linkInsert": "Link",
	"toolbar.rubyInsert": "Ruby",
	"toolbar.tcyInsert": "Apply TCY",
	"toolbar.tcyClear": "Clear TCY",
	"toolbar.horizontalRule": "Horizontal rule",
	"toolbar.clearFormatting": "Clear formatting",
	"toolbar.ruby.toggle": "Toggle ruby view",
	"toolbar.ruby.enable": "Enable ruby view",
	"toolbar.ruby.disable": "Disable ruby view",
	"toolbar.display": "Toolbar display",
	"toolbar.display.always": "Always show",
	"toolbar.display.autoHide": "Hide automatically",
	"toolbar.display.wrap": "Wrap to multiple rows",
	"toolbar.display.singleRow": "Use one row and scroll",
	"toolbar.typewriter.menu": "Typewriter mode",
	"toolbar.typewriter.scroll": "Typewriter scroll",
	"toolbar.typewriter.blockHighlight": "Edit block highlight",
	"toolbar.typewriter.currentLineHighlight": "Current line highlight",
	"toolbar.typewriter.nonFocusDim": "Dim non-focused blocks",
	"toolbar.plainText.toggle": "Full plain-text view",
	"toolbar.plainText.enable": "Enable full plain-text view",
	"toolbar.plainText.disable": "Disable full plain-text view",
	"toolbar.source.toggle": "Paragraph plain editing",
	"toolbar.source.enable": "Paragraph plain editing",
	"toolbar.source.disable": "End paragraph plain editing",
	"toolbar.outline": "Outline",
	"toolbar.reading.returnTo": "Back to {view}",
	"reading.returnLabel.sot": "Legacy writing mode",
	"reading.returnLabel.pm": "Writing mode",
	"view.reading.display": "Page viewer",
	"view.reading.scrubber.label": "Reading position",
	"view.reading.scrubber.cover": "Cover",
	"badge.pairedMarkdown.short": "V",
	"badge.pairedMarkdown.title": "Editing in Tategaki",
	"badge.legacyTab.title": "Tategaki legacy writing mode",
	"outline.title": "Outline",
	"outline.empty": "No headings found",
	"outline.untitledHeading": "(Untitled)",
	"pm.outline.fold": "Hide what is under this heading in the list",
	"pm.outline.unfold": "Show what is under this heading in the list",
	"pm.outline.manuscriptFolded": "Folded in the note",
	"pm.outline.opening": "Show the opening text",
	"pm.outline.jumpBlocked": "Writing mode: did not move to the heading in the outline ({reason}).",
	"heading.toggle.expand": "Expand heading",
	"heading.toggle.collapse": "Collapse heading",
	"task.checked": "Completed",
	"task.unchecked": "Not completed",

	"plugin.syncBackupTrash.title": "Move sync backups to trash",
	"plugin.syncBackupTrash.message":
		"Move sync backups to trash?\n\nAfter moving, you will no longer be able to restore from those backups.",
	"plugin.syncBackupTrash.confirm": "Move",
	"plugin.notice.syncBackup.none": "No sync backups were found.",
	"plugin.notice.syncBackup.movedSystem":
		"Sync backups were moved to the trash.",
	"plugin.notice.syncBackup.movedDotTrash":
		"Sync backups were moved to .trash.",
	"plugin.notice.syncBackup.moveFailed": "Failed to move sync backups.",

	"settings.section.main": "General",
	// 1.5.0 A4 (D-A4-6): the "Legacy writing mode" section (near the end of the settings). The writing mode has no on/off setting (it is available wherever the environment allows)
	"settings.section.legacyWritingMode": "Legacy writing mode",
	"settings.legacyWritingMode.name": "Use the legacy writing mode",
	"settings.legacyWritingMode.desc": "This is the writing and reading mode of the earlier versions. Use it when the writing mode is not enough. It is planned to go away.",
	"settings.legacyWritingMode.forced": "The writing mode cannot be used in this environment, so the legacy writing mode is used whatever this setting says. Reason: ",
	"pm.settings.preeditDisplay.name": "Writing mode: display while composing",
	"pm.settings.preeditDisplay.desc": "Choose whether the text being composed takes room in the line (the text after it is pushed aside) or is drawn over the text. The setting is read when a composition starts, so a change applies from the next one. A composition that starts over a selected range is always drawn over.",
	"pm.settings.preeditDisplay.inline": "Push aside (default)",
	"pm.settings.preeditDisplay.overlay": "Draw over",
	"toolbar.disabledReason": "{title} ({reason})",
	"pm.command.disabled.composing": "Not available while composing",
	"pm.command.disabled.committing": "Not available while a composition is being committed",
	"pm.command.disabled.retained": "Not available while text that could not be written is held",
	"pm.command.disabled.readOnly": "Not available while the source note cannot be written",
	"pm.command.disabled.noNote": "Not available while no note is open",
	"pm.command.disabled.inline.no-selection": "Not available without a selection",
	"pm.command.disabled.inline.multi-line": "Not available for a selection of more than one line",
	"pm.command.disabled.inline.not-text": "Not available in a code block, a horizontal rule, math or the frontmatter",
	"pm.command.disabled.inline.has-atom": "Not available for a selection that holds math or an image",
	"pm.command.disabled.inline.backtick": "Inline code cannot hold a ` that is selected",
	"pm.command.disabled.inline.plain-text": "Not available while the plain-text display is on",
	"pm.command.disabled.inline.html": "Not available in an HTML block",
	"pm.command.disabled.inline.splits": "Not available: an end of the selection is inside a comment, a link, a tag, a URL, HTML or a table's cell boundary",
	"pm.command.disabled.inline.partial-box": "Not available: the selection covers only part of a ruby base or a tate-chu-yoko",
	"pm.command.disabled.inline.ruby-off": "Not available while the ruby display is off",
	"pm.command.disabled.inline.has-ruby": "Not available for a selection that holds a ruby",
	"pm.command.disabled.inline.in-code": "Not available inside inline code",
	"pm.command.disabled.inline.blank": "Not available for a selection of blanks only",
	"pm.command.disabled.inline.in-link": "Not available inside a link or for a selection that holds one",
	"pm.command.disabled.inline.has-tcy": "Not available for a selection that holds a tate-chu-yoko",
	"pm.command.disabled.inline.split-char": "Not available: the selection ends inside one character (a combining mark or a variation selector)",
	"pm.command.disabled.block.frontmatter": "Not available on the frontmatter's lines",
	"pm.command.disabled.block.part": "Not available on the lines of a callout, a table, math, a definition list or an image",
	"pm.command.disabled.block.folded": "Not available on the hidden lines of a folded section",
	"pm.command.disabled.block.rule": "Not available on a horizontal rule's line",
	"pm.command.disabled.block.definition": "Not available on the lines of a footnote or a link definition",
	"pm.command.disabled.block.html": "Not available on the lines of an HTML block",
	"pm.command.disabled.block.code": "Not available on the lines of a code block",
	"pm.command.disabled.block.quote-list": "A list inside a quote cannot be shown in the writing mode yet",
	"pm.command.disabled.block.code-partial": "Not available for a selection that holds only part of a code block",
	"pm.command.disabled.block.plain-text": "Not available while the plain-text display is on",
	"pm.notice.block": "Writing mode: {command} cannot be applied here ({reason}).",
	"pm.notice.format.reason.busy": "a composition is going on, or text that could not be written is held",
	"pm.notice.format.add": "Writing mode: {format} cannot be applied here ({reason}).",
	"pm.notice.format.remove": "Writing mode: {format} cannot be removed here ({reason}).",
	"pm.notice.format.reason.structure": "the notation would not hold",
	"pm.notice.format.reason.inside-inline": "the selection ends inside a ruby base or a tate-chu-yoko",
	"pm.notice.format.reason.partial-ruby": "the selection covers only part of a ruby",
	"pm.notice.format.reason.location": "nothing can be written here",
	"pm.notice.format.reason.setext": "with the --- or === line right below, Markdown would read it as a heading",
	"pm.notice.format.reason.html-start": "it would start an HTML block, and the lines after it would be read as HTML",
	"pm.notice.format.reason.callout-join": "the callout right below would join the quote above and stop being a callout",
	"pm.notice.unavailable": "The writing mode cannot be used in this environment, so the legacy writing mode opens: ",
	"pm.notice.cmMissing": "The Markdown editor is unavailable. Turn on \"Use the legacy writing mode\" in the settings and use the legacy writing mode.",
	"pm.notice.pairClosed": "Writing mode closed because its paired Markdown closed or changed files.",
	"pm.notice.keyBlocked": "Writing mode: the edit was not applied ({reason}).",
	"pm.notice.deleted": "Writing mode: {parts}To undo, press Ctrl/Cmd+Z.",
	"pm.notice.deleted.folded": "Also deleted the contents of a folded section ({n} line(s)). ",
	"pm.notice.deleted.silent": "Also deleted {n} notation(s) that are not displayed. ",
	"pm.notice.key.inside-inline": "a line break cannot be inserted inside Ruby or vertical-in-horizontal text",
	"pm.notice.inputRetained": "Writing mode: text was not written ({reason}). Delete the retained text with Backspace, or copy it for use elsewhere.",
	"pm.notice.inputBlocked": "Writing mode: text cannot be typed here ({reason}).",
	"pm.notice.inputBlockedComposition": "Writing mode: text confirmed here will not be written ({reason}). The confirmed text stays on the input field.",
	"pm.notice.inputMismatch": "The write reached the document in a different form than planned. The writing mode has stopped writing. Check the text in the Markdown editor (Undo can restore it). Close and reopen the writing mode to resume.",
	"pm.notice.input.stale": "the document or connection changed",
	"pm.notice.input.newline-in-payload": "the text contains a line break",
	"pm.notice.input.dispatch-rejected": "another process changed the write",
	"pm.notice.input.structure": "the displayed structure could not be preserved",
	"pm.notice.input.partial-ruby": "only part of a Ruby is selected",
	"pm.notice.input.inside-inline": "the text contains characters that cannot be written inside a Ruby base or vertical-in-horizontal text",
	"pm.notice.input.location": "text cannot be written here",
	"pm.notice.input.setext": "it would be read as a heading",
	"pm.notice.input.html-start": "it would start an HTML block",
	"pm.notice.input.callout-join": "it would join a callout",
	"pm.notice.input.reading-view": "the Markdown editor is in reading view",
	"pm.notice.input.out-of-scope": "this document is not writable (it is not a Markdown note, or this environment does not show a range in a way that is safe to write)",
	"pm.notice.input.stopped": "writing has stopped; close and reopen the writing mode to resume",
	"pm.notice.input.keyless-range": "a conversion that no typed key began is not written over a selection",
	"pm.notice.input.keyless-after-input": "a conversion that looks like a reconversion is not written",
	"pm.notice.clipboard.composing": "a composition is in progress",
	"pm.notice.clipboard.retained": "text that could not be written is still on the input field",
	"pm.notice.leaveBlocked.composing": "Writing mode: nothing was done because a composition is in progress. Finish the composition, then try again.",
	"pm.notice.leaveBlocked.retained": "Writing mode: nothing was done because text that could not be written is still on the input field. Delete it with Backspace, or copy it, then try again.",
	"pm.notice.lostText": "Writing mode closed. Text that was on the input field was not written to the note (and not copied to the clipboard): \"{text}\"",
	"pm.notice.plainEdit.targetChanged": "Writing mode: the note was changed elsewhere, so the text of the paragraph plain editing was not written. The text is still in the field (you can copy it). Closing it again discards it.",
	"pm.notice.plainEdit.discarded": "Writing mode: discarded the text of the paragraph plain editing that was not written (and not copied to the clipboard): \"{text}\"",
	"pm.notice.plainEdit.leaveBlocked": "Writing mode: the text of the paragraph plain editing could not be written, so nothing was done.",
	"pm.notice.plainEdit.unavailable.plain-text-view": "Writing mode: paragraph plain editing is not available in the plain text view.",
	"pm.notice.plainEdit.unavailable.busy": "Writing mode: paragraph plain editing was not started because a composition is in progress or text that could not be written is still held.",
	"pm.notice.plainEdit.unavailable.read-only": "Writing mode: this note cannot be written, so paragraph plain editing is not available.",
	"pm.notice.plainEdit.unavailable.no-block": "Writing mode: paragraph plain editing cannot be started here (for example inside a folded section).",
	"pm.command.disabled.plainEdit": "Not available during paragraph plain editing",
	"command.paragraphPlainEdit": "Toggle paragraph plain editing",
	"pm.command.discardComposition": "Writing mode: discard a stuck composition",
	"pm.command.recordInput": "Tategaki (development): Start/stop writing mode input recording (M2-4)",
	"pm.record.label": "Recording label (e.g. mac-standard)",
	"pm.record.start": "Start recording",
	"pm.record.cancel": "Cancel",
	"pm.record.started": "Input recording started. Run the same command to stop.",
	"pm.record.saved": "Input recording saved:",
	"pm.record.limit": "Recording stopped at the limit",
	"pm.record.failed": "Could not save input recording:",
	"pm.notice.discardCompositionRetained": "Writing mode: the composition was not discarded (the input field held retained text when it started).",
	"pm.notice.discardCompositionFirst": "Writing mode: a composition is active. If it remains stuck, run this command again to confirm discarding it.",
	"pm.recovery.title": "Discard the stuck composition?",
	"pm.recovery.message": "The composing text will be discarded without writing it to the document.",
	"pm.recovery.cancel": "Cancel",
	"pm.recovery.discard": "Discard composition",
	"pm.notice.discardHint": "If the composition does not end, press \"Discard composition\".",
	"pm.input.label": "Input field of the writing mode",
	"settings.showModeDialog.name": "Show mode selection when opening view",
	"settings.showModeDialog.desc":
		"Show a dialog to choose a view mode when opening the vertical writing view.",
	"settings.toolbarSingleRow.name": "Keep the toolbar on one row (scroll to see the rest)",
	"settings.toolbarSingleRow.desc":
		"When on, the toolbar does not wrap: it stays on one row, and the buttons that do not fit are reached by scrolling it sideways (turning the vertical wheel over the toolbar scrolls it sideways too). You can also change this from the button at the right end of the toolbar.",
	"settings.autoHideToolbar.name": "Hide the toolbar automatically",
	"settings.autoHideToolbar.desc":
		"When on, the row of editing buttons hides when you start typing or click the text (it keeps its place, so the text does not move). It comes back when you move the pointer to where the row was, or move to the buttons with the Tab key from the buttons in the view header. The buttons in the view header do not hide. You can also change this from the button at the right end of the toolbar.",
	"settings.statusBarOverlap.name": "Status bar overlap",
	"settings.statusBarOverlap.desc":
		"How to handle Obsidian's status bar (bottom right) when it covers the scroll bar of the vertical writing view. \"Translucent\" makes the status bar translucent while it covers the view, and lets you use the scroll bar underneath when the pointer is over it. \"Hide\" hides the status bar while the vertical writing view is active.",
	"settings.statusBarOverlap.translucent":
		"Translucent, with the scroll bar usable underneath",
	"settings.statusBarOverlap.hide": "Hide while the vertical writing view is active",
	"settings.statusBarOverlap.off": "Do nothing (Obsidian default)",
	"settings.typewriter.section": "Typewriter mode",
	"settings.value.enabled": "Enabled",
	"settings.value.disabled": "Disabled",
	"settings.sotTypewriterMode.name": "Typewriter scroll",
	"settings.sotTypewriterMode.desc":
		"Scroll automatically to keep the caret within the follow band. Visual focus (edit block / current line / dim) is independent of this setting.",
	"settings.sotTypewriterOffsetRatio.name": "Follow position",
	"settings.sotTypewriterOffsetRatio.desc":
		"Relative position from the viewport center. Positive values move toward the reading direction.",
	"settings.sotTypewriterFollowBandRatio.name": "Follow band width",
	"settings.sotTypewriterFollowBandRatio.desc":
		"Width of the follow band. No extra scroll occurs while the caret stays inside it.",
	"settings.sotTypewriterVisualFocus.section": "Visual focus",
	"settings.sotTypewriterBlockHighlightEnabled.name":
		"Edit block highlight",
	"settings.sotTypewriterBlockHighlightEnabled.desc":
		"Show a background highlight for the current editing block.",
	"settings.sotTypewriterCurrentLineHighlightEnabled.name":
		"Current line highlight",
	"settings.sotTypewriterCurrentLineHighlightEnabled.desc":
		"Emphasize the current line containing the caret.",
	"settings.sotTypewriterNonFocusDimEnabled.name":
		"Dim non-focused blocks",
	"settings.sotTypewriterNonFocusDimEnabled.desc":
		"Reduce opacity outside the current editing block.",
	"settings.sotTypewriterBlockHighlightColor.name": "Edit block color",
	"settings.sotTypewriterBlockHighlightOpacity.name":
		"Edit block opacity",
	"settings.sotTypewriterBlockHighlightOpacity.desc":
		"Strength of the editing block highlight.",
	"settings.sotTypewriterCurrentLineHighlightColor.name":
		"Current line color",
	"settings.sotTypewriterCurrentLineHighlightOpacity.name":
		"Current line opacity",
	"settings.sotTypewriterCurrentLineHighlightOpacity.desc":
		"Strength of the current line highlight.",
	"settings.sotTypewriterNonFocusOpacity.name": "Non-focus opacity",
	"settings.sotTypewriterNonFocusOpacity.desc":
		"Opacity applied to non-focused paragraphs and blocks.",
	"settings.sotTypewriter.unavailable.sourceMode":
		"Typewriter features are temporarily unavailable during paragraph plain editing. Returning to the regular view restores the saved settings.",
	"settings.sotTypewriter.unavailable.plainTextView":
		"Typewriter features are temporarily unavailable while plain text view is on. Disabling plain text view restores the saved settings.",
	"settings.sotTypewriter.unavailable.plainEdit":
		"Typewriter features are temporarily unavailable while editing a paragraph in plain mode. Exiting plain edit restores the saved settings.",
	"settings.syncBackupMove.name": "Move old compatibility-mode backups to trash",
	"settings.syncBackupMove.desc":
		"Move the backups that compatibility mode (retired in 1.4.0) made as a sync safety net to the trash (cannot be restored afterward).",
	"settings.releasePage": "Releases",
	"settings.section.writingModeKeys": "Writing mode keys",
	"settings.writingModeKeys.intro": "These keys are built into the writing mode and do not appear in Obsidian's hotkey settings.",
	"settings.writingModeKeys.listMove.name": "Move a list item",
	"settings.writingModeKeys.listMove.keys": "{mod} + Arrow keys (vertical writing: → moves it earlier and ← later; horizontal writing: ↑ up and ↓ down)",
	"settings.writingModeKeys.listIndent.name": "Indent or outdent a list item",
	"settings.writingModeKeys.listIndent.keys": "Tab (indent) / Shift + Tab (outdent)",
	"settings.writingModeKeys.linkOpen.name": "Open a link",
	"settings.writingModeKeys.linkOpen.keys": "{mod} + click (new tab) / {mod} + {alt} + click (split) / {mod} + {alt} + Shift + click (new window)",
	"settings.writingModeKeys.plainEditClose.name": "Close the paragraph plain editing field",
	"settings.writingModeKeys.plainEditClose.keys": "Esc",
	"settings.writingModeKeys.rangeClose.name": "Clear a selected range",
	"settings.writingModeKeys.rangeClose.keys": "Esc",
	"settings.support.funding": "Support development (Buy Me a Coffee)",
	"settings.releasePage.name": "Release notes",
	"settings.support.bugReport.name": "Bug report",
	"settings.support.bugReport.desc": "Open the bug report form.",
	"settings.support.bugReport.button": "Report a bug",
	"settings.support.feedback.name": "Feedback",
	"settings.support.feedback.desc": "Open the feedback form.",
	"settings.support.feedback.button": "Send feedback",
	"settings.notice.linkOpenFailed": "Failed to open link.",
	"settings.section.support": "Support",
	"settings.supportDonation.name": "Support (donation)",
	"settings.supportDonation.desc":
		"If you enjoy this plugin, your support is appreciated (optional).",
	"settings.theme.preset.default.name": "Default",
	"settings.theme.preset.default.desc": "Standard vertical-writing theme.",
	"settings.theme.preset.ashberryLight.name": "Ashberry (Light)",
	"settings.theme.preset.ashberryLight.desc":
		"Light ashberry-toned theme with rounded gothic fonts.",
	"settings.theme.preset.ashberryDark.name": "Ashberry (Dark)",
	"settings.theme.preset.ashberryDark.desc":
		"Calm dark ashberry-toned theme with rounded gothic fonts.",
	"settings.theme.preset.dustyNavy.name": "Dusty Navy",
	"settings.theme.preset.dustyNavy.desc":
		"Muted dark blue theme with a calm Mincho style.",
	"settings.theme.preset.dark.name": "Dark",
	"settings.theme.preset.dark.desc": "Dark-mode vertical-writing theme.",
	"settings.theme.preset.paperLike.name": "Paper",
	"settings.theme.preset.paperLike.desc": "Warm paper-like theme.",
	"settings.theme.preset.kinari.name": "Kinari",
	"settings.theme.preset.kinari.desc": "Unbleached paper colors (colors only).",
	"settings.theme.preset.haiSeiji.name": "Gray Celadon",
	"settings.theme.preset.haiSeiji.desc": "Grayish celadon colors (colors only).",
	"settings.theme.preset.haiMihanada.name": "Gray Blue",
	"settings.theme.preset.haiMihanada.desc": "Grayish pale blue colors (colors only).",
	"settings.theme.preset.fujiNezu.name": "Wisteria Gray",
	"settings.theme.preset.fujiNezu.desc": "Purplish gray colors (colors only).",
	"settings.theme.preset.sumi.name": "Sumi Ink",
	"settings.theme.preset.sumi.desc": "Dark ink colors (colors only).",
	"settings.theme.preset.ai.name": "Indigo",
	"settings.theme.preset.ai.desc": "Dark indigo colors (colors only).",
	"settings.theme.preset.koke.name": "Moss",
	"settings.theme.preset.koke.desc": "Dark grayish green colors (colors only).",
	"settings.theme.preset.hatoba.name": "Dove Gray",
	"settings.theme.preset.hatoba.desc": "Dark purplish gray colors (colors only).",
	"settings.theme.deleteTitle": "Delete theme",
	"settings.theme.deleteMessage":
		'Delete theme "{themeName}"? This action cannot be undone.',
	"settings.theme.usage.name": "How to use themes",
	"settings.theme.usage.desc":
		'After adjusting appearance in the settings panel, save it as a new theme with "Save current settings as theme". Saved themes are managed here.',
	"theme.userCreatedDescription": "User theme",
	"settings.theme.typography.name": "Also switch the typography when switching themes",
	"settings.theme.typography.desc":
		"When off, switching themes changes only the colors; the font, font size, line height, letter spacing, ruby, and the heading font and alignment stay as they are in the current settings.",
	"settings.theme.applyTypography": "Apply typography",
	"settings.theme.applyTypography.desc":
		"Apply only the typography of the selected theme (font, font size, line height, letter spacing, ruby, heading font and alignment) to the current settings. Colors do not change.",
	"settings.theme.applyTypography.colorsOnly": "This theme only changes colors.",
	"settings.theme.applyTypography.obsidianBase":
		"The app theme has no saved typography.",
	"settings.font.obsidianBody": "Match Obsidian's body font (now {font})",
	"settings.font.obsidianBody.plain": "Match Obsidian's body font",
	"settings.font.obsidianHeading": "Match Obsidian's heading font",

	"modal.viewMode.title": "Open vertical writing view",
	"modal.viewMode.prompt": "Select a display mode.",
	"modal.viewMode.pm.title": "Writing mode",
	"modal.viewMode.pm.desc":
		"Type and edit in the vertical layout itself. Edits are written directly to the open note.",
	"modal.viewMode.edit.title": "Legacy writing mode",
	"modal.viewMode.edit.desc":
		"Edit and read in the legacy writing mode.",
	"modal.viewMode.reading.title": "Page viewer",
	"modal.viewMode.reading.desc":
		"Browse in vertical reading mode with page-turn style navigation.",
	"modal.viewMode.placement.right": "Open on the right",
	"modal.viewMode.placement.tab": "Open in adjacent tab",
	"modal.viewMode.placement.window": "Open in new window",

	"modal.viewAlreadyOpen.title": "Vertical writing view is already open",
	"modal.viewAlreadyOpen.desc":
		"A vertical writing view is already open. Close the existing view before opening a new one.",


	"modal.settingsPanel.title": "Display settings",
	"modal.settingsPanel.pluginSettingsHint":
		"Startup and general options can be changed in the plugin settings.",
	"modal.settingsPanel.openPluginSettings": "Open plugin settings",
	"settings.headingFontScale": "Heading font size",
	"settings.headingFontScale.desc": "Scales the existing heading sizes. At 100%, headings keep their usual size. Applies to Writing mode, Legacy writing mode, and the Page viewer.",
	"settings.headingMarginAfter": "Heading after-margin",
	"settings.headingMarginAfter.desc": "Margin after headings (vertical: left side, horizontal: bottom) in em",
	"settings.headingDividerLevels": "Heading divider lines",
	"settings.headingDividerLevels.desc": "Select heading levels that show a divider line",
	"settings.headingAlign": "Heading alignment",
	"settings.headingAlign.desc": "Text alignment within headings",
	"settings.headingAlign.start.vertical": "Top",
	"settings.headingAlign.center.vertical": "Center",
	"settings.headingAlign.end.vertical": "Bottom",
	"settings.headingAlign.start.horizontal": "Left",
	"settings.headingAlign.center.horizontal": "Center",
	"settings.headingAlign.end.horizontal": "Right",
	"modal.newNote.title": "Create new note",
	"modal.newNote.desc":
		"Enter a file name (.md extension is optional)",
	"modal.newNote.destination": "Create in: {folder}",
	"modal.newNote.placeholder": "New note name",
	"modal.newNote.create": "Create",
	"modal.fileSwitch.placeholder": "Select a file to switch to",
	"modal.fileSwitch.createNew": "Create new note",
	"modal.linkInput.title": "Insert link",
	"modal.linkInput.urlLabel": "URL",
	"modal.linkInput.textLabel": "Link text",
	"modal.linkInput.textPlaceholder": "Link text",
	"modal.linkInput.insert": "Insert",
	"modal.rubyInput.title": "Insert ruby",
	"modal.rubyInput.targetLabel": "Target text:",
	"modal.rubyInput.rubyLabel": "Ruby:",
	"modal.rubyInput.rubyPlaceholder": "Reading",
	"modal.rubyInput.emphasisLabel": "Emphasis marks:",
	"modal.rubyInput.emphasisNone": "Do not use",
	"modal.rubyInput.customPlaceholder":
		"Enter one character for emphasis",
	"modal.rubyInput.customAdd": "Add",
	"modal.rubyInput.customRemove": "Remove selected",
	"modal.rubyInput.customInvalid":
		"Enter one character to register as an emphasis mark.",
	"modal.rubyInput.customRemoveNotFound":
		"Select a registered emphasis mark to remove.",
	"modal.rubyInput.customRemoveDefault":
		"Default candidates cannot be removed.",
	"modal.rubyInput.customRemoved": "Removed the registered emphasis mark.",
	"modal.rubyInput.emphasisNote":
		"Note: Emphasis marks (e.g., ﹅/﹆/⚬) may render differently depending on OS and fonts.",
	"modal.rubyInput.insert": "Insert",



	"link.defaultText": "Link text",
	"widget.math.parseFailed": "Failed to parse math block.",
	"widget.math.rendering": "Rendering math...",
	"widget.math.rangeInvalid": "Invalid math block range.",
	"widget.math.renderFailed": "Failed to render math.",
	"widget.callout.parseFailed": "Failed to parse callout.",
	"widget.callout.rendering": "Rendering callout...",
	"widget.callout.renderFailed": "Failed to render callout.",
	"widget.table.parseFailed": "Failed to parse table.",
	"widget.table.rendering": "Rendering table...",
	"widget.table.renderFailed": "Failed to render table.",
	"widget.deflist.parseFailed": "Failed to parse definition list.",
	"widget.deflist.rendering": "Rendering definition list...",
	"widget.deflist.renderFailed": "Failed to render definition list.",
	"widget.embed.loading": "Loading embed...",
	"widget.embed.empty": "Embed target is empty.",
	"widget.embed.invalidFormat": "Invalid embed format: {target}",
	"widget.embed.notFound": "Embed target not found: {linkpath}",
	"widget.embed.headingNotFound": "Heading not found: {heading}",
	"widget.embed.blockNotFound": "Block not found: {blockId}",
	"widget.embed.renderFailed": "Failed to render embed.",
	"notice.compatMode.retired":
		"Compatibility mode was retired in 1.4.0. Opening in the writing mode instead.",
	"notice.writingModeDefault":
		"From 1.5.0, the writing mode (the earlier new writing mode) is the default. The earlier writing and reading mode is now the \"legacy writing mode\": turn it on with \"Use the legacy writing mode\" in the settings.",
	"notice.writingMode.toggleFailed":
		"Failed to toggle writing direction.",
	"notice.targetFileNotFound": "Target file was not found.",
	"notice.targetFileNotFoundAlt": "The target file was not found.",
	"notice.switchableFilesNotFound": "No switchable files were found.",
	"notice.fileNameRequired": "Enter a file name.",
	"notice.openExistingNote": "Opening the existing note.",
	"notice.createFolderFailed": "Failed to create folder.",
	"notice.invalidFolderName": "Invalid folder name.",
	"notice.createNoteFailed": "Failed to create new note.",
	"notice.fileAlreadyDisplayed": "This file is already displayed.",
	"notice.markdownViewMissingClose":
		"Closing because no Markdown view was found.",
	"notice.markdownViewMissingExecute":
		"Cannot run because no Markdown view was found.",
	"notice.markdownPairMissingSwitch":
		"Cannot switch because the paired Markdown view was not found.",
	"notice.sotReadingViewInputRetained": "Not written: the paired Markdown pane is in reading view. The text remains in the input field.",
	"notice.sotPlainTargetChangedRetained": "Not written because the source changed outside this field. The text remains in the input field. If needed, copy it before closing the field.",
	"notice.sotPlainTargetChanged": "Not written because the source changed outside this field.",
	"notice.sotPlainTargetChangedClosed": "The source changed outside this field. The field was closed without writing its text. This input has not been saved.",
	"notice.sotEditingModeFailed": "Could not open: the paired Markdown pane could not switch to editing view.",
	"notice.sotReadingViewWriteBlocked": "Not written: the paired Markdown pane is in reading view. Your input has not been saved.",
	"notice.fileSwitchFailed": "Failed to switch file.",
	"notice.markdownPairMismatchClose":
		"Closing because the paired Markdown view does not match the target file.",
	"notice.ruby.enabled": "Ruby display enabled.",
	"notice.ruby.disabled": "Ruby display disabled.",
	"notice.ruby.toggleFailed": "Failed to toggle ruby display.",
	"notice.ruby.singleLineOnly":
		"Ruby is only supported for selections within a single line.",
	"notice.customEmphasis.saveFailed":
		"Failed to save emphasis mark candidates.",
	"notice.bookMode.opened": "Opened page viewer.",
	"notice.bookMode.closed": "Closed page viewer.",
	"notice.outline.openFailed": "Could not open outline.",
	"notice.sourceEdit.unavailableInPlainText":
		"Paragraph plain editing cannot be used in full plain-text view.",
	"notice.ceIme.suspended":
		"CE assist mode was temporarily suspended ({reason})",
	"notice.ceIme.reason.selectionRestoreFailed":
		"failed to restore selection",
	"notice.ceIme.reason.externalUpdated":
		"external update detected",
	"notice.ceIme.reason.caretVerification":
		"caret consistency check",
	"notice.tcy.invalidSelection":
		"TCY supports only 1-4 half-width alphanumeric/!? characters.",
};

const dictionaries: Record<Locale, Record<I18nKey, string>> = {
	ja: jaDict,
	en: enDict,
};

let cachedLocale: Locale | null = null;

function detectLanguageCode(): string {
	if (typeof window !== "undefined") {
		try {
			const fromStorage = window.localStorage?.getItem("language");
			if (fromStorage && fromStorage.trim()) {
				return fromStorage;
			}
		} catch {
			// ignore
		}
	}

	if (typeof navigator !== "undefined") {
		const languages: unknown = navigator.languages;
		if (Array.isArray(languages)) {
			for (const lang of languages as string[]) {
				if (lang && lang.trim()) {
					return lang;
				}
			}
		}
		if (navigator.language && navigator.language.trim()) {
			return navigator.language;
		}
	}

	return "ja";
}

function normalizeLocale(languageCode: string): Locale {
	return languageCode.toLowerCase().startsWith("ja") ? "ja" : "en";
}

function resolveLocale(): Locale {
	if (cachedLocale) return cachedLocale;
	cachedLocale = normalizeLocale(detectLanguageCode());
	return cachedLocale;
}

export function resetLocaleCacheForTests(): void {
	cachedLocale = null;
}

export function t(
	key: I18nKey,
	params?: Record<string, string | number>,
): string {
	const template = dictionaries[resolveLocale()][key] ?? jaDict[key];
	if (!params) {
		return template;
	}
	return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match: string, token: string) => {
		const value = params[token];
		return value === undefined ? match : String(value);
	});
}

function presetThemeKey(themeId: string) {
	switch (themeId) {
		case "default":
			return "default";
		case "ashberry-light":
			return "ashberryLight";
		case "ashberry-dark":
			return "ashberryDark";
		case "dusty-navy":
			return "dustyNavy";
		case "dark":
			return "dark";
		case "paper-like":
			return "paperLike";
		case "kinari":
			return "kinari";
		case "hai-seiji":
			return "haiSeiji";
		case "hai-mihanada":
			return "haiMihanada";
		case "fuji-nezu":
			return "fujiNezu";
		case "sumi":
			return "sumi";
		case "ai":
			return "ai";
		case "koke":
			return "koke";
		case "hatoba":
			return "hatoba";
		default:
			return null;
	}
}

export function localizePresetThemeName(themeId: string, fallbackName: string): string {
	const key = presetThemeKey(themeId);
	return key ? t(`settings.theme.preset.${key}.name`) : fallbackName;
}

export function localizePresetThemeDescription(themeId: string, fallbackDescription: string): string {
	const key = presetThemeKey(themeId);
	return key ? t(`settings.theme.preset.${key}.desc`) : fallbackDescription;
}

export function localizeThemeDescription(
	themeId: string,
	fallbackDescription: string,
): string {
	if (
		fallbackDescription === jaDict["theme.userCreatedDescription"] ||
		fallbackDescription === enDict["theme.userCreatedDescription"]
	) {
		return t("theme.userCreatedDescription");
	}
	return localizePresetThemeDescription(themeId, fallbackDescription);
}
