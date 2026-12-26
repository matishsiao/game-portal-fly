# 怪物研究冊內容審查紀錄

- 審查對象：`src/js/pd/codexData.js` 的 15 頁真實知識與 30 題（2026-12-26）。遊戲設定與攻略對照 `world.js` 的行為，不列入事實查證。
- 撰寫時逐頁查證來源；完成後由沒有參與撰寫的審查者只看內容獨立審查：先不看答案作答，再逐句查證、確認答案唯一、沒有歧義、適合國小中年級。
- 結果：盲答 30／30 與正解一致，沒有第二個合理答案。必改 2 項、建議 10 項，全部處理；沒有整題換掉的題目。修改後的字句由同一位審查者複審，再改 1 處（第 3 項的「看到火」改為「看到東西著火」），其餘全部通過。
- 修改內容時，要重新查證來源並更新本文件。

## 審查後修改

1. 礦坑蜘蛛：題幹、內文與解說的「跳蛛」改為「大多數跳蛛」，少數跳蛛會結網（必改）。
2. 藤蔓食人花：「養分」的說明由「讓生物長大的東西」改為「生物長大需要的營養」，避免和陽光混淆（必改）。
3. 火焰精靈：補上「小朋友看到東西著火，要馬上離開並告訴大人」與「油鍋著火時，不能潑水」。
4. 炸彈哥布林：補上和大人一起看煙火；「火藥」的說明補上可能爆炸。
5. 大黃蜂：解說補上被追時快點跑開、不要趴下。
6. 大黃蜂：開頭說明怪物的樣子和真實世界的虎頭蜂有關。
7. 苔蘚史萊姆：解說改成先鋪滿迷宮、再縮回多餘的部分。
8. 熔岩蟲：難字補上「岩漿」。
9. 熔岩蟲：細菌隔熱改為「科學家認為」。
10. 毒菇人：解說不用「繁殖」，改為「長出新的真菌」。
11. 岩漿史萊姆：「熔化」的說明不用「固體」。
12. 藤蔓食人花：第 2 題的錯誤選項由「泡泡糖」「音樂」改為「石頭」「黑暗」。

## 限制

- 部分網頁擋自動讀取，只看到搜尋摘錄：哈佛大學與西維吉尼亞大學的弓箭頁、麻州大學的稻草人頁、伍茲霍爾海洋研究所的龐貝蟲頁、Atlas Obscura 的吃人植物頁。
- 「火不是生物」「煙火是用火藥做的」依一般知識判斷，沒有另列來源。
- 小野豬的條紋採用同物種（*Sus scrofa*）的資料，沒有找到專講臺灣亞種的機構頁面。

## 逐頁來源與題目

### 苔蘚史萊姆：黏菌

- 黏菌會爬、不是真菌：加州大學古生物博物館 https://ucmp.berkeley.edu/protista/slimemolds.html
- 不是動物或植物；黃色的多頭絨泡黏菌：ScienceAlert 訪問研究者 https://www.sciencealert.com/this-weirdly-smart-creeping-slime-is-redefining-how-we-understand-intelligence
- 迷宮實驗（先鋪滿，再縮成最短路線）：Nakagaki 等人，北海道大學典藏 https://eprints.lib.hokudai.ac.jp/repo/huscap/all/28042/PASMA363-1.pdf
- `slime-1` 科學家把黏菌放進迷宮，它做到了什麼？正解：找出通往食物的最短路線。
- `slime-2` 關於黏菌，哪一句話是對的？正解：它不是動物，也不是植物。

### 毒菇人：菇和孢子

- 菇是真菌、不能行光合作用、散出孢子：佛羅里達大學 https://gardeningsolutions.ifas.ufl.edu/care/weeds-and-invasive-plants/mushrooms-and-other-fungi/
- 孢子萌發長成菌絲：密蘇里州保育局 https://mdc.mo.gov/trees-plants/tree-and-plant-facts/mushroom-facts
- 毒菇難分辨、多數毒素不怕加熱、不採不食：衛生福利部 https://mohw.gov.tw/cp-16-75909-1.html
- `mushroom-1` 菇散出什麼，來長出新的真菌？正解：孢子。
- `mushroom-2` 在野外看到不認識的菇，怎麼做才對？正解：不採也不吃。

### 野豬：野豬

- 臺灣野豬的分布：公視新聞網 https://news.pts.org.tw/article/778732
- 翻土、食性、小豬條紋會消失：密西根大學 Animal Diversity Web https://animaldiversity.org/accounts/Sus_scrofa/ ；香港漁農自然護理署 https://www.afcd.gov.hk/tc_chi/conservation/con_fau/con_fau_nui/con_fau_nui_pig/files/Wild_Pig_Leaflet.pdf
- `boar-1` 野豬常用身體的哪個部位翻土找食物？正解：鼻子。
- `boar-2` 小野豬身上的條紋，長大後會怎麼樣？正解：慢慢消失。

### 大黃蜂：虎頭蜂

- 嚼碎木頭做紙狀蜂巢、只有雌蜂有螫針、護巢才攻擊：康乃爾大學 https://cals.cornell.edu/new-york-state-integrated-pest-management/outreach-education/whats-bugging-you/bees-and-wasps/european-hornet
- 不揮手、安靜離開、被追時快離開：台灣事實查核中心訪問台灣蜂類保育協會 https://tfc-taiwan.org.tw/?p=105457
- `hornet-1` 虎頭蜂用什麼材料做蜂巢？正解：嚼碎的木頭。
- `hornet-2` 在山上看到虎頭蜂的蜂巢，怎麼做才對？正解：安靜離開，告訴大人。

### 稻草人：田裡的稻草人

- 稻草人與鳥的習慣化：奧勒岡州立大學推廣部 https://extension.oregonstate.edu/catalog/em-9286-nonlethal-bird-deterrent-strategies
- 要常換位置：麻州大學推廣部 https://www.umass.edu/agriculture-food-environment/vegetable/fact-sheets/preventing-bird-damage-in-sweet-corn
- `scarecrow-1` 農夫為什麼在田裡放稻草人？正解：嚇走來吃農作物的鳥。
- `scarecrow-2` 稻草人一直放在同一個地方，會怎麼樣？正解：鳥看久了就不怕了。

### 哥布林斥候：民間故事裡的哥布林

- 歐洲民間故事、個子小、惡作劇：維基百科 https://en.wikipedia.org/wiki/Goblin ；紐卡索大學古典學者撰文 https://theconversation.com/what-is-a-goblin-196135
- 口耳相傳會改變：維基百科 https://en.wikipedia.org/wiki/Oral_tradition
- `goblin-1` 哥布林是從哪裡來的？正解：歐洲的民間故事。
- `goblin-2` 「口耳相傳」的故事，是怎麼傳下來的？正解：一個人講給另一個人聽。

### 洞穴蝙蝠：蝙蝠的回聲定位

- 唯一真正會飛的哺乳類、餵乳：美國國家公園管理局 https://www.nps.gov/grba/learn/nature/bats.htm
- 回聲定位抓蟲：美國國家公園管理局 https://www.nps.gov/subjects/bats/echolocation.htm ；不是所有蝙蝠都會，所以寫「很多」：Scientific American https://www.scientificamerican.com/article/how-do-bats-echolocate-an/
- `bat-1` 很多蝙蝠在黑暗中，怎麼找到蟲子？正解：發出聲音，再聽回音。
- `bat-2` 蝙蝠是哪一類動物？正解：哺乳類。

### 骷髏劍士：人體的骨骼

- 206 塊、嬰兒 275～300 塊、長大後相連：克里夫蘭診所 https://health.clevelandclinic.org/how-many-bones-does-a-baby-have
- 支撐與保護、骨髓製造血球：Nemours KidsHealth https://kidshealth.org/en/kids/bones.html
- `skeleton-1` 小嬰兒的骨頭比大人多。長大後為什麼變少了？正解：有些骨頭連在一起了。
- `skeleton-2` 骨頭裡的骨髓，會製造什麼？正解：血球。

### 骷髏弓手：弓箭和彈力

- 弓儲存彈性位能並傳給箭：西維吉尼亞大學 https://sciencebehindthesport.wvu.edu/archery/bow-mechanics ；哈佛大學科學示範 https://sciencedemonstrations.fas.harvard.edu/presentations/bow-and-arrow
- 彈性變形會恢復：華盛頓大學 https://depts.washington.edu/matseed/mse_resources/Webpage/definitions/def_elastic_deformation.htm
- `skelArcher-1` 拉弓的時候，能量存在哪裡？正解：彎曲的弓裡。
- `skelArcher-2` 哪一樣東西，也會靠彈力變回原來的樣子？正解：拉長的橡皮筋。

### 藤蔓食人花：會抓蟲的植物

- 養分少的土地、抓蟲補充、也行光合作用：Scientific American https://www.scientificamerican.com/article/how-does-the-venus-flytra/ ；國家地理 https://www.nationalgeographic.com/magazine/article/carnivorous-plants
- 沒有吃人植物：Atlas Obscura https://www.atlasobscura.com/articles/the-mythical-maneating-plants-that-paved-the-way-for-little-shop-of-horrors
- `vineflower-1` 捕蠅草為什麼要抓蟲？正解：土裡的養分很少。
- `vineflower-2` 捕蠅草除了抓蟲，還需要什麼才能長大？正解：陽光。

### 熔岩蟲：住在熱水旁的龐貝蟲

- 住在熱泉煙囪的管子裡、耐熱、背上的細菌：蒙特雷灣水族館研究所 https://www.mbari.org/animal/pompeii-worm/
- 「科學家認為」隔熱：伍茲霍爾海洋研究所 https://www.whoi.edu/multimedia/some-like-it-hot/
- 熱泉的水被岩漿加熱：美國國家海洋暨大氣總署 https://oceanservice.noaa.gov/facts/vents.html
- `lavaWorm-1` 龐貝蟲住在哪裡？正解：深海熱泉旁邊。
- `lavaWorm-2` 深海熱泉的水，為什麼是熱的？正解：被海底下的岩漿加熱。

### 火焰精靈：火怎麼燒起來

- 三個條件缺一就熄滅：美國國家公園管理局 https://www.nps.gov/articles/wildlandfire-facts-fuel-heat-oxygen.htm
- 蓋鍋蓋、油鍋不能潑水：元氣網引述臺北市消防局 https://health.udn.com/health/story/6006/7261951 ；美國劍橋市消防局 https://www.cambridgema.gov/cfd/News/2023/05/cookingfiresafety
- `fireSpirit-1` 有能燒的東西、夠高的溫度，還要有什麼才能燃燒？正解：氧氣。
- `fireSpirit-2` 鍋子裡起了小火，大人蓋上鍋蓋，火為什麼會熄滅？正解：火得不到氧氣。

### 礦坑蜘蛛：蜘蛛和跳蛛

- 8 隻腳、不是昆蟲：澳洲博物館 https://australian.museum/learn/species-identification/ask-an-expert/what-is-a-spiders/
- 大多數跳蛛靠近再跳：威斯康辛大學密爾瓦基分校 https://uwm.edu/field-station/bug-of-the-week/jumping-spider/ ；少數會結網，所以寫「大多數」：澳洲博物館 https://australian.museum/learn/animals/spiders/fringed-jumping-spider/
- 安全絲：https://pmc.ncbi.nlm.nih.gov/articles/PMC3758018
- `spider-1` 蜘蛛有幾隻腳？正解：8 隻。
- `spider-2` 大多數跳蛛怎麼抓獵物？正解：慢慢靠近，再跳過去。

### 炸彈哥布林：煙火的光和聲音

- 金屬成分與顏色：美國地質調查所 https://www.usgs.gov/faqs/what-minerals-produce-colors-fireworks
- 光比聲音快：密西根州立大學推廣部（煙火） https://www.canr.msu.edu/news/teaching_children_about_science_while_watching_fireworks ；香港天文台（閃電，原理相同） https://www.hko.gov.hk/en/education/weather/thunderstorm-and-lightning/00021-why-does-lightning-always-come-before-thunder.html
- 煙火安全：內政部 https://www.moi.gov.tw/News_Content.aspx?n=4&s=341068
- `bomber-1` 遠遠看煙火，為什麼先看到光，再聽到聲音？正解：光跑得比聲音快。
- `bomber-2` 煙火為什麼有不同的顏色？正解：加了不同的金屬成分。

### 岩漿史萊姆：岩漿和熔岩

- 岩漿與熔岩：美國地質調查所 https://www.usgs.gov/faqs/what-difference-between-magma-and-lava
- 冷卻成岩石、玄武岩：美國地質調查所 https://www.usgs.gov/faqs/what-are-igneous-rocks
- `magmaSlime-1` 岩漿從火山流到地面上，改叫什麼？正解：熔岩。
- `magmaSlime-2` 熔岩冷卻後，會變成什麼？正解：石頭。
