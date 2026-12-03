# Tategaki (vertical writing editor for Obsidian)

[English](https://github.com/cat-left-paw/tategaki-plugin-release/blob/main/README.md) | [日本語](https://github.com/cat-left-paw/tategaki-plugin-release/blob/main/README.ja.md)

Tategaki is a desktop-first Obsidian plugin that lets you edit and view Markdown in a vertical (tategaki) layout.
Desktop only. Mobile is not supported.

Status:
- Available from Obsidian Community Plugins.
- 1.6.0 removes the legacy writing mode (the earlier writing and reading mode). If Obsidian is closed with a tab of the legacy writing mode open, that tab reopens in the writing mode on the same note the next time Obsidian starts with 1.6.0. When the plugin is updated from the Community plugins screen, the Tategaki tabs close during the update (the notes are unchanged).
- 1.6.0 also makes the ruby offset one value from 0 to 1.5 for vertical and horizontal writing alike (the page viewer too). Saved values are fitted into that range when loaded, so the look of horizontal writing may change (see `CHANGELOG.md`).
- 1.5.1 makes the page turns of the page viewer fast in long documents.
- 1.5.0 makes the **writing mode** the default (it was the "new writing mode (experimental)" in 1.4.x).
- 1.4.0 retired the compatibility mode (TipTap) and the plugin's own update check.

## What it can do

- Writing mode (default)
  - Types and edits in the vertical layout itself (typing, composition (IME), selection, copy, cut and paste). It works together with the Obsidian editor of the same note and writes to the open note through it (no conversion / no sync step)
  - Toolbar and context menu: formatting, headings, lists, blockquote, code block, link, ruby, TCY, horizontal rule, clear formatting
  - Paragraph plain editing: edit the block at the caret as Markdown characters (also inside tables, callouts and math blocks)
  - Outline (its own list), heading folding, outliner-style list editing (move items with `Ctrl` / `Cmd` + arrow keys, `Tab` / `Shift+Tab`, renumbering)
  - `Cmd` / `Ctrl` + click opens links, a click on a task checkbox toggles it, callouts fold
  - Vertical / horizontal writing layout, keyboard navigation tuned for vertical writing (`Home` / `End` / `PageUp` / `PageDown`)
  - Typewriter scroll and visual focus options (highlight the editing block, highlight the current line, dim the other blocks)
  - Ruby (furigana) support (Aozora Bunko style), e.g. `｜漢字《かんじ》`; TCY support (explicit `｟12｠` and automatic TCY)
  - Images (standard Markdown images and Obsidian embeds)
  - Reopens on the same note after a restart; the toolbar can hide itself while you type
- Page viewer
  - Measured pagination for reading
  - Titles and credits can be shown on a separate title page
  - Page breaks or chapter title pages can be inserted before headings
  - Ruby display support
  - Its own outline and page transition animations
- Theme and display settings
  - Fonts, spacing, heading layout, and related display options
  - The Typewriter features rest while the plain text view / paragraph plain editing is active, and come back with the regular view

## Writing mode

The writing mode is a vertical writing mode that works together with the Obsidian editor of the same note (it was the "new writing mode (experimental)" in 1.4.x, and is the default from 1.5.0).

- It is paired with the Markdown editor of the same note (opened in another tab if it is not open yet; that tab gets a badge), and **writes to the open note through that editor**. If the paired editor is closed or switched to another note, the writing mode closes too.
- **Back up important manuscripts before using it** (copy the file, use Obsidian's version history).
- Where the environment's Chromium lacks what the writing mode needs, the page viewer opens instead and the reason is told (updating the Obsidian installer may make the writing mode available).

### Legacy writing mode (removed)

The earlier writing and reading mode (the legacy writing mode) was removed in 1.6.0. If Obsidian is closed with a tab of the legacy writing mode open, that tab reopens in the writing mode on the same note the next time Obsidian starts with 1.6.0. When the plugin is updated from the Community plugins screen, the Tategaki tabs close during the update (the notes are unchanged). Those who used it are told once. What stands in for the features that went is in the FAQ of `MANUAL.md` (in Japanese).

### What the writing mode cannot do yet

**Not available yet**
1. Re-conversion (converting a confirmed text again with the IME) is not available.
2. Paste is text only (no formatting). Dropping files or images is not accepted.
3. Text that was confirmed by the IME but could not be written stays in the input field. Press Backspace to remove it, or select it inside the field and copy it to use it. A composition that does not end can be discarded with the "Discard composition" button of the notice that says an operation was stopped because of it (the command "Writing mode: discard a stuck composition" is there too, in the command palette only while a composition is going on).

**Places where text cannot be written** (nothing is written and a notice is shown; the note is unchanged)
4. When you type over only a part of a ruby; when you enter text that contains notation characters inside a TCY or in the middle of a ruby base; when you confirm or paste text that contains notation over a selected range; and where a part (a table, a math block, code) joins the text in a few ways (right after the frontmatter, the first line of code, inside a folded section, a range that starts at a fence line or at the end of a part, ruby to ruby). Fix those in the paired Obsidian editor or with paragraph plain editing.

**Caret and selection**
5. Clicking a horizontal rule, a code fence line or the frontmatter moves the caret to a nearby line. Clicking inside a table, callout, math, embed or image leaves the caret where it was (a double click opens paragraph plain editing).
6. If the paired note is in Live Preview, the caret cannot be placed where Live Preview hides notation (right after an unclosed emphasis mark, inside the label of a footnote definition) and movement skips those places; a range that ends there may not be closed by the Down key or Esc (the Up key closes it). With the paired note in source mode the caret can be placed anywhere.
7. There is one selection behavior.

**Composition (IME)**
8. On Mac, after cancelling a composition (clearing it all with Esc or Backspace) and typing again, the IME candidate window may appear away from the previous position.
9. Composing inside a TCY or in the middle of a ruby base is drawn over the text (it does not push the following text aside). Composing between the digits of an automatic TCY shows the digits split in two while composing.
10. A composition that fills the line exactly may look about one character tighter; at the moment of confirmation, following text may move by about half a character for punctuation compression (display only).
11. If you switch between vertical and horizontal while composing and then cancel with Esc, the caret may remain outside the screen.
12. While the ATOK prediction window is shown, the context menu does not appear (composition continues and the text is not damaged).
13. With Mac's Character Viewer or IME pad, entering the same character again without keys right after a confirmation may drop the first one (rare).

**Closing and windows**
14. Depending on how you close (for example closing the tab while composing), the composing text may not enter the note and is shown in a notice instead (text is never silently lost). A notice right before quitting (Cmd+Q, Alt+F4) may not be visible.
15. Moving to a new window while composing makes clicks in the new window ineffective until the composition ends.
16. Moving a long document to a new window may freeze for a few seconds and leave the new window black for a while; "Open in new window" from the start is faster.

**Display and tables**
17. The fix that prevents a short column when a closing bracket at the end of a paragraph lands at the end of a column is only in ordinary paragraphs. Headings, lists and quotes may still get a short column.
18. A table right after a callout, a setext or indented heading, or a paragraph may be read differently from Obsidian (shown as ordinary lines). No text is lost.
19. In Live Preview, Backspace at the start of the empty line right below a table does nothing in the writing mode (Obsidian would select the table), and Delete on the empty line above a table moves the caret to the end of the line above (the text is the same).
20. Changing the width of a heading or list marker may change the parent of the items after it.
21. When Obsidian restarts, a tab opened before the layout is ready that does not receive its state may close (this does not happen in ordinary use).
22. After opening and closing paragraph plain editing on a callout by double-clicking it, the arrow may show "open" while the content is hidden (clicking the title twice brings it back).
23. In a vertical callout, a table or code longer than the column scrolls inside the callout. A math block stays a horizontal box.
24. Table text does not follow the writing mode's font size (it keeps Obsidian's table size). In horizontal writing at 18px, the table row that holds the caret sticks out about 4px to the right.
25. Footnote references: a long id (such as `[^note]`) keeps a wide gap. In horizontal writing, a number with more digits than its id is stacked one digit per line.
26. HTML tags such as `<font>` and `<ruby>` are shown as they are, as text (ruby in the Aozora Bunko notation is shown as ruby).

**Outline, toolbar and windows**
27. The outline list opens over the text (translucent), so in vertical writing a heading in the first column, and in horizontal writing the right end of a long line, may be under the list. The same goes for short documents and PageUp while the list is open.
28. In vertical writing with the list open and Typewriter on, the caret may come under the list (also while composing).
29. The opening-text preview of the outline appears on pointer hover, so it does not appear with touch only.
30. An auto-hidden toolbar does not come back while the pointer rests where the toolbar is after typing, until the pointer moves a little.
31. On Windows, pressing a header button (file switcher, go to the page viewer) while composing Japanese text may only confirm the composition the first time; the second press works.
32. In a writing mode placed in another window, Esc with the focus on a header button brings the paired note's tab to the front.

**Editing**
33. Undoing the deletion of a range that included a folded section brings the text back but not the fold.
34. Enter on an empty list item gives the same answer as Shift+Tab on the item with text. So Enter is refused (the text does not change) when a line of text is right under the empty item with `---` under it, and on the first of two empty items in a row.
35. A line of a paragraph that follows a list item with no empty line in between, indented less than the item's text, is a paragraph in the writing mode: moving items and Tab / Shift+Tab leave it where it is. Obsidian's reading view reads that line as part of the item above it, so after items are moved the item it belongs to there may change.

## Page viewer: Markdown it does not draw yet

The page viewer does not yet draw callouts (`> [!note]`), tables, the boxes of task lists, math, footnotes, embedded notes, wikilinks (`[[…]]`) and some more as a book does (the writing mode draws them). Some show their marks as text, a table falls apart into a paragraph per row, and some lines, such as a footnote definition (`[^1]: …`), are not shown. Quotes and inline code are shown, but without the quote's line or the code's frame. These are planned for later versions.

## Page viewer: remaining waits in long documents

The times are rough ones, for a document of about 750,000 characters with many ruby; they grow with the length and depend on the computer and the window size.

- After opening, the first page is shown and the rest is laid out in the background. A few of the keys pressed meanwhile may wait 0.1 to 0.3 s. While you keep turning pages, that work rests, so the total number of pages is known later.
- Once, some time after opening, it may stop for about 1 s (seen on Windows).
- Going between the cover and the text may take 0.1 to 0.5 s.
- The "blur" page transition may stop 0.2 to 0.3 s at each page (hardly noticeable with "none", "fade" and "slide").
- Changing the window width (1 to 2 s, twice), switching the theme (about 1 s, a few times) and saving the note (about 1 s first, then about 10 s of laying out in the background).
- On Windows with an app that reads the screen's text (such as DeepL), going between the cover and the text may take about 2 s, and changing the window width may take longer.

## Installation

The recommended installation method is Obsidian's built-in Community Plugins browser.

1. Open Obsidian Settings.
2. Go to `Community plugins`.
3. Select `Browse` and search for `Tategaki`.
4. Install and enable `Tategaki`.

See `INSTALL.md` for detailed install, update, manual install, and uninstall notes.
If you are upgrading from `<=1.2.1`, check the ID migration notes in both `README` and `INSTALL.md`.

## Migration Note (ID change)

As of `1.2.2`, the plugin ID changed from `tategaki-plugin` to `tategaki` (submission requirement alignment).

If you are updating from older versions, Obsidian may treat this as a different plugin.

- Disable old plugin: `tategaki-plugin`
- Install/enable new plugin: `tategaki`
- If needed, copy settings manually:
  - from `.obsidian/plugins/tategaki-plugin/data.json`
  - to `.obsidian/plugins/tategaki/data.json`
- Re-check custom hotkeys for plugin commands
- After confirming everything works, remove old folder `tategaki-plugin`

## Reviewer Notes

- **Platform**: Desktop only (Windows / macOS / Linux). Mobile is not supported.
- **Telemetry**: No telemetry or analytics of any kind.
- **Network access**: The plugin makes no network calls of its own. External pages (release / support links) are opened only when the user clicks a link, through Obsidian. The plugin does not check for updates (updates come from Obsidian's Community Plugins).
- **Vault file listing**: The plugin enumerates Markdown files to support file switching and new-note workflows.
- **Vault read/write**: The plugin reads and writes vault files only for editor/reader operation and new-note creation. The writing mode writes to the open note through that note's own Obsidian editor.
- **Clipboard access**: Clipboard read/write is used for explicit copy, cut, and paste operations inside the editor or context menu (including the context menu of the writing mode).
- **Local storage**: The plugin creates no backup files. (The compatibility mode retired in 1.4.0 used to write sync backups to `<vault config folder>/tategaki-sync-backups/`; the plugin never deletes them by itself, and a setting that appears only when they exist moves them to the trash when the user presses it.)

## Support

- [Report a bug](https://docs.google.com/forms/d/e/1FAIpQLSdcUf-N771k0xvojAsWbVelVUveU_lIXSTAhb7cKHGDMv7QGg/viewform?usp=header)
- [Send feedback](https://docs.google.com/forms/d/e/1FAIpQLSfmVcB7KM1SEAPHKeFDigY8UcxDVylzQ4HfYkzZt2B4qdn5VA/viewform?usp=header)
- [Support development (Buy Me a Coffee)](https://buymeacoffee.com/hidarite)

## Documentation

- Quick start: `QUICKSTART.md`
- Manual: `MANUAL.md`
- Changelog: `CHANGELOG.md`
- Japanese README: `README.ja.md`

## License

Apache-2.0 (see `LICENSE`)
