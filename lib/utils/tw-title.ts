/**
 * Taiwan title localization.
 *
 * Mainland sources use mainland release titles (速度与激情), Taiwan users
 * know the Taiwan release titles (玩命關頭). This table maps mainland
 * titles -> Taiwan titles for display, and expands search queries both
 * ways so typing either name finds the other.
 *
 * Keys are stored in Simplified Chinese (source form); matching is done
 * after normalizing the input to Simplified, so Traditional input also
 * matches. Values are the Taiwan titles (Traditional).
 * To extend: add a [mainland, taiwan] pair below. Longer keys win.
 */
import { toSimplified, toTraditional } from './zh-convert';

export const TW_TITLE_MAP: ReadonlyArray<readonly [string, string]> = [
  // 系列 / 熱門電影（大陸譯名 -> 台灣譯名）
  ['速度与激情：特别行动', '玩命關頭：特別行動'],
  ['速度与激情', '玩命關頭'],
  ['复仇者联盟', '復仇者聯盟'],
  ['变形金刚', '變形金剛'],
  ['侏罗纪世界', '侏羅紀世界'],
  ['侏罗纪公园', '侏羅紀公園'],
  ['指环王', '魔戒'],
  ['霍比特人', '哈比人'],
  ['碟中谍', '不可能的任務'],
  ['黑衣人', 'MIB星際戰警'],
  ['星球大战', '星際大戰'],
  ['终结者', '魔鬼終結者'],
  ['铁血战士', '終極戰士'],
  ['异形', '異形'],
  ['加勒比海盗', '神鬼奇航'],
  ['饥饿游戏', '飢餓遊戲'],
  ['哥斯拉', '哥吉拉'],
  ['金刚', '金剛'],
  ['猩球崛起', '猩球崛起'],
  ['x战警', 'X戰警'],
  ['银河护卫队假日特辑', '星際異攻隊假日特輯'],
  ['银河护卫队', '星際異攻隊'],
  ['蚁人', '蟻人'],
  ['奇异博士', '奇異博士'],
  ['惊奇队长', '驚奇隊長'],
  ['美国队长', '美國隊長'],
  ['钢铁侠', '鋼鐵人'],
  ['绿巨人', '浩克'],
  ['蜘蛛侠：英雄无归', '蜘蛛人：無家日'],
  ['蜘蛛侠：英雄远征', '蜘蛛人：離家日'],
  ['蜘蛛侠：英雄归来', '蜘蛛人：返校日'],
  ['蜘蛛侠', '蜘蛛人'],
  ['蝙蝠侠', '蝙蝠俠'],
  ['神奇女侠', '神力女超人'],
  ['海王', '水行俠'],
  ['闪电侠', '閃電俠'],
  ['正义联盟', '正義聯盟'],
  ['自杀小队', '自殺突擊隊'],
  ['毒液', '猛毒'],
  ['黑寡妇', '黑寡婦'],
  ['尚气', '尚氣'],
  ['永恒族', '永恆族'],
  ['月光骑士', '月光騎士'],
  ['旺达幻视', '汪達幻視'],
  ['猎鹰与冬兵', '獵鷹與酷寒戰士'],
  ['鹰眼', '鷹眼'],
  ['女浩克', '律師女浩克'],
  ['惊奇少女', '驚奇少女'],
  ['死侍与金刚狼', '死侍與金剛狼'],
  ['死侍', '死侍'],
  ['黑豹', '黑豹'],
  ['洛基', '洛基'],
  ['秘密入侵', '秘密入侵'],
  ['暗夜博士', '暗夜博士'],
  ['哈利波特', '哈利波特'],
  ['暮光之城', '暮光之城'],
  ['移动迷宫', '移動迷宮'],
  ['分歧者', '分歧者'],
  // 其他常見譯名差異
  ['头号玩家', '一級玩家'],
  ['盗梦空间', '全面啟動'],
  ['星际穿越', '星際效應'],
  ['肖申克的救赎', '刺激1995'],
  ['当幸福来敲门', '當幸福來敲門'],
  ['寻梦环游记', '可可夜總會'],
  ['疯狂动物城', '動物方城市'],
  ['冰雪奇缘', '冰雪奇緣'],
  ['超能陆战队', '大英雄天團'],
  ['玩具总动员', '玩具總動員'],
  ['海底总动员', '海底總動員'],
  ['飞屋环游记', '天外奇蹟'],
  ['美食总动员', '料理鼠王'],
  ['怪兽电力公司', '怪獸電力公司'],
  ['功夫熊猫', '功夫熊貓'],
  ['驯龙高手', '馴龍高手'],
  ['神偷奶爸', '神偷奶爸'],
  ['小黄人大眼萌', '小小兵'],
  ['狮子王', '獅子王'],
  ['阿拉丁', '阿拉丁'],
  ['花木兰', '花木蘭'],
  ['木乃伊', '神鬼傳奇'],
  ['勇敢者游戏', '野蠻遊戲'],
  ['鬼修女', '鬼修女'],
  ['招魂', '厲陰宅'],
  ['安娜贝尔', '安娜貝爾'],
  ['寂静之地', '噤界'],
  ['逃出绝命镇', '逃出絕命鎮'],
  ['小丑回魂', '牠'],
  ['死神来了', '絕命終結站'],
  ['电锯惊魂', '奪魂鋸'],
  ['生化危机', '惡靈古堡'],
  ['寂静岭', '沉默之丘'],
  ['黑客帝国', '駭客任務'],
  ['阿凡达', '阿凡達'],
  ['泰坦尼克号', '鐵達尼號'],
  ['疾速追杀', '捍衛任務'],
  ['谍影重重', '神鬼認證'],
  ['虎胆龙威', '終極警探'],
  ['致命武器', '致命武器'],
  ['第一滴血', '第一滴血'],
  ['敢死队', '浴血任務'],
  ['王牌特工', '金牌特務'],
  ['惊天魔盗团', '出神入化'],
  ['瞒天过海', '瞞天過海'],
  ['十一罗汉', '瞞天過海'],
  ['国家宝藏', '國家寶藏'],
  ['古墓丽影', '古墓奇兵'],
  ['夺宝奇兵', '法櫃奇兵'],
  ['印第安纳琼斯', '印第安納瓊斯'],
  ['星际迷航', '星際爭霸戰'],
  ['人猿星球', '猩球崛起'],
  ['金刚狼', '金剛狼'],
  ['莫比亚斯', '魔比斯'],
  ['蜘蛛夫人', '蜘蛛夫人'],
  ['猎人克莱文', '獵人克萊文'],
  // 陸劇 / 韓劇常見
  ['请回答1988', '請回答1988'],
  ['太阳的后裔', '太陽的後裔'],
  ['来自星星的你', '來自星星的你'],
  ['继承者们', '繼承者們'],
  ['蓝色大海的传说', '藍色海洋的傳說'],
  ['鬼怪', '孤單又燦爛的神－鬼怪'],
  ['爱的迫降', '愛的迫降'],
  ['机智的医生生活', '機智醫生生活'],
  ['机智的监狱生活', '機智牢房生活'],
  ['鱿鱼游戏', '魷魚遊戲'],
  ['黑暗荣耀', '黑暗榮耀'],
  ['顶楼', '上流戰爭'],
  [' Penthouse', '上流戰爭'],
  ['延禧攻略', '延禧攻略'],
  ['如懿传', '如懿傳'],
  ['甄嬛传', '後宮甄嬛傳'],
  ['琅琊榜', '琅琊榜'],
  ['三生三世十里桃花', '三生三世十里桃花'],
  ['陈情令', '陳情令'],
  ['庆余年', '慶餘年'],
  ['赘婿', '贅婿'],
  ['斗罗大陆', '斗羅大陸'],
  ['斗破苍穹', '斗破蒼穹'],
  ['完美世界', '完美世界'],
  ['吞噬星空', '吞噬星空'],
  ['仙逆', '仙逆'],
  ['凡人修仙传', '凡人修仙傳'],
  ['一人之下', '一人之下'],
  ['狐妖小红娘', '狐妖小紅娘'],
  ['刺客伍六七', '伍六七'],
  ['罗小黑战记', '羅小黑戰記'],
  ['哪吒之魔童降世', '哪吒之魔童降世'],
  ['姜子牙', '姜子牙'],
  ['大鱼海棠', '大魚海棠'],
  ['西游记之大圣归来', '西遊記之大聖歸來'],
  ['白蛇缘起', '白蛇：緣起'],
  ['青蛇劫起', '青蛇劫起'],
  ['新神榜哪吒重生', '新神榜：哪吒重生'],
  ['雄狮少年', '雄獅少年'],
  ['深海', '深海'],
  ['长安三万里', '長安三萬里'],
  ['热辣滚烫', '熱辣滾燙'],
  ['飞驰人生', '飛馳人生'],
  ['流浪地球', '流浪地球'],
  ['满江红', '滿江紅'],
  ['消失的她', '消失的她'],
  ['孤注一掷', '孤注一擲'],
  ['封神第一部', '封神第一部'],
  ['八角笼中', '八角籠中'],
  ['长空之王', '長空之王'],
  ['无名', '無名'],
  ['保你平安', '保你平安'],
  ['交换人生', '交換人生'],
  ['熊出没', '熊出沒'],
  ['大圣归来', '大聖歸來'],
  ['雷神', '雷神索爾'],
  // 韓 / 日 / 泰片（大陸譯名 -> 台灣譯名）
  ['釜山行2：半岛', '屍速列車：感染半島'],
  ['釜山行', '屍速列車'],
  ['寄生虫', '寄生上流'],
  ['老男孩', '原罪犯'],
  ['辩护人', '正義辯護人'],
  ['极限职业', '雞不可失'],
  ['与神同行', '與神同行'],
  ['千与千寻', '神隱少女'],
  ['哈尔的移动城堡', '霍爾的移動城堡'],
  ['幽灵公主', '魔法公主'],
  ['咒术回战', '咒術迴戰'],
  ['鬼灭之刃', '鬼滅之刃'],
  ['天才枪手', '模犯生'],
  ['鬼夫', '淒厲人妻'],
  ['初恋这件小事', '初戀那件小事'],
];

// Longest key first so specific titles win over series prefixes.
const SORTED = [...TW_TITLE_MAP].sort((a, b) => b[0].length - a[0].length);

/**
 * Display title in Taiwan form: apply mainland->Taiwan title mapping,
 * then convert remaining characters to Traditional.
 * Series numbers / suffixes are preserved (速度与激情9 -> 玩命關頭9).
 */
export function toTaiwanTitle(title: string): string {
  if (!title) return title;
  let out = toSimplified(title);
  for (const [mainland, taiwan] of SORTED) {
    const key = mainland.trim().toLowerCase();
    if (!key) continue;
    // 雷神 already followed by 索爾/索尔: don't double-append
    if (key === '雷神') {
      out = out.replace(/雷神(?!索)/g, taiwan);
      continue;
    }
    const idx = out.toLowerCase().indexOf(key);
    if (idx >= 0) {
      out = out.slice(0, idx) + taiwan + out.slice(idx + key.length);
    }
  }
  return toTraditional(out);
}

/**
 * Expand a search query with title-map equivalents both ways:
 * 玩命關頭 -> also 速度与激情; 速度与激情 -> also 玩命關頭.
 * Returns extra query strings (excluding the original).
 */
export function titleQueryExpansions(query: string): string[] {
  if (!query) return [];
  const simp = toSimplified(query);
  const lower = simp.toLowerCase();
  const extras = new Set<string>();
  for (const [mainland, taiwan] of SORTED) {
    const mKey = mainland.trim().toLowerCase();
    const tKey = toSimplified(taiwan).toLowerCase();
    if (mKey && lower.includes(mKey)) {
      extras.add(simp.replace(new RegExp(escapeRegExp(mainland.trim()), 'i'), taiwan));
    }
    if (tKey && tKey !== mKey && lower.includes(tKey)) {
      extras.add(simp.replace(new RegExp(escapeRegExp(toSimplified(taiwan)), 'i'), mainland.trim()));
    }
  }
  extras.delete(query);
  extras.delete(simp);
  return [...extras];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
