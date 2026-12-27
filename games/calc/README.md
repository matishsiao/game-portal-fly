# 離線計算機

可離線使用的計算機：四則運算、括號、百分比與計算紀錄。規格見 [spec.md](spec.md)，共通要求見 [`games/spec.md`](../spec.md)。

## 指令

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 開發模式，提供 `src/`，不啟用 Service Worker。網址 `http://localhost:5173/` |
| `npm run build` | 建置到 `dist/` |
| `npm run preview` | 建置並以 `dist/` 啟動，啟用 Service Worker |
| `npm run preview:https` | 同上但使用 HTTPS（mkcert 憑證），供手機透過區網測試 |
| `npm test` | 單元測試 |
| `npm run icons` | 重新產生 `src/icons/` 圖示 |
| `npm run art` | 從 `design/` 重新產生 `src/img/`，並從 `shared/ui/` 更新 `src/js/ui.js` 與圖示（需要本機 Chrome） |

## 專案結構

```
src/
  index.html, manifest.webmanifest, icons/, sw.js
  img/                  標題小圖、按鈕圖示與空白狀態的角色（由 scripts/make-art.mjs 產生）；ui/ 為共用介面套件的圖示
  css/base.css          工具共用樣式：按鈕、頂部列、卡片、對話框（與另一個工具逐字相同）
  css/style.css         本工具樣式
  js/app.js             畫面、按鍵與鍵盤、計算紀錄
  js/calc.js            算式編輯與求值（純邏輯）
  js/storage.js         計算紀錄的本機儲存
  js/shell.js           工具共用外殼：主題、返回大廳、離線狀態、確認對話框（與另一個工具逐字相同）
  js/ui.js              小房子與主題按鈕（共用介面套件 shared/ui/ui.js 的複本）
  js/playlog.js         遊玩歷程與帳號凍結（大廳 src/playlog.js 的複本）
design/                 設計圖原稿（不隨網站散布）
scripts/                build、serve、make-icons、make-art
tests/                  node:test 單元測試
```

## 部署（GitHub Pages）

隨遊戲大廳一起部署，網址：<https://matishsiao.github.io/game-portal-fly/calc/>。

## 選用：手機透過區網測試 HTTPS

做法見[密碼偵探的說明](../codebreaker/README.md#選用手機透過區網測試-https)。
