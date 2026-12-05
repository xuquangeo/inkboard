# 智慧白板

AI 时代，深度思考比多收集答案更重要。智慧白板是一块用来训练思考的白板：先写问题，再找已有的卡片，缺了才新写一张。想完以后，积木还在，下次还能拿来再搭。

它运行在 [DeepSeek Harness](https://github.com/deepseek-ai) 里，左侧和右侧打开的是同一份白板。

原作者：全意 AI 出海 · 徐泉。许可是 [CC BY 4.0](LICENSE.md)。可以复制、修改、分发，也可以用于商业。改过的版本必须保留这句署名，并说明改了什么：

> 智慧白板，原作者：全意 AI 出海 · 徐泉

怎么用，看 [操作手册](docs/操作手册.md)。

## 界面

工具栏是真实界面。卡片盒、卡片和读书记录用的是不含私人白板内容的界面图。微信读书、得到大脑都在「输入源」里：划线进黄卡，想法进蓝卡，编号会挂成问题层级。

![真实工具栏](docs/images/toolbar.png)

![卡片盒](docs/images/boxes.png)

![卡片和连线](docs/images/cards.png)

![微信读书和得到大脑](docs/images/reading.png)

## 安装

需要 DeepSeek Harness `0.2.2-rc.5`。

1. 把这个目录链接进当前 profile 的插件目录，或从全意出海插件市场安装 `@local/dsh-inkboard`。
2. 退出并重新打开 DeepSeek Harness。
3. 左侧点 **智慧白板**。

本机数据在 `~/.dsh/inkboard/boards.json`，不会上传。图片放在同目录的 `images` 里。

## Open it

1. Restart DeepSeek Harness after installing the bundle, then refresh the page if needed.
2. Click **智慧白板** in the left rail. A new document opens on the outer card-box canvas; reopening returns to the board you last had open.
3. Or click **智慧白板** in the conversation header to open the same outer canvas in the right sidebar.
4. The right sidebar's add menu also lists **智慧白板**.

## What it does

- A new document opens on the **outer card-box canvas**: this layer holds **卡片盒 / card boxes**. Every box can be placed freely, dragged, connected, and opened. Right-click empty canvas there (or the toolbar's primary button) to create a card box at that point; new ones are named `新卡片盒 N`. Reopening the plugin returns to the last board, not always the outer canvas.
- Click a box once to select it (recolor, rename, delete in the right panel); **double-click** the box, or press **打开盒子 / Open box** in that panel, to enter its whiteboard. The back button goes to the parent box; the box icon jumps to the outer canvas.
- Boxes stay exactly where you put them. There is no grid snap or auto-arrange; drag boxes freely and drag a corner to resize them.
- A box renders as a large panel with its title and a grid of small chips for the cards inside; each chip takes that card's color and title, so editing the inner cards updates the box. The panel is warm gray by default and can be recolored like a card: click once to select, choose a color under **盒子颜色 / Box color**, then click again (or **打开盒子 / Open box**) to enter.
- Inside a card box, **新建白板 / New whiteboard** (or right-click on the canvas) creates a whiteboard box on that canvas; new ones are named `新白板 N`. A box card can be renamed, recolored, opened, connected, or deleted; select it once for the color row, then click again or use **打开盒子 / Open box** to enter that nested whiteboard.
- Deleting a nested box (or its box card) removes everything inside it, including deeper boxes, after a confirmation.
- One full-page surface in the main area (left rail) and one compact surface in the right sidebar; both edit the same saved document.
- Right-click the canvas for a short create menu: **新建卡片盒** on the outer canvas, **笔记卡片** and **新建白板** inside a card box. Shapes are not listed there — they come from the draw dock. A new note card lands at that point with the cursor already inside; the first line becomes the title.
- Shapes are made with the drawing tools, not a menu: turn on **绘图 / Draw**, then pick rectangle, square, circle or triangle in the right dock and drag to size it. The shape lands as a real card, and drag/resize/recolor/connect all work on it; double-click to write a short label. Freehand pen, straight lines and arrows stay strokes on the board. A finished line or arrow stays selected: drag either end to reshape it, or drag the line to move it. A click that does not travel leaves nothing behind. The eraser removes a stroke that cannot be selected.
- Double-click a note card to edit it inline; right-click selects any card (with a visible trash button in the details header). A box selects on the first click and opens on the second; double-click also opens it.
- With a card or connection selected, press Delete/Backspace to remove it, or use the trash button in the details header / line toolbar.
- Drag cards around, pan the canvas, and zoom with the toolbar or Ctrl/⌘ + wheel.
- Resize any card or box: select it and drag a corner handle. The size is saved with the document; the right-side panel shows the current size and offers **恢复默认大小 / Reset size**. Card body line count and a box's chip grid adapt to the new size.
- Hover a card and drag any of the four dots (top, right, bottom, left midpoints) onto another card to draw a connection — no longer right-edge only.
- Click a connection to open its floating toolbar: color, line width, arrow end, curved/straight, dashed, delete.
- Single-click a card to open its details in a right-side panel (title, body, color, connections, actions). Boxes use the same panel, with a box color row instead of body text. Click a box's title directly to rename it inline; Enter confirms, Escape cancels. The double-chevron at the panel's top right collapses it; click the card again to reopen. On narrow surfaces the panel overlays the canvas; on wide ones it docks beside it.
- Paste a screenshot with ⌘/Ctrl + V. If a note card is selected, the image lands on that card; otherwise a new image card appears at the center of the view. macOS screenshots that never appear on the paste event are read from the clipboard. Pasting while the cursor is in a text field stays text. **贴图 / Image** in the details panel reads the clipboard first and falls back to a file picker. Images live on note cards only (not boxes or shapes), up to six per card, PNG/JPEG/WebP/GIF up to 4 MB each, and scale with the card. Bytes are stored under `~/.dsh/inkboard/images/`; the document keeps only references.
- Close the inline editor with Escape or ⌘/Ctrl + Enter.

## Question tree

- The left column is an index of questions, not the main action, so it starts collapsed as a slim rail showing the question count. Click the rail to open it; the chevron in its header collapses it again. The choice is remembered in `localStorage["dsh.inkboard.questions.v1"]`.
- Adding a question (the rail's panel `+`, or a decompose draft that creates one) opens the panel automatically, so a new question never lands out of sight.
- Inside the open panel: click a question to select it on the canvas, drag one question onto another to nest it, `+` on a row adds a child question.

## Changelog

- The toolbar's **更新记录 / Changelog** button slides a right-side drawer over the canvas, with **已更新 / Shipped** and **待更新 / Planned** tabs. Each entry has a date, status, and short notes.
- 1.0.60（2026-12-05）：工具栏「标签」单独打开管理页，可新建、分组并跳回卡片。卡片库把卡片和卡片盒分开并标出数量。停在卡片正文上可拖出一行，生成新卡片，原来那一行变成蓝色引用。详情由卡片右上角按钮打开。
- 1.0.59（2026-12-05）：截图后可直接 Command+V。没选中卡片时，图落到画面中央的新卡片。打开白板不再因贴图改动变成空白。
- 1.0.57（2026-12-04）：Chrome 摘录只收链接、选中文字和几句要点，存进指定白板。
- 1.0.56（2026-12-03）：工具栏「给 Codex」复制当前白板指令，可贴进 Codex 或 Grok Build。
- Planned items are recorded but deliberately not implemented yet: Markdown/JSON/HTML export, read-only share links, and a possible one-way Tencent IMA publish.
- When adding a feature, insert a new entry at the top of the `CHANGELOG` array in `client.js` with the date, status, and a short description.

## Voice assistant

- The bottom-right **语音助手 / Voice assistant** dock records a spoken command, transcribes it locally, and applies it to the current board.
- First use needs **准备本地语音 / Prepare local voice**: it downloads the local SenseVoice model (about 239 MB) and asks for microphone permission. After preparation recognition runs on the Host CPU and works offline.
- Exact layout commands run through a local parser immediately, for example: `整理`, `整理选中的`, `放大`, `把「灵感收集」移到「项目盒子」右边`, `把 A 和 B 连起来`, `把 A 改成黄色`, `把 A 向右移动 200`, `打开项目盒子`, `选中 A`.
- **整理 / Tidy** lines up the cards and boxes on the current layer, boxes first, then notes, in their previous reading order. It does not move strokes or shapes. Select two or more and say `整理选中的`, or use the toolbar button. Undo it from the voice assistant.
- Dragging a card or box snaps to a nearby edge or center and draws a guide. Hold Alt to place it freely. This snap is part of dragging, not part of Tidy.
- Anything the local parser does not understand goes to the current DSH model through `/api/inkboard/assistant`. Only the current board's card titles, kinds and positions are sent, never card bodies; this path uses a small model call.
- Moves, colors, connections, zoom, select and open apply directly; **撤销 / Undo** restores the previous document. Delete, create and rename are deliberately not exposed to voice/model commands.
- Without a microphone or prepared model, the dock still accepts typed commands. If no speech provider is available, enable **Voice Input** in Plugins or use the text field.
- The voice and model endpoints are new Host routes; if they report unavailable right after this update, restart DSH once (a page refresh alone may keep the old Host process).

## Import from Heptabase

- On the outer box canvas, use **导入 / Import** in the toolbar.
- The dialog reads the local Heptabase database read-only from `~/Library/Application Support/project-meta/hepta.db` (macOS; Windows/Linux candidates are also checked). Only whiteboard names and counts are read until you confirm.
- Pick one or more whiteboards, then **导入选中 / Import selected**. Nested whiteboards come along automatically as child boxes; card positions, colors, note text, nested boxes, and card-to-card connections are converted.
- New boxes are placed below the existing outer boxes and the viewport jumps to them; drag them wherever you like.
- Importing the same board twice creates a second copy.
- Current limitations: Heptabase sections, mind maps, standalone text, images/web/PDF cards, and connections involving those elements are not imported yet. Card sizes become Inkboard's fixed card size.

If the import says the local data is unavailable, close Heptabase or retry; the database is opened read-only and never modified.

## Export to Markdown

- **导出 / Export** in the toolbar offers two shapes, both rendered by the Host from the document you are looking at (unsaved edits included):
  - **一个 Markdown 文件 / One Markdown file** — the whole space as one document: a table of contents, then a section per board, questions nested under the question they belong to, then cards, shapes, boxes and model figures. Each box line carries its own counts (`— 14 张卡片 · 6 条关系`), and every card lists its own relations (`- → 挂在：…`, `- ← 连着：…`, `- 引用：@…` for what it points at, `- 被 @：…` for what points back, with the board path when it comes from another board).
  - **每块白板一个文件 / One file per board** — a `.zip` with `index.md` plus one folder per box level, so the file tree mirrors the box hierarchy.
  - Tick **带上卡片图片 / Include card images** to ship card images too. Because image bytes live beside the document, this always produces a `.zip` with an `assets/` folder; the Markdown references each image with a path relative to its own file (`assets/…` at the top level, `../assets/…` one folder down).
- Card bodies keep their line breaks (single newlines become Markdown hard breaks), titles fall back to the first body line, and metadata such as type, colour and source follows each card as an italic line. Board headers count cards, shapes, questions, relations and model figures, so a box's size is readable without opening it.
- The same rendering is available from the Host at `POST /api/inkboard/export` with `{ "format": "md" | "zip", "doc": … }`, and from the CLI (below).

## Use it from another AI (MCP or CLI)

Both doors read the same file the plugin writes, `~/.dsh/inkboard/boards.json` (`$DSH_HOME` respected), and validate every write with the Host's own document sanitiser.

### MCP server

`mcp/server.js` is a dependency-free stdio MCP server.

```json
{
  "mcpServers": {
    "inkboard": {
      "command": "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness",
      "args": ["/Users/<you>/.dsh/bots/workspace/dsh-inkboard/mcp/server.js"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

- Read tools: `inkboard_boards`, `inkboard_read_board`, `inkboard_read_card`, `inkboard_search`, `inkboard_export_markdown`.
- Write tools — `inkboard_create_card`, `inkboard_update_card`, `inkboard_link_cards` — are hidden and refused unless the server starts with `--write` (or `INKBOARD_MCP_WRITE=1`). The open page keeps the document in memory, so after an outside write, refresh the whiteboard before editing there.
- Any Node.js 22+ works too: `node mcp/server.js`. Run `inkboard mcp` to print the block above with absolute paths filled in.

### CLI

```bash
inkboard boards                     # the box tree with counts
inkboard board 我的白板              # cards, question levels, sources, relations
inkboard card 完美主义               # one card with incoming and outgoing relations
inkboard search 拖延                # search titles and bodies, with board paths
inkboard export --out ~/Desktop     # one Markdown file
inkboard export --split --out ~/Desktop/inkboard   # one file per board
inkboard export --images --out ~/Desktop/inkboard  # also copy card images into assets/
inkboard create --board 我的白板 --title "新想法" --type question
inkboard link --from 完美主义 --to 为什么拖延 --rel answers
inkboard mcp                        # MCP client configuration
```

Add `--json` for machine-readable output. Reads need no flags; writes print a reminder to refresh any open page.

## Sources (WeRead, Dedao Brain, Obsidian, files, MCP)

**输入源 / Sources** opens as icons. Click one and that source takes the panel; **全部来源 / All sources** goes back. WeRead, once connected, opens straight onto the cover shelf instead of a nested accordion.

### 得到大脑 / Dedao Brain

- Official OpenAPI at `https://openapi.biji.com`. Create an app on [the open platform](https://www.biji.com/openapi), then paste the Client ID (`cli_…`) and API key (`gk_…`). Both are verified with one live list call, stored only in `sources.json` (mode 0600), and never sent back to the page.
- **读取知识库 / Load bases** lists knowledge bases, not every note. The list opens on **未拉取 / Not pulled**. Tick the bases to pull; each one becomes its own card box on the outer page. A later sync adds only notes that are not already in that box, up to 40 per pull. This side only reads.

### 微信读书 / WeRead

- WeRead publishes an official Agent Skill with a personal API key (`wrk-…`). The panel walks the two steps: ① copy `npx skills add Tencent/WeChatReading -g`, ② open `https://weread.qq.com/r/weread-skills`, paste the key, **保存并验证**. The key is verified with one live call before it is saved.
- The key is written to `~/.dsh/inkboard/sources.json` with mode `0600` and is **never sent back to the page**; the UI only sees a masked hint such as `wrk-ZX0B…pQAA`. The Host calls `https://i.weread.qq.com/api/agent/gateway` directly, so the browser never holds the key.
- Setup is one-time: once a key is saved, ① and ② fold away behind **配置 / Setup** and the panel becomes the sync surface. The key row keeps **配置** and **断开 / Disconnect**.
- **读取书架 / Load shelf** shows books as cover cards, not a text list. The shelf opens on **未拉取 / Not pulled**; **已拉取 / Pulled** is a separate tab. Each card shows when it was last pulled into the board, and when WeRead last recorded a note. Covers are proxied from WeRead (`cdn.weread.qq.com` only) and never stored as a raw URL on the page.
- Pull options: highlights and thoughts are on by default. Popular highlights (the 20 passages many readers marked) and one page of public reviews are optional. Bookmarks have a count only; WeRead does not export their contents.
- Syncing a book again adds only cards that are not already on that board. Existing cards, lines and layout stay put. A sync that finds nothing new says so and does not rearrange the board.
- Before anything is written, a preview states what will be created: `将新建 2 个卡片盒` with one line per book (`好好思考 — 560 张卡片`). The action lives in the dialog footer, always visible, and reads `同步 N 本书 / Sync N books`; with nothing ticked it is disabled.
- A sync always lands on the outer card-box page: the page jumps back there, selects the new box and centres it on screen. The result is merged into the open page directly (the pending save is flushed first), so a synced box cannot be lost to an in-flight browser save.
- **同步 / Sync** turns each chosen book into a **card box** on the outer card-box page. The box keeps the book cover.
  - highlights become yellow cards, grouped by chapter and ordered left to right; the chapter name sits on the card,
  - a personal thought becomes a blue card to the right of the highlight it quotes, with a `挂在` line drawn between them,
  - syncing the same book again adds only new cards and missing lines. If you have not moved that book's cards, it is rearranged into chapter columns.
- Extraction of people, concepts and arguments is left to the model: pull the raw material here, then use **拆解** or an agent to name and link them.

### Others in the same panel

- **Obsidian** — jumps to the export menu's *Send to Obsidian*, which writes into your local vault.
- **拖文件 / Drop files** — `.md`, `.txt`, `.json` dropped on the canvas become cards.
- **给其他 AI / MCP & CLI** — `inkboard mcp` prints the configuration block to paste into another AI client.
- **给 Codex** — the toolbar button copies a prompt for the board you are looking at. Paste it into Codex or Grok Build. Both already have a read-only Inkboard MCP entry on this machine; a new session picks it up. If cards are selected, the prompt names those cards.
- **Chrome 摘录** — the unpacked extension in `chrome/` saves the current page as one or two cards. It keeps the link, selected text, and a few sentences; it does not import the whole page. Chrome must load that folder once, and the native host `com.quanyi.inkboard` must be installed. If the whiteboard is open, refresh after saving.

## Bring outside text in

The whiteboard has one intake pipe, so a source needs no bespoke integration: whatever can produce Markdown, plain text, or a small JSON list can become cards.

- **Drop a file** on the whiteboard: `.md`, `.markdown`, `.txt`, `.json`, `.csv`, `.log` (or anything the browser labels `text/*`). The Host parses it, the page inserts the cards itself, so nothing depends on the next save.
- Parsing rules:
  - Markdown → one card per heading (`#`…`######`); the text under it becomes the body. Headings inside fenced code blocks do not split.
  - A document with YAML frontmatter `title:` becomes one card titled that way, with the whole body.
  - Plain text → one card per paragraph (blank line); the first line becomes the title.
  - JSON → an array (or `{cards: […]}`) of `{title, body}`; bare strings count as bodies.
- Re-importing the same file skips cards whose title and body are already on the board, so a repeated sync does not double anything. New cards land to the right of what is already there.
- Each imported card records its origin as the card source (the file name, or `source` given by a tool), which the Markdown export prints as `来源：《…》`.
- Other doors to the same pipe: `inkboard import <file> [--board 名称] [--color yellow]`, and the MCP tool `inkboard_import` (needs `--write`), which takes Markdown, text, or JSON directly.

This is the general answer to "connect the whiteboard to X": anything that can write a file or call an MCP tool feeds the board, and anything that can read MCP or Markdown takes from it.

## Send to Obsidian

- The export menu has **发送到 Obsidian / Send to Obsidian**. Vaults are discovered from Obsidian's own config (`~/Library/Application Support/obsidian/obsidian.json` on macOS, the Roaming folder on Windows, `~/.config/obsidian` on Linux), so opening Obsidian once is enough for the list to appear.
- Pick a vault, keep or change the folder name (default `Inkboard`), then **写入这个库 / Write to this vault**. It writes `index.md`, one Markdown file per board in a folder per box level, and — when **带上卡片图片** is ticked — an `assets/` folder with the card images the Markdown references.
- Only vaults Obsidian has registered are writable, and a folder that tries to escape the vault (`../`) is clamped back inside it. Re-sending overwrites the files it wrote before; handwritten notes elsewhere in the vault are never touched.
- The same renderer as the zip export is used, so relations, question nesting and box counts come along unchanged.

## Storage

- Host copy: `~/.dsh/inkboard/boards.json`, served at `/api/inkboard/state`.
- Browser mirror: `localStorage["dsh.inkboard.doc.v1"]`, used when the Host route is unavailable.
- The sidebar layout itself (which tab is open) is stored by DSH separately.

## Limits

This version has no text import/splitting and no cross-board canvas connections yet; cross-board references are recorded as @-mentions and shown under **双向链接**. Nesting is a tree: a box belongs to one parent box. Cards keep the size you drag them to; resize state is stored per card. Everything lives on a single infinite canvas per board. The left-rail page and the right-sidebar tab do not live-sync while both are open; use one surface at a time if you are editing. Connection styles are part of the document and are mirrored locally and in the Host store.
