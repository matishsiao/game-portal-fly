# 遊戲介面翻新指南

把一款遊戲的介面換成與大廳、滾滾解謎相同的風格。樣板是數獨（盤面類）、成語填字（盤面加文字）與自然探險（題目與閱讀類）；要求以 [`games/spec.md`](spec.md)「共用介面套件」為準，本文件只寫做法。

## 原則

- 只改外觀：規則、題庫、計分、獎勵、存檔格式、網址、`<目錄>.save`／`<目錄>.stats` 都不變；原有功能與資訊全部保留。
- 專注優先：先確定盤面、題目與作答區比舊版清楚，再處理裝飾。
- 操作步驟不得增加；按鈕 id、鍵盤快捷鍵與 `aria-label` 不變。
- 每人只改自己的 `games/<目錄>/`，見「同時進行時不互相影響」。

## 共用套件有什麼

| 檔案 | 內容 |
| --- | --- |
| `shared/ui/ui.css` | 主題色、背景、按鈕、首頁、頂部列、工具列、暫停、分頁、卡片、進度條、空白狀態、對話框、結算、統計、小螢幕與橫向、減少動態效果 |
| `shared/ui/ui.js` | `uiIcon()` 圖示、`pips()` 難度星星、`winHead()` 結算主角與徽章、`emptyState()` 空白狀態、`themeButton()` 首頁主題按鈕 |
| `shared/ui/img/` | 35 個介面圖示（每個約 3 KB），只有用到的會複製到遊戲 |
| `scripts/sync-ui.mjs` | 複製到遊戲：`npm run sync:ui -- <目錄>` |
| `scripts/make-ui-art.mjs` | 設計圖轉成網頁用圖片：`npm run art:ui -- <目錄>` |
| `tests/hero.browser.mjs` | 以 Chrome 檢查首頁標題、主題按鈕與主圖主角不重疊（11 種畫面大小加瀏海）；`npm run test:update` 會執行，自動涵蓋已採用的遊戲 |
| `tests/lobby-home.mjs` | 左上角小房子的流程（`FLOWS` 每款一筆），`test:update` 以 Chrome、`test:webkit` 以 WebKit 執行 |
| `tests/art-text.webkit.mjs` | 以 WebKit 檢查主圖上的字落在字塊中央；`npm run test:webkit` 會執行，自動涵蓋已採用的遊戲 |
| `scripts/art-text.mjs` | 把字變成主圖用的向量路徑：`npm run art:text -- <字> <x> <y> <字級>` |
| `tests/ui.test.mjs` | 檢查複本一致、圖示不缺不多、圖片路徑、600 KB 上限、主題色對比度；自動涵蓋已採用的遊戲 |

常用類別：

| 用途 | 類別 |
| --- | --- |
| 白色按鈕，加顏色 | `.btn`，再加 `.go`（橘，主要動作）、`.main`（主色）、`.pink`、`.danger`、`.gold` |
| 首頁 | `.hero`、`.hero-art`、`.hero-title`、`.continue-btn`、`.section-title`、`.difficulty-btn`、`.reward-note`、`.home-links`（5 或 6 個入口加 `.many`） |
| 頂部列 | `.game-bar`、`.bar-btn`、`.game-info` 加 `.info-line`；其他頁面用 `.bar-title`、`.bar-count` |
| 遊戲中 | `.play-area`（加 `.split` 時橫向左右排列）、`.controls`、`.game-message`、`.tools`、`.tool-btn`、`.tool-badge`、`.tool-state`、`.pause-cover` |
| 清單與資料 | `.tabs`／`.tab`、`.card`、`.progress-bar`、`.empty`、`.field`、`.stats-table`、`.result-list` |
| 對話框 | `.dialog`（結算加 `.win`）、`.modal-body`、`.fine`、`.menu-list`、`.modal-actions` |

可用圖示：`back`（返回箭頭）、`book`、`cards`、`check`、`clipboard`、`clock`、`erase`、`eye`、`flag`、`gift`、`grid`、`hint`、`home`（只用於回到大廳）、`info`、`lock`、`menu`、`mix`、`moon`、`notes`、`pause`、`play`、`puzzle`、`restart`、`rules`、`search`、`sleep`、`source`、`sparkle`、`star`、`start`（回遊戲首頁）、`stats`、`sun`、`theme`、`today`、`trophy`、`undo`、`wrong`。

## 套用步驟

1. **截下舊版**：在 320、375、768 CSS px 寬與桌面截首頁、遊戲中、結算，並記下盤面格子的大小（`getBoundingClientRect()`）、題目字級與 `src/` 的大小，之後逐項比較。
2. **先改規格**：更新 `games/<目錄>/spec.md` 的「外觀」（主色、主圖、盤面顏色的意義）。
3. **產生設計圖**：依「素材規格」畫 `hero`、`bg`、`poses` 三張，存到 `games/<目錄>/design/`，執行 `npm run art:ui -- <目錄>`。
4. **取得套件**：執行 `npm run sync:ui -- <目錄>`，得到 `src/css/ui.css`、`src/js/ui.js` 與 `src/img/ui/`。
5. **改 `index.html`**：在 `css/style.css` 之前載入 `css/ui.css`；依樣板替換首頁主圖、按鈕圖示、頂部列、暫停畫面；更新兩個 `theme-color`。id 全部保留。
6. **改 `app.js`**：引入 `ui.js`；`openModal()` 加上 `className` 與選單項目的 `icon`；結算使用 `winHead()`，空白清單使用 `emptyState()`，難度按鈕使用 `pips()`；切換主題時呼叫 `themeButton(els.themeBtn, theme)`，不要自己寫按鈕文字。
7. **重寫 `style.css`**：只留主題色（`--t-*`）、盤面與該遊戲特有的畫面；`ui.css` 已有的規則全部刪除，不要在舊樣式上疊加。
8. **再執行一次 `npm run sync:ui -- <目錄>`**：圖示依 `img/ui/名稱.webp`、`uiIcon('名稱')` 與 `icon: '名稱'` 的字串收集，名稱不可用變數組成。
9. **檢查**：依「檢查清單」逐項完成。

### 左上角小房子（回到大廳）

規則見 [`games/spec.md`](spec.md)「大廳整合介面」。步驟：

1. 首頁放在 `<header class="hero">` **前面**，其他畫面放在 `.game-bar` 的第一個，內容完全相同：

   ```html
   <a class="bar-btn lobby-home" href="../" aria-label="回到大廳" hidden><img class="ico" src="img/ui/home.webp" alt="" width="96" height="96" draggable="false"></a>
   ```

2. 刪除首頁的 `#portal-link`、遊戲中的 `#home-btn` 與 `setupPortalLink()`；`init()` 改呼叫 `setupLobbyHome(persist)`。`persist` 為立即存檔的函式；會遺失內容時先詢問，使用者選擇留下就回傳 `false`。
3. 選單的「回首頁」改成 `{ label: '回遊戲首頁', value: 'home', icon: 'start' }`。
4. 子頁面在小房子後面放返回箭頭：`<button type="button" class="bar-btn" aria-label="返回<遊戲名稱>首頁">` 加 `img/ui/back.webp`。
5. 在 `tests/lobby-home.mjs` 的 `FLOWS` 加上開始一局、操作一步與子頁面的動作，Chrome 與 WebKit 都會檢查位置相同、回大廳再接著玩的進度相同。

- 標題自動往右讓位並與小房子同高，五個字以上在 320 CSS px 會碰到主題按鈕，須在標題中加 `<br>` 分成兩行。
- 兩側都有按鈕的頂部列在 320 CSS px 只剩約 100 CSS px 給標題與數量，數量只留數字（做法見成語填字的 `.count-label`）。

### 主題色

```css
:root {
  --t-bg: #e0f6ec;            /* 頁面底色，也是狀態列附近的顏色 */
  --t-surface-2: #e2f3ea;     /* 次要底色（資料表、進度條） */
  --t-face-2: #eaf8f1;        /* 白色按鈕下緣的顏色 */
  --t-lip: #9ad2b8;           /* 白色按鈕與卡片的厚邊 */
  --t-text: #163f2e;          /* 主要文字 */
  --t-text-muted: #446a59;    /* 次要文字 */
  --t-accent: #14713f;        /* 連結與鍵盤焦點 */
  --t-c1: #2a9a62;            /* 主色上緣 */
  --t-c2: #1a7a4a;            /* 主色下緣，白字對比度 4.5：1 以上 */
  --t-c3: #0f5733;            /* 主色厚邊 */
  --t-hero-text: #12583a;     /* 首頁副標題 */
  /* 深色模式：--t-bg-dark、--t-surface-dark、--t-surface-2-dark、--t-face-1-dark、
     --t-face-2-dark、--t-lip-dark、--t-text-muted-dark、--t-accent-dark、--t-night（背景圖的夜色） */
}
```

- 深色主題色寫在 `:root` 即可，由 `ui.css` 切換；盤面自己的顏色才需要寫 `@media (prefers-color-scheme: dark)` 與 `[data-theme="dark"]` 兩份。
- 對、錯、提示、選取與相同字等語意顏色不得換成主色。

### 對話框

```js
openModal({ title: '完成！', className: 'win', html: `${winHead([`${uiIcon('trophy')}新紀錄`])}<dl class="result-list">…</dl>` });
```

- 捲動的是 `.modal-body`，不是 `.dialog`；開啟時把 `modalBody.scrollTop` 設為 0。
- `openModal()` 每次都要重設 `.dialog` 的 `className`，否則結算的樣式會留到下一個對話框。

## 素材規格

| 檔案（`design/`） | 設計圖 | 產生的檔案（`src/img/`） | 內容 |
| --- | --- | --- | --- |
| `hero.webp` | 1536 × 1024 | `hero.webp`，1152 × 768 | 大廳卡片的主角物件，集中在右下；左半與上方 25% 留空給標題 |
| `bg.webp` | 1024 × 1536 | `bg.webp`，寬 780 | 很淡的場景，只在最下方有積木與草叢，中間留空 |
| `poses.webp` | 1536 × 1024，洋紅底 `#FF00FF` | `win.webp`、`rest.webp`、`think.webp`，336 × 336 | 同一個角色三格：拿獎盃、睡覺、思考 |

- 首頁把主圖依高度縮放並靠右下，上方保留 56 CSS px 給主題按鈕，標題在左、主角在右。設計圖上方 22% 不得有主角的任何部分（淡淡的雲可以），標題那一側（左邊 40%）也要留空；飛在空中的小物件最容易碰到標題。
- 三張合計約 70～90 KB；整個套件合計約 140～180 KB，上限 600 KB。
- 產生 `hero` 與 `poses` 時附上 `design/card-<目錄>.webp`（大廳卡片）當參考圖，材質、光源與主角才會一致。
- 圖中不得有文字與數字；需要時以 `<svg class="hero-art" viewBox="0 0 1536 1024" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">` 疊上，座標與設計圖相同。裡面只放向量路徑，**不可用 `<text>`**：
  1. 量出每個空白方塊在設計圖上的中心座標。
  2. 執行 `npm run art:text -- <字> <x> <y> <字級>`，把印出的 `<path>` 貼進 SVG（保留 `data-at`，檢查會用到），顏色以 `fill` 設定。數獨為字級 92，成語填字為 150。
  3. 執行 `npm run test:webkit`。
  - 可用的字在 `shared/ui/art-glyphs.json`（英文字母、數字、運算符號與「一諾千金」），需要其他字時請維護者以 `scripts/make-art-glyphs.py` 加入。
- 提示詞不得提及任何現有遊戲、角色或畫家。可沿用的句型：

  ```text
  Wide 3:2 landscape illustration (1536x1024), home banner of a <game type>. Match the attached reference image exactly in
  material, lighting and colors: glossy rounded plastic toy blocks, soft light from upper left, no outlines, <theme> gradient.
  Keep the same main objects: <objects>. Composition: all objects grouped in the lower right half on a low block platform;
  the whole left half and top 25% is calm empty sky. All tiles are completely blank. No text, no letters, no numbers, no logos.
  ```

  ```text
  A sheet of 3 separate pictures side by side on a completely flat pure magenta #FF00FF background, landscape 1536x1024,
  three equal columns, each picture centered in its own column with wide margins, nothing touching or crossing columns,
  no cast shadow on the background. <character>. Column 1: jumps happily holding a small gold trophy. Column 2: sleeps
  peacefully. Column 3: thinks with one hand on its chin, looking up. No text, no letters, no numbers.
  ```

- 角色本身是紅紫色時，洋紅底會被一起去除；改畫其他顏色的角色。

## 檢查清單

- [ ] 320、375、768 CSS px 寬與桌面、手機橫向，淺色與深色都截圖看過，沒有水平捲動。
- [ ] 首頁的標題、副標題、主題按鈕與主圖主角互不重疊、不緊貼（320、375、768 寬與手機橫向），`node --test tests/hero.browser.mjs` 通過。
- [ ] 主圖上的字落在字塊中央，`npm run test:webkit` 通過（macOS，與 iPhone 的 Safari 相同引擎）。
- [ ] 首頁、遊戲中、子頁面的小房子位置相同；各按一次回大廳再接著玩，進度相同；離線也能回大廳。
- [ ] 375 × 667 與 320 × 568 的盤面格子、題目字級、可見行數不小於舊版。
- [ ] 實際玩完一局：答對、答錯、提示、復原、暫停、選單、結算；學習遊戲另確認 `games.rewards` 內容。
- [ ] 說明、統計（有紀錄與沒有紀錄）、空白清單、出題失敗與存檔損毀的提示都看過。
- [ ] 可按的東西至少 44 × 44 CSS px；盤面格子依該遊戲規格。
- [ ] 對錯與選取除了顏色，還有符號、文字或外框。
- [ ] 只用鍵盤可以完成一局，焦點看得見；只有圖示的按鈕有 `aria-label`，裝飾圖片 `alt=""`。
- [ ] 「減少動態效果」開啟時沒有跳動；沒有持續播放的動畫（出題中的轉圈除外）。
- [ ] 從線上舊版玩到一半再更新：存檔、統計、設定、`games.rewards` 完全相同，「繼續遊戲」可接著玩。
- [ ] 離線重新整理後可以開新局，圖片都有顯示。
- [ ] 6 倍 CPU 降速下，按鍵反應與首次顯示和舊版比較。
- [ ] 根目錄 `npm test`、`npm run test:update`、該遊戲的 `check:puzzles` 全部通過。
- [ ] 和滾滾解謎、大廳並排比較過。

## 常見錯誤

- **直接改複本**：改 `src/css/ui.css` 會被下一次同步覆蓋，測試也不會過。遊戲特有的調整寫在 `style.css`。
- **圖示沒有複製**：名稱用變數組成，同步工具找不到。每個名稱都要在原始碼完整出現一次。
- **盤面變小**：厚邊、陰影與 44 CSS px 的按鈕會吃掉高度。成語填字第一次改完，375 × 667 的盤面高度從 314 變成 262 CSS px；後來把線索標籤的觸控區改成透明邊、縮小矮螢幕的間距才恢復。每次調整後重新量。
- **厚邊被裁掉**：可捲動的容器要留 `padding-bottom` 5 CSS px，上方有徽章時也要留空間。
- **主圖上的字歪掉**：疊字的 SVG 與 `img` 都要用 `.hero-art`，`viewBox` 與設計圖同為 1536 × 1024。
- **電腦正常、iPhone 上字偏上**：用了 `<text>` 並把 `dominant-baseline` 寫在外層。Chrome 會把它繼承給 `<text>`，WebKit 不會，字就落在基線上（偏上約 0.35 個字級）。一律改用 `npm run art:text` 的向量路徑。
- **第一次作答時停頓**：中文第一次以 800 或 900 字重出現時，瀏覽器要重新找字型。作答後才出現的大段中文（結果、解說、標籤）最多用 700。實測（桌面 Chrome、6 倍降速、第一次作答的中位數）：自然探險 174 → 41 毫秒；數獨、成語填字、滾滾與大廳改成 700 沒有明顯差異（多在 10 毫秒內），維持原樣；套件的對話框與按鈕也不用改。
- **iPhone 上圖片變形**：`aspect-ratio` 加上外框的容器裡，WebKit 會把圖片的 `height: 100%` 算成含外框的高度。圖片改用 `position: absolute; inset: 0`。
- **主角碰到標題或主題按鈕**：先檢查設計圖的留白；仍不夠時在 `style.css` 調大 `.hero { --clear: … }`，主角會縮小，不要移動標題或按鈕。
- **閱讀區套上亮面樣式**：題目與選項用米白底、細框、沒有漸層，做法見自然探險的 `style.css`。
- **平板橫向題目拉太寬**：`ui.css` 在橫向取消了 `.game` 的寬度上限，沒有使用 `.split` 的遊戲要自己加回來（自然探險為 760 CSS px）。
- **矮螢幕的規則只看寬度**：375 × 667 與 375 × 812 寬度相同，要用 `max-height` 分開。

## 同時進行時不互相影響

- 每人一個分支、一個 PR，只改 `games/<目錄>/`。採用套件不需要在任何共用清單登記，測試會自動找到；只有 `tests/lobby-home.mjs` 的 `FLOWS` 要加上自己的一筆。
- 下列檔案由一位維護者負責，其他人不改：`shared/ui/`、`scripts/sync-ui.mjs`、`scripts/make-ui-art.mjs`、`tests/ui.test.mjs`、`tests/hero.browser.mjs`、`tests/art-text.webkit.mjs`、`games/ui-guide.md`、`games/spec.md`、根目錄 `package.json`、`README.md`、`AGENTS.md` 與大廳 `src/`。
- 缺少圖示或共用樣式時，先在自己的 `style.css` 或 `src/img/`（不要放進 `src/img/ui/`）解決，並在 PR 說明；兩款以上需要時，由維護者加進套件，單獨開 PR 並執行 `npm run sync:ui` 更新所有遊戲。
- 分支期間套件有更新時，先合併 `main`，再執行 `npm run sync:ui`。

### 建議分組

| 組別 | 遊戲 | 放在一起的理由 | 工作量（數獨為 1） |
| --- | --- | --- | --- |
| 甲：盤面益智 | 數學填字、數字連線、密碼偵探 | `index.html` 與 `app.js` 的結構和數獨幾乎相同 | 1 ＋ 1 ＋ 1.5 |
| 乙：護眼問答 | 奧數挑戰、社會科學、作文工坊 | 沿用同一套護眼閱讀規則，樣板是自然探險 | 1 ＋ 1.5 ＋ 2 |
| 丙：英文 | 英文單字連線、英文單字拼圖 | 單字卡、字母方塊與學習進度的畫面相近 | 2 ＋ 1.5 |
| 丁：工具 | 計算機、錄音程式 | 共用逐字相同的 `shell.js` 與 `base.css`，必須同一人改 | 1.5（合計） |
| 戊：口袋地城 | 口袋地城 | 畫面最多、風格不同，先由擁有者確認做法 | 5 以上 |

甲、乙、丙、丁可以同時開始。每組先完成第一款並給擁有者看過，再做同組其他遊戲。

## 其餘遊戲的建議

目前 15 款中，滾滾解謎、數獨、成語填字、自然探險已完成，其餘 11 款如下。工作量以數獨為 1。

### 數學填字（甲，工作量 1）

- **主色**：橘 `#f58a2c`；白字放在較深的 `--t-c2`（例如 `#c2560a`）才有 4.5：1。
- **主圖**：大廳卡片的橘框白色方塊盤與鉛筆，數字與運算符號用 `npm run art:text` 的向量路徑疊上。
- **特別保留**：算式格與空格的分辨、可用數字的剩餘數量、橫直算式的高亮。
- **風險**：主色與橘色主要按鈕相近，首頁「開始」與頂部列要用深淺區分；盤面最大時格子最小，先量 320 CSS px 寬。

### 數字連線（甲，工作量 1）

- **主色**：青綠 `#12b5a8`。
- **主圖**：大廳卡片的青綠盤面、彩色圓點與連線。
- **特別保留**：各組線的顏色與端點上的數字、點選與拖曳兩種畫線方式及其即時反應、10 × 10 盤面每格至少 34 CSS px。
- **風險**：盤面不可加厚框或左右留白；不要在每一格加陰影，拖曳時會掉格。改完用 6 倍降速拖曳比較。

### 密碼偵探（甲，工作量 1.5）

- **主色**：藍灰 `#5d6f94`，保留黃銅與鋼的偵探感。
- **主圖**：大廳卡片的保險箱、偵探帽與放大鏡。
- **特別保留**：9 種帶編號的密碼顏色、猜測紀錄（「● 全對」「○ 位置錯」與 ⚠ 說明）、筆記的排除標記；輸入列與調色盤至少 44 × 44、紀錄中的顏色至少 28 × 28 CSS px。
- **風險**：紀錄區很高，按鈕加厚邊後可見列數會變少；主色偏灰，按鈕容易像停用，需要拉高明度差。

### 奧數挑戰（乙，工作量 1）

- **主色**：藍紫 `#6c74e0`。
- **主圖**：大廳卡片的幾何積木與金牌。
- **特別保留**：護眼閱讀規則的原始定義在它的規格「外觀」，自然探險、社會科學與作文工坊都引用；只更新首頁與工具列的描述，閱讀區數值不改。
- **風險**：題目的示意圖（SVG）使用現有的文字與線條顏色，改變數名稱時要一起檢查深色模式。

### 社會科學（乙，工作量 1.5）

- **主色**：磚橘 `#d9714a`。
- **主圖**：大廳卡片的地球儀、牌樓與卷軸。
- **特別保留**：知識卡、時間軸排序題與分類題、示意圖的文字替代說明。
- **風險**：題目與資料段落比自然探險長，捲動區高度不可減少；示意圖（SVG）的線條與標示在深色模式要看得清楚。

### 作文工坊（乙，工作量 2）

- **主色**：玫瑰紅 `#ef6277`。
- **主圖**：大廳卡片的筆記本與筆。
- **特別保留**：「待練習」「寫作小卡」「換你寫寫看」、草稿每次輸入立即保存與保存失敗的提示、自我檢查表。
- **風險**：鍵盤彈出時可用高度只剩一半，頂部列與工具列要能縮小；輸入區不得有背景圖。主色與錯誤的紅色相近，錯誤要靠符號與文字分辨。

### 英文單字連線（丙，工作量 2）

- **主色**：天藍 `#25b8d8`。
- **主圖**：大廳卡片的行李箱與兩張單字卡。
- **特別保留**：左右兩欄的配對與連線、分類選單、學習進度、單字本、發音按鈕、例句字級。口袋地城會讀取 `words.book`，格式不變。
- **風險**：首頁已經有自己的 `.hero`，和套件的類別同名，要先改名或移除舊規則；畫面種類多，逐一列表再改。

### 英文單字拼圖（丙，工作量 1.5）

- **主色**：紫 `#9a5cf0`。
- **主圖**：大廳卡片的彩虹字母方塊與喇叭，字母用 `npm run art:text` 的向量路徑疊上。
- **特別保留**：只用點按（不使用拖曳）、字母方塊的排列、長單字不換行、發音按鈕。
- **風險**：主色和「困難」的紫色相近；字母方塊在 320 CSS px 寬最擠，厚邊與間距要縮小。

### 計算機（丁，與錄音程式合計 1.5）

- **主色**：深藍 `#2c4aa0`。
- **主圖**：不放大型主圖，開啟後直接看到按鍵；標題列用小圖即可。
- **特別保留**：以清楚好用為先。按鍵大小、位置、算式與結果的字級都不變，按下的反應不可變慢。
- **風險**：`ui.css` 的背景與 `base.css` 會重複，建議只取主題色、按鈕與對話框的外觀寫進 `base.css`，兩個工具同步更新，不一定要採用整個套件。

### 錄音程式（丁，與計算機合計 1.5）

- **主色**：桃紅 `#cf2f9a`。
- **主圖**：同計算機，不放大型主圖；沒有錄音時的空白畫面可放麥克風角色。
- **特別保留**：錄音中的紅色狀態、時間與音量、錄音清單、波形與選取範圍、下載、分享與刪除確認。
- **風險**：主色與「錄音中」的紅色相近，狀態要加文字與形狀；錄音時不得因背景或陰影增加耗電。

### 口袋地城（戊，工作量 5 以上，先確認再動工）

遊戲中的像素畫面、戰鬥操作、按鍵位置都不變。建議做成「像素版的亮面套件」，不套用積木樂園：

- **共用什麼**：版面規則相同（底部按鈕固定的對話框、分頁、44 CSS px 觸控區、按下時下沉、提示訊息的位置），讓玩家不用重新學。
- **不共用什麼**：不載入 `ui.css`。另寫 `pixel-ui.css`，用 2 CSS px 的階梯角取代大圓角、硬邊 4 CSS px 厚邊取代柔和陰影，沒有漸層高光；維持酒紅、深紫、金邊。
- **圖示**：沿用現有像素圖示，缺少的以相同格數與色盤補畫，放大時使用 `image-rendering: pixelated`；不使用套件的玩具圖示。
- **文字**：內文維持系統字型，不改成像素字。
- **順序**：先做首頁與選單，再做結算與獎勵禮包，接著背包與裝備，最後是村莊、房屋與圖鑑。每一步單獨開 PR。
- **第一步的交付**：首頁、背包、結算各一張 375 CSS px 寬的實際畫面，給擁有者選擇後再繼續。
- **風險**：`app.js` 約 5,200 行、樣式約 5,400 行，同一個類別用在多個畫面，改一處可能影響戰鬥畫面；動工前先存下戰鬥畫面的截圖，每一步確認像素完全相同。數值平衡檢查需時較長，只改外觀也要完整執行。
