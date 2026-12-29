# 離線口袋地城（Pocket Dungeon）

可離線遊玩的單機復古像素俯視角動作 RPG：建立戰士、弓箭手、法師、盜賊或武僧（各有 4 個基本技能、6 個轉職技能與 5 個被動技能），在村莊整備後進入隨機生成的地城，即時移動、攻擊與閃避，擊敗 Boss 帶回經驗值、金幣與裝備，再挑戰更深的地城。一趟約 5～10 分鐘，角色等級與裝備永久保存。規格見 [spec.md](spec.md)，共通要求見 [`games/spec.md`](../spec.md)。

- 純靜態網站，不需後端、不需安裝任何 npm 套件（只用 Node.js 內建模組）。
- 需要 Node.js 20 以上（用於建置、測試與本機伺服器）。
- 角色、怪物、Boss、地圖與像素圖全部原創，像素圖以程式中的像素資料繪製（`src/js/pd/sprites.js`），不使用外部素材。

## 指令

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 開發模式，提供 `src/`，**不啟用** Service Worker。網址 `http://localhost:5173/` |
| `npm run build` | 建置到 `dist/`，並在 `sw.js` 寫入版本號、版本標籤與預先快取清單 |
| `npm run preview` | 建置並以 `dist/` 啟動，**啟用** Service Worker，用於驗證離線功能 |
| `npm run preview:https` | 同上但使用 HTTPS（mkcert 憑證），供手機透過區網測試（選用） |
| `npm test` | 單元測試：經驗與屬性公式、傷害、裝備與強化、地城生成、碰撞、攻擊範圍、閃避與無敵、怪物（44 種）與 Boss（11 種）行為（回復、進化）、技能（解鎖、技能點、30 個技能的效果、技能欄依獲得的技能數開放）、異常狀態（中毒、睡眠、暈眩）、Boss 的三條血與破綻、樓層的書、寶石（鑲嵌、合成、加成、護盾）、快照還原、村莊規則、家園（材料與配方、擺放、擴建、種植與時鐘保護、牧場、藥草台與料理加成、寶箱與展示架、染色、學科連動、市集）、裝備推薦（固定數值與百分比、職業差異、單雙手與飾品欄、不來回推薦、各畫面一致） |
| `npm run check:dungeons` | 地城生成驗證：每個區域、深度 1～5 各 200 層，檢查連通性、樓梯可到達、配置規則與生成時間（≤ 50 ms） |
| `npm run check:balance` | 數值平衡驗證：練到 Lv.30 的探險次數（40～70 趟）、Boss 擊殺時間（≤ 120 秒）與單次傷害（≤ 35% HP）、怪物不會 3 下打倒玩家、各區 Boss 的勝率，「看破與破綻」加入前後的比較，「求知祭壇」六種祝福與所有兩張組合的勝率，「怪物研究冊」對清怪速度、勝率與所得的影響，「元素機關房」加入前後與三種用法的比較，以及六種職業在每一區沒學技能與學好技能、有沒有盾牌的勝率，天空之城的難度與調整前後的所得；加上 `-- --part <名稱>` 只執行一部分 |
| `npm run check:gear` | 裝備推薦驗證（約 1 分鐘）：六種職業在低、中、高等級以隨機裝備比較新舊推薦的勝率、擊殺時間與受到的傷害；`-- --cls <職業>`、`--seed`、`--cases`、`--runs`、`--workers` 調整範圍，`--plain` 不含寶石與異常狀態 |
| `node scripts/make-guild-art.mjs` | 把 `design/guild/` 的設計圖轉成選單圖示、橫幅與木牆（`src/img/guild/`），並畫出外框（`src/css/frames.css`）；`--frames` 只重畫外框。需要 Chrome |
| `node scripts/ui-shots.mjs <輸出目錄>` | 打開每個分頁與視窗（清單在 `scripts/ui-screens.mjs`）截圖，並檢查水平捲動、超出畫面、觸控區、截斷與字級；`--only`、`--sizes`、`--themes` 篩選，`--contrast` 加查對比，`--webkit` 改用 macOS 的 WebKit |
| `node scripts/battle-diff.mjs <舊版 src>` | 逐像素比對新舊兩版的戰鬥畫面與房屋畫布 |
| `npm run icons` | 重新產生 `src/icons/` 圖示 |
| `node scripts/gen-quiz-words.mjs` | 從英文單字連線的詞庫重新產生破綻題目的單字表（`src/js/pd/quizWords.js`；詞庫變動時執行，測試會檢查是否一致） |
| `node scripts/gen-home-links.mjs` | 從自然探險與社會科學題庫重新產生家園學科連動的知識卡清單（`src/js/pd/homeLinks.js`；題庫變動時執行，測試會檢查是否一致） |
| `node scripts/check-exam-cards.mjs` | 逐題檢查評量錯題的題目卡不跑版、選項按得到（Chrome；加 `--webkit` 改用 WebKit，加 `--measure` 量測字數上限） |
| `node scripts/gen-study-bank.mjs` | 從自然探險與社會科學題庫重新產生求知祭壇的短題（`src/data/study.json`；題庫變動時執行，測試會檢查是否一致） |
| `npm run heroes` | 把 `design/heroes/` 的角色攻擊動作設計圖轉成 `src/js/pd/heroSprites.js`（去白底、換算像素格、減成 24 色）；`--preview 檔名.png` 另外輸出預覽圖、`--only 職業` 只轉換一個職業檢查（不寫檔）。需要 Chrome 與 puppeteer-core（先執行 `npm i --no-save puppeteer-core`；非 macOS 以 `CHROME_PATH` 指定 Chrome）。格子位置與各職業的轉換參數在 `scripts/hero-sprites/sheets.mjs` |
| `npm run monsters` | 同上，把 `design/monsters/` 的一般怪物動作圖（版面同 Boss）轉成 `src/js/pd/monsterSprites.js`；缺圖的怪物略過並沿用舊圖 |
| `npm run props` | 同上，把 `design/props/` 的地圖裝飾物設計圖（白底、一列 1～2 格）轉成 `src/js/pd/propSprites.js` |
| `node scripts/make-sheet-sprites.mjs <批次>` | 把一張排多個物件的設計圖（`design/items/`、`design/home/`、`design/dungeon/`）轉成遊戲用的圖；批次與物件順序在 `scripts/hero-sprites/sheet-sets.mjs`（drops、homeIcons、crops、furniture、homeTiles、yard、terrain、dungeonTiles）。加 `--refs 資料夾` 改為輸出給設計者的參考圖（目前的圖依相同排列放大）；需要開發伺服器 |
| `node scripts/sprite-pack.mjs <模組>...` | 把 rows 格式的圖資料模組封裝成同名的 PNG 圖集（每像素存調色盤編號，無損），模組只留描述；轉換工具寫出模組後會自動執行 |
| `npm run bosses` | 同上，把 `design/bosses/` 的 Boss 動作圖（一列 4 格：待機 A、待機 B、蓄力、出招，依空白欄自動切格）轉成 `src/js/pd/bossSprites.js` |

## 專案結構

```
src/
  index.html, manifest.webmanifest, icons/
  css/style.css         共用底層與戰鬥畫面的樣式
  css/guild.css         選單、視窗與題目卡的樣式（冒險者公會）；frames.css 為產生的外框圖
  img/guild/            選單圖示、首頁橫幅與木牆（由 scripts/make-guild-art.mjs 產生）
  sw.js                 Service Worker 樣板（版本與資源清單由 build 填入）
  js/app.js             首頁、村莊（地城入口、商店、鐵匠、寶石、倉庫、家園、技能、角色）、地城畫面、家裡畫面、遊戲迴圈、輸入、HUD、離線狀態
  js/ui.js              共用的介面片段：圖示、裝備格、裝備欄
  js/houseView.js       家裡場景（家園）：房子與庭院的繪製、走動、互動與佈置預覽
  js/storage.js         本機儲存：IndexedDB（角色、探險、設定）與 localStorage（大廳摘要、統計、設定）
  js/pd/data.js         資料表：職業、區域、怪物、Boss、異常狀態、寶石、稀有度、裝備名稱、強化與道具價格
  js/pd/rules.js        成長與裝備規則（純邏輯）：經驗曲線、屬性、傷害公式、怪物強度、裝備產生與強化、寶石加成
  js/pd/dungeon.js      地城生成（純邏輯）：房間、通道、怪物、寶箱與陷阱配置，生成驗證
  js/pd/world.js        戰鬥模擬（純邏輯）：玩家、怪物與 Boss 行為、預警、投射物、掉落、樓層切換、快照
  js/pd/skills.js       技能資料與規則（純邏輯）：解鎖、技能點、升級、技能欄、等級數值
  js/pd/village.js      村莊規則（純邏輯）：商店、買賣、穿脫、強化、分解與合成、寶石鑲嵌與合成、解鎖、探險結算
  js/pd/gear.js         裝備推薦（純邏輯）：依職業算出換上後實際變強多少、推薦的理由與戰力
  js/pd/render.js       畫面繪製：地圖、角色、預警、效果、戰爭迷霧、小地圖
  js/pd/sprites.js      原創像素圖資料與角色圖（方向、走路循環、攻擊動畫）
  js/pd/heroSprites.js  職業角色圖（由 npm run heroes 從 design/heroes/ 轉換產生）
  js/pd/bossSprites.js  Boss 圖（由 npm run bosses 從 design/bosses/ 轉換產生）
  js/pd/monsterSprites.js  一般怪物圖（由 npm run monsters 從 design/monsters/ 轉換產生）
  js/pd/propSprites.js  地圖裝飾物圖（由 npm run props 從 design/props/ 轉換產生）
  js/pd/homeData.js     家園資料：材料、家具與裝飾、作物、牧場、料理、土地、學科連動、觀察日記
  js/pd/home.js         家園規則（純邏輯）：存檔修復、配方與製作、擺放、擴建、種植、牧場、藥草台、寶箱、染色、市集
  js/pd/homeArt.js, homeDraw.js, homeArt/  家園美術（每格 32 像素，以部件繪製）
  js/pd/break.js        Boss 的三條血、看破與破綻：預警判定、暫停等待作答、重擊、中途存檔
  js/pd/quiz.js         短題：三級心算與英文單字三選一（quizWords.js 為單字表，由 scripts/gen-quiz-words.mjs 產生）
  js/pd/books.js        樓層的書：挑書、作答進度、中途存檔
  js/pd/booksData.js    書的 48 篇短文與 96 題（來源與審查見 data/reviews/books.md）
  js/pd/altar.js        求知祭壇：進度、抽祝福、祝福效果、中途存檔
  js/pd/study.js        祭壇的自然與社會題：讀作答紀錄、依序挑題
  js/pd/examReview.js   評量闖關的錯題：讀紀錄、挑短題、避開最近出過的
  js/exam/              評量闖關的文字排版與複習日期（逐字相同的複本，測試會檢查）
  js/pd/codex.js        怪物研究冊：打倒數、印章、回村提問、傷害加成
  js/pd/codexData.js    研究冊的 15 頁內容與 30 題（來源見 data/reviews/codex.md）
  js/pd/skillHint.js    技能還沒用的提醒：判斷與已提醒的紀錄
  js/pd/sweep.js        離開 Boss 房時自動撿起掉落物的一行摘要
  js/pd/elements.js     元素機關房：融化、導電、預測、中途存檔
  data/study.json       祭壇的短題題庫（由 scripts/gen-study-bank.mjs 產生）
  js/pd/homeLinks.js    家園學科連動的知識卡清單（由 scripts/gen-home-links.mjs 產生）
  dev/home-gallery.html 家園審圖頁（不放進正式版）
  dev/ui-check.html     介面檢查頁：用獨立的測試存檔打開正式畫面（不放進正式版）
scripts/                build、serve、check-dungeons、check-balance（bot 為自動玩家、balance-worker 平行模擬）、check-gear、make-icons、gen-home-links、gen-quiz-words、gen-study-bank、make-hero-sprites（hero-sprites/ 為轉換用的格子定義與瀏覽器端函式）
data/reviews/           研究冊與元素機關房內容的來源與審查紀錄、裝備推薦的分析與驗證報告（不放進正式版）
design/heroes/          職業角色的攻擊動作設計圖（4 方向，每方向 6～8 格；原創，轉換來源）
design/bosses/          Boss 的動作設計圖（4 格；原創，轉換來源）
design/monsters/        一般怪物的動作設計圖（4 格；原創，轉換來源）
design/guild/           選單圖示、首頁橫幅與木牆的設計圖（原創，轉換來源）
design/props/           地圖裝飾物的設計圖（原創，轉換來源）
design/dungeon/         地城各區域的地板、牆面、牆頂與石柱，以及外圍地形（石塊、液體、樹與雲）設計圖（原創，轉換來源）
design/items/           掉落物與道具圖示的設計圖（原創，轉換來源）
design/home/            家園家具、圖示、作物、地板與牆面、庭院造景第二版（yard-*.png）的設計圖（原創，轉換來源）
tests/                  node:test 單元測試
```

## 部署（GitHub Pages）

本遊戲隨遊戲大廳一起部署，網址：<https://matishsiao.github.io/game-portal-fly/pocketdungeon/>。推送到 `game-portal-fly` 的 `main` 後，由專案根目錄的 workflow 自動測試、組合並部署；本目錄不另設 GitHub Actions。「出發前檢查」由遊戲大廳統一提供。

## 選用：手機透過區網測試 HTTPS

Service Worker 只在 HTTPS 或 `localhost` 下運作，手機用區網 IP 連到開發機時必須使用 HTTPS。

1. 安裝 mkcert（macOS：`brew install mkcert`），執行一次 `mkcert -install`。
2. `npm run preview:https`。首次執行會產生涵蓋 localhost 與本機區網 IP 的憑證（存在 `.certs/`，已被 git 忽略）；之後重用，過期或 IP 改變時自動重新產生。
3. 在手機安裝並信任 mkcert 的根 CA（路徑會顯示在啟動訊息，即 `mkcert -CAROOT` 下的 `rootCA.pem`）：
   - **iOS**：把 `rootCA.pem` 傳到手機（AirDrop 或郵件）→ 安裝描述檔 → 再到「設定 → 一般 → 關於本機 → 憑證信任設定」開啟該 CA 的**完整信任**。
   - **Android**：「設定 → 安全性 → 加密與憑證 → 安裝憑證 → CA 憑證」（各廠牌路徑可能不同）。
4. 用啟動訊息中的區網網址開啟。

**請勿**把 `.certs/` 或 mkcert 的 `rootCA-key.pem` 提交到版本控制或分享給他人。
