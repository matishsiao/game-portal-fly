# 離線評量闖關（Exam Quest）

可離線遊玩的學校科目評量遊戲：選科目、年級與考試範圍，自動組成一份 8～32 題的評量，每關 5～8 題，一關一關闖。答錯時給提示並再試一次，答錯過的題目進「訂正關」，全部弄懂後蓋上「訂正完成」。另有交卷才看對錯的模擬考、依 1、3、7、14、30 天間隔出現的錯題複習，以及家長頁。屬於學習遊戲，每作答 10 題判斷一次獎勵，可在口袋地城領獎勵禮包。規格見 [spec.md](spec.md)，共通要求見 [`games/spec.md`](../spec.md)。

- 純靜態網站，不需後端、不需安裝任何 npm 套件（只用 Node.js 內建模組）。
- 需要 Node.js 20 以上（用於建置、測試與本機伺服器）。
- 四科：數學與國語（小四～小六）的題目在 [`data/math/`](data/math/README.md) 與 [`data/chinese/`](data/chinese/README.md)；自然與社會取自[自然探險](../science/)與[社會科學](../social/)的題庫，**不另存一份**，要修正時改原本遊戲的題庫。都由 `scripts/bank.mjs` 在建置時轉換，遊戲依科目載入。

## 指令

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 轉換題庫並以開發模式提供 `src/`，**不啟用** Service Worker。網址 `http://localhost:5173/` |
| `npm run bank` | 只轉換題庫，寫入 `src/data/`（建置產物，不進版本控制） |
| `npm run build` | 轉換題庫並建置到 `dist/`，在 `sw.js` 寫入版本號、版本標籤與預先快取清單 |
| `npm run preview` | 建置並以 `dist/` 啟動，**啟用** Service Worker，用於驗證離線功能 |
| `npm run preview:https` | 同上但使用 HTTPS（mkcert 憑證），供手機透過區網測試（選用） |
| `npm test` | 單元測試：題庫轉換與格式、組卷、作答與訂正、錯題複習、存檔與獎勵、休息提醒 |
| `npm run check:puzzles` | 題庫檢查：格式、提示不洩題、短文與附圖，並列出各科目與年級的題數；接著執行數學的獨立驗算與國語題庫檢查 |
| `node scripts/check-render.mjs [--webkit] [--size 320x568] [--dark] [--subject math,chinese]` | 逐題畫面檢查：以 Chrome（或 macOS 的 WebKit）顯示並作答每一題，檢查文字、附圖、選項與短文；每種組合約 1 分鐘，同時執行最多 3 個 |
| `npm run art:map` | 由 `design/` 的原稿重新產生闖關地圖插圖（macOS） |
| `npm run icons` | 重新產生 `src/icons/` 圖示（macOS） |

## 專案結構

```
src/
  index.html, css/style.css, css/ui.css、js/ui.js、img/ui/（共用介面套件的複本，不得直接修改）, img/, manifest.webmanifest, icons/
  sw.js                 Service Worker 樣板（版本與資源清單由 build 填入）
  data/                 由 scripts/bank.mjs 產生的題庫（不進版本控制）
  js/app.js             畫面、各題型的作答、闖關地圖、模擬考、訂正關、結果、家長頁、休息提醒、離線狀態
  js/game.js            遊戲規則（純邏輯）：作答判定、關卡、訂正、模擬考、存檔驗證
  js/rest.js            休息提醒（與自然探險相同）
  js/storage.js         本機儲存（存檔、統計、每 10 題的獎勵判斷、題目紀錄、評量紀錄、設定）
  js/learnReward.js、js/playlog.js、js/updater.js   大廳共用模組的逐字複本，不得修改
  js/exam/              config（遊戲名稱與常數）、bank（題目查詢）、pick（組卷）、srs（複習日期）、number（填數字）、text（注音與底線）
data/                   math/、chinese/：本遊戲自己的題庫、出題規範與檢查程式
scripts/                bank、bank-rules、build、serve、check-bank、check-render（render-page.js 在頁面內執行）、make-map-art、make-icons
design/                 插圖原稿（不隨網站散布）
tests/                  node:test 單元測試；fixtures/ 為測試用的數學與國語題目，不會出現在遊戲中
```

## 改遊戲名稱

遊戲名稱只寫在 `src/js/exam/config.js` 的 `GAME_TITLE`，建置時會填入網頁標題與 `manifest.webmanifest`。大廳卡片與口袋地城禮包的名稱另在 `src/portal.js` 與 `games/pocketdungeon/src/js/pd/data.js`。

## 新增科目

1. 依規格「題庫格式」把題目放在 `data/<科目>/`。
2. 在 `scripts/bank.mjs` 的來源清單加入科目，執行 `npm run check:puzzles` 與 `npm test`。
3. 交給出題者以外的審題者獨立審查後再提交。

## 部署（GitHub Pages）

上架後本遊戲隨遊戲大廳一起部署，網址：<https://matishsiao.github.io/game-portal-fly/exam/>。推送到 `game-portal-fly` 的 `main` 後，由專案根目錄的 workflow 自動測試、組合並部署；本目錄不另設 GitHub Actions。「出發前檢查」由遊戲大廳統一提供。

## 選用：手機透過區網測試 HTTPS

Service Worker 只在 HTTPS 或 `localhost` 下運作，手機用區網 IP 連到開發機時必須使用 HTTPS。

1. 安裝 mkcert（macOS：`brew install mkcert`），執行一次 `mkcert -install`。
2. `npm run preview:https`。首次執行會產生涵蓋 localhost 與本機區網 IP 的憑證（存在 `.certs/`，已被 git 忽略）；之後重用，過期或 IP 改變時自動重新產生。
3. 在手機安裝並信任 mkcert 的根 CA（路徑會顯示在啟動訊息，即 `mkcert -CAROOT` 下的 `rootCA.pem`）：
   - **iOS**：把 `rootCA.pem` 傳到手機（AirDrop 或郵件）→ 安裝描述檔 → 再到「設定 → 一般 → 關於本機 → 憑證信任設定」開啟該 CA 的**完整信任**。
   - **Android**：「設定 → 安全性 → 加密與憑證 → 安裝憑證 → CA 憑證」（各廠牌路徑可能不同）。
4. 用啟動訊息中的區網網址開啟。

**請勿**把 `.certs/` 或 mkcert 的 `rootCA-key.pem` 提交到版本控制或分享給他人。
