# 評量闖關：國語題庫（小四～小六）

本專案自己出題的國語評量題庫，依課綱的能力分單元，不依課次，也不標示出版社。題目格式依評量闖關規格「新科目的檔案」「題目格式」「閱讀題組」，單元與課綱的對照見 [curriculum.md](curriculum.md)，寫題與審題規範見 [AUTHORING.md](AUTHORING.md)。

## 檔案

```
games/exam/data/chinese/
├── units.json         單元
├── g4.json、g5.json、g6.json   題目（遊戲使用）
├── passages.json      閱讀短文（遊戲使用）
├── refs.json          查證紀錄：字詞在教育部辭典的編號與注音、短文的事實來源（不放進遊戲）
├── curriculum.md      單元、課綱代碼與官方出處
├── AUTHORING.md       寫題與審題規範
├── reviews/           審查紀錄
├── lib/               題庫規則與讀取
└── scripts/           check-bank.mjs（題庫檢查）、verify-dict.mjs（重新核對辭典）
```

## 指令

| 指令 | 用途 |
| --- | --- |
| `node games/exam/data/chinese/scripts/check-bank.mjs` | 檢查題庫，列出各單元的題數、題型與難度，並和作文工坊、口袋地城的書、成語填字的例句比對重複 |
| `node --test games/exam/tests/chinese-bank.test.mjs` | 規則與題庫的測試（包含在根目錄 `npm test`） |
| `node games/exam/data/chinese/scripts/verify-dict.mjs <目錄>` | 以教育部辭典下載檔重新核對 `refs.json`；辭典檔不放進專案 |

## 在共同格式以外的欄位

| 欄位 | 位置 | 說明 |
| --- | --- | --- |
| `level` | 題目 | 題目的難易：1 基礎、2 應用、3 挑戰。和獎勵用的難度代碼無關（難度代碼由年級決定），遊戲用來由易到難排列 |
| `evidence` | 閱讀題 | 短文或附表中的依據，逐字相同，只供檢查；詳解至少引用其中一段 |
| `genre`、`author` | 短文 | 文體（`story` 記敘、`info` 說明、`argue` 議論、`poem` 詩歌、`chart` 圖表與應用文、`tale` 童話與寓言、`letter` 書信、日記與採訪、`classic` 古文）；古詩文的朝代與作者 |
| `material` | 圖表題 | 短文的附表，沿用社會科學資料判讀題的表格格式；同一篇的每題都附相同的表格 |

## 遊戲中的顯示

- 閱讀題組、表格、注音、詩歌分節與作者、標點選項放大，見 [`games/exam/spec.md`](../../spec.md)「閱讀題組」「注音」「題目格式」。
- `level` 在建置時換成深淺（`depth`），同一份評量由基礎排到挑戰。

## 授權與來源

- 題目與短文都是本專案原創。《村晚》（宋．雷震）、《村居》（清．高鼎）、《世說新語》「王戎七歲」（南朝宋．劉義慶）與題目引用的古詩句屬公共領域。
- 字音、字形與詞義以教育部《國語辭典簡編本》《重編國語辭典修訂本》《成語典》核對。這些辭典採用「創用 CC 姓名標示-禁止改作 3.0 臺灣」授權，本題庫只核對事實，不收錄辭典的釋義。
