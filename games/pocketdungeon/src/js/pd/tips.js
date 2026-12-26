// 新手提示：第一次在倉庫看到某類道具、第一次有技能點或新技能時說明用途，
// 每種提示只顯示一次（所有角色共用已看過的紀錄）。

import { LIMITS, GIFT, CRAFT, BAG_EXPAND, GEMS } from './data.js';
import { parseGem } from './rules.js';
import { isFirstRun } from './tutorial.js';
import { SKILLS, classSkills, learnedBooks, skillLevel, skillPoints } from './skills.js';

/**
 * 角色持有的數量是否大於 0。
 * @param {Record<string, number> | undefined} map 道具數量表。
 * @returns {boolean} 是否持有任一種。
 */
function any(map) {
  return Object.values(map || {}).some((n) => n > 0);
}

/**
 * 已獲得但還沒裝進技能欄的主動技能。
 * @param {object} ch 角色。
 * @returns {string[]} 技能代碼。
 */
function idleSkills(ch) {
  if (!ch.skills) return [];
  return [...classSkills(ch.cls), ...learnedBooks(ch)].filter((id) => skillLevel(ch, id) > 0 && !ch.skills.slots.includes(id));
}

/**
 * 身上裝備鑲嵌的主動寶石種類（血量護盾、抗異常護盾）。
 * @param {object} ch 角色。
 * @returns {string[]} 寶石種類（不重複）。
 */
function activeGems(ch) {
  const kinds = Object.values(ch.equipped || {}).filter(Boolean).flatMap((it) => (it.gems || []).map((k) => parseGem(k)).filter((g) => g && GEMS[g.kind].active).map((g) => g.kind));
  return [...new Set(kinds)];
}

/** 戰鬥中的看破與破綻提示：第一次看破、第一次打出破綻時各顯示一句（與其他新手提示共用已看過的紀錄）。 */
export const BREAK_TIPS = {
  read: { id: 'break-read', text: '看破！快被打到時才閃開，Boss 血條下的寶石全亮就會露出破綻' },
  open: { id: 'break-open', text: 'Boss 露出破綻了！答對就能重擊，慢慢想，答錯也不會受傷' },
};

/** 元素機關房的說明卡：第一次走進機關房時顯示一次（與其他新手提示共用已看過的紀錄）。 */
export const ELEMENT_TIP = {
  id: 'element-room', title: '元素機關房',
  text: '用普通攻擊打翻火盆，旁邊的冰塊會遇熱融化成水窪。等怪物踩進水裡，你先離開水窪，再敲雷水晶，電就會沿著水傳開！',
  safe: '這是遊戲裡的機關，真實生活中不能模仿！不要玩火；插頭和電器不要碰到水，手濕濕的時候也不要碰。看到積水裡或旁邊有電線、電器，就算站在乾地上也不要靠近，快告訴大人。',
};

/** 元素機關房的短訊息：預測的結果各一句，以及冰融化、自己踩在水裡時的提醒。 */
export const ELEMENT_TEXTS = {
  hint: '小知識：水裡溶有少許礦物質時會導電。純水幾乎不導電，但自來水、雨水和地上的積水都可能導電，看起來乾淨也一樣要小心！',
  right: '預測正確！怪物腳踩在水裡，電沿著水傳到牠們身上，停住更久了',
  missed: '差一點！腳踩在水裡的都會被電到，因為這些水裡溶有礦物質，會導電',
  extra: '差一點！站在水窪外面的沒有碰到水，這次電沒有傳到牠身上',
  water: '冰遇熱，融化成水了！冰和水是同一種東西，只是從固體變成液體',
  wet: '要通電了，快離開水窪！',
  self: '你也踩在水裡，被電到了！敲水晶前要先離開水窪。真的觸電非常危險，千萬不能試！',
};

/**
 * 提示清單（依顯示順序）：
 * id 為已看過紀錄的鍵；has 判斷角色目前是否符合；cell 為倉庫中對應格子代碼的開頭（用來標示格子）；
 * any 為 true 時在村莊任何分頁都會顯示（其他只在倉庫的「個人」頁顯示）；go 為前往其他分頁的按鈕；
 * text 可以是依角色產生說明的函式。
 * @type {{id: string, icon: string, title: string, text: string | ((ch: object) => string), cell?: string, any?: boolean, has: (ch: object) => boolean, go?: {label: string, tab: string}}[]}
 */
export const TIPS = [
  {
    id: 'skillpt', icon: 'skillbook', title: '獲得技能點', any: true,
    text: '升級會得到技能點（每升 1 級 1 點）。到「技能」分頁點技能，用技能點<b>升級</b>主動技能或學習被動技能；用不完的點數會保留。',
    has: (ch) => !!ch.skills && skillPoints(ch) > 0,
    go: { label: '去技能', tab: 'skill' },
  },
  {
    id: 'newskill', icon: 'skillbook', title: '獲得新技能', any: true,
    text: (ch) => `已經可以使用「${idleSkills(ch).map((id) => SKILLS[id].name).join('」「')}」。到「技能」分頁點技能，選「裝到技能 n」裝進技能欄，才能在地城使用。`,
    has: (ch) => idleSkills(ch).length > 0,
    go: { label: '去技能', tab: 'skill' },
  },
  {
    id: 'activegem', icon: 'gem-shield', title: '主動寶石（護盾）', any: true,
    text: (ch) => `身上的裝備鑲了「${activeGems(ch).map((k) => GEMS[k].label).join('」「')}」。在地城中，護盾按鈕在<b>藥水按鈕的上方</b>（橫向畫面在藥水左邊），按一下展開，冷卻 ${GEMS.shield.cd} 秒。`
      + `<br>血量護盾：擋下最大 HP ${Math.round(GEMS.shield.pct * 100)}% 的傷害，持續 ${GEMS.shield.dur} 秒；抗異常護盾：解除異常並 ${GEMS.ward.dur} 秒內免疫。`
      + '<br>設定中的「<b>自動使用護盾</b>」（預設開啟）會在 HP 低於 50% 或中了異常狀態時自動展開，按鈕上顯示「AUTO」；點一下護盾按鈕就改為手動。',
    has: (ch) => activeGems(ch).length > 0,
  },
  {
    id: 'equip', icon: 'sword', title: '獲得裝備', cell: 'item:',
    text: '點背包裡的裝備可以查看能力、和身上穿的比較差異，並選擇<b>裝備</b>、分解、存入共用倉庫或賣出。格子左上角有「▲」的代表比目前穿的更好。',
    has: (ch) => (ch.bag || []).length > 0,
  },
  {
    id: 'gem', icon: 'gem-atk', title: '獲得寶石', cell: 'gem:',
    text: '寶石可以<b>鑲嵌</b>到裝備的寶石孔上提升能力（普通與精良裝備 1 孔、稀有與傳說 2 孔）。點寶石選「去鑲嵌」，或到「寶石」分頁操作；同級的寶石還可以合成高一級。',
    has: (ch) => any(ch.gems),
    go: { label: '去鑲嵌', tab: 'gem' },
  },
  {
    id: 'potion', icon: 'potion', title: '回復藥水', cell: 'potion:',
    text: `在地城按藥水按鈕回復 HP。每趟最多帶 ${LIMITS.potions} 瓶，用完可以到<b>商店</b>購買（每瓶 ${LIMITS.potionPrice}G）。`,
    has: (ch) => (ch.potions || 0) > 0,
    go: { label: '去商店', tab: 'shop' },
  },
  {
    id: 'cure', icon: 'cure', title: '淨化藥水', cell: 'cure:',
    text: `解除中毒、睡眠、暈眩，睡著或暈眩時也能喝。每趟最多帶 ${LIMITS.cures} 瓶，可以到<b>商店</b>購買（每瓶 ${LIMITS.curePrice}G）。`,
    has: (ch) => (ch.cures || 0) > 0,
    go: { label: '去商店', tab: 'shop' },
  },
  {
    id: 'scroll', icon: 'key', title: '回城卷軸', cell: 'scroll:',
    text: `在地城暫停選單使用，帶著這趟的全部所得回到村莊。每趟帶 1 張，用掉後到<b>商店</b>購買（${LIMITS.scrollPrice}G）。`,
    has: (ch) => (ch.scroll || 0) > 0,
    go: { label: '去商店', tab: 'shop' },
  },
  {
    id: 'ticket', icon: 'ticket1', title: '入場卷', cell: 'ticket:',
    text: '進入地城的每一關要用掉 1 張入場卷，愈難的區域要用愈高級的卷。玩學習遊戲每天可以領，也可以在商店購買（每種每天限購 1 張）。',
    has: (ch) => any(ch.tickets),
  },
  {
    id: 'mat', icon: 'iron', title: '裝備材料', cell: 'mat:',
    text: `分解裝備得到的材料。同品質的材料 ${CRAFT.cost} 個加上製作書，可以到<b>鐵匠</b>製作一件裝備。`,
    has: (ch) => any(ch.mats),
    go: { label: '去鐵匠', tab: 'smith' },
  },
  {
    id: 'book', icon: 'book', title: '製作書', cell: 'book:',
    text: `到<b>鐵匠</b>的「製作」使用，每次用掉 1 本，加上同品質的材料 ${CRAFT.cost} 個製作對應部位的裝備。`,
    has: (ch) => any(ch.books),
    go: { label: '去鐵匠', tab: 'smith' },
  },
  {
    id: 'gift', icon: 'gift', title: '獎勵禮包', cell: 'gift:',
    text: '學習遊戲第一次過關或全對得到的禮包。點禮包選「開啟」，可以拿到金幣、入場卷、材料與技能書碎片。',
    has: (ch) => any(ch.gifts),
  },
  {
    id: 'shard', icon: 'shard', title: '技能書碎片', cell: 'shard:',
    text: `同一本技能書的碎片集滿 ${GIFT.shardNeed} 片，點碎片選「合成技能書」就會變成一本完整的技能書。`,
    has: (ch) => any(ch.shards),
  },
  {
    id: 'sbook', icon: 'skillbook', title: '技能書', cell: 'sbook:',
    text: '點技能書選「學習」學會新的主動技能，再到「技能」分頁裝進技能欄帶進地城。',
    has: (ch) => any(ch.skillBooks),
  },
  {
    id: 'pouch', icon: 'pouch', title: '背包擴充袋', cell: 'pouch:',
    text: `使用後背包上限 +${BAG_EXPAND.step} 格（最多 ${BAG_EXPAND.max} 格）。點擴充袋或背包標題旁的「擴充」使用。`,
    has: (ch) => (ch.bagExpand || 0) > 0,
  },
  {
    id: 'homemat', icon: 'blueprint', title: '家園材料與家具製作書', any: true,
    text: '打怪撿到的木材、石塊等「家園材料」和家具製作書不佔背包。到「家園」分頁按「回家」，在工作台製作家具，再按「佈置」擺進房子裡。',
    has: (ch) => !!ch.home && Object.values(ch.home.mats || {}).some((n) => n > 0),
    go: { label: '去家園', tab: 'home' },
  },
  {
    id: 'homefarm', icon: 'seedBag', title: '庭院種植', any: true,
    text: '家裡的庭院最下面一排是田地：點田地種下種子，作物會依照實際時間長大（離開遊戲也會長）。紅草可以在藥草台做成回復藥水，果樹收成後還會再結果。',
    // 第一趟探險之前先不提種田，讓新玩家直接進地城。
    has: (ch) => !isFirstRun(ch) && !!ch.home && Object.values(ch.home.seeds || {}).some((n) => n > 0) && ch.home.plots.every((p) => !p.crop),
    go: { label: '去家園', tab: 'home' },
  },
  {
    id: 'homemeat', icon: 'meat', title: '獸肉', any: true,
    text: '打倒野豬、冰原狼等野生動物會掉「獸肉」。在家裡的藥草台可以做成燉肉等料理，吃了以後下一趟探險有小幅加成。',
    has: (ch) => !!ch.home && (ch.home.produce || {}).meat > 0,
    go: { label: '去家園', tab: 'home' },
  },
  {
    id: 'homelink', icon: 'seedBag', title: '學科連動', any: true,
    text: '在自然探險、社會科學收集到的知識卡，會讓家園解鎖新的動植物：例如學「動物朋友」就能養雞和乳牛、學「臺灣的地理」就能種鳳梨和茶樹。到「家園」分頁的「連動・日記」看看還能解鎖什麼。',
    has: (ch) => !!ch.home && (ch.home.links || []).length > 0,
    go: { label: '去家園', tab: 'home' },
  },
];

/**
 * 角色目前符合、但還沒看過的提示（依顯示順序）。
 * @param {object} ch 角色。
 * @param {string[]} seen 已看過的提示代碼。
 * @param {boolean} inBag 是否在倉庫的「個人」頁（否則只回傳任何分頁都會顯示的提示）。
 * @returns {typeof TIPS} 要顯示的提示。
 */
export function pendingTips(ch, seen, inBag) {
  return TIPS.filter((t) => (inBag || t.any) && !seen.includes(t.id) && t.has(ch));
}

/**
 * 提示的說明文字。
 * @param {(typeof TIPS)[number]} tip 提示。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
export function tipText(tip, ch) {
  return typeof tip.text === 'function' ? tip.text(ch) : tip.text;
}
