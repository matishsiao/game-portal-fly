# 離線錄音程式

可離線使用的錄音程式：錄音、播放、即時聲波與分貝，下載 WAV 或 M4A；可分析聲音（雜訊、消波、前景／背景、頻譜、聲譜圖等）並編輯。規格見 [spec.md](spec.md)，共通要求見 [`games/spec.md`](../spec.md)。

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
  js/app.js             畫面、錄音與播放流程、列表、下載與分享
  js/audio.js           分貝、WAV 檔頭、波形縮減、格式與檔名（純邏輯）
  js/capture.js         麥克風錄音（AudioWorklet 與 MediaRecorder）
  js/capture-worklet.js 音訊擷取 AudioWorklet
  js/wave.js            聲波繪製
  js/editor.js          分析與編輯畫面
  js/edit.js            可復原的編輯緩衝（純邏輯）
  js/dsp.js             分析與效果的運算（純邏輯）
  js/dsp-worker.js      在背景執行 dsp.js
  js/storage.js         IndexedDB 錄音檔與大廳摘要
  js/shell.js           工具共用外殼：主題、返回大廳、離線狀態、確認對話框（與另一個工具逐字相同）
  js/ui.js              小房子與主題按鈕（共用介面套件 shared/ui/ui.js 的複本）
  js/playlog.js         遊玩歷程與帳號凍結（大廳 src/playlog.js 的複本）
design/                 設計圖原稿（不隨網站散布）
scripts/                build、serve、make-icons、make-art
tests/                  node:test 單元測試
```

## 部署（GitHub Pages）

隨遊戲大廳一起部署，網址：<https://matishsiao.github.io/game-portal-fly/recorder/>。

## 選用：手機透過區網測試 HTTPS

麥克風只在 HTTPS 或 `localhost` 下可用，手機測試必須使用 HTTPS。做法見[密碼偵探的說明](../codebreaker/README.md#選用手機透過區網測試-https)。
