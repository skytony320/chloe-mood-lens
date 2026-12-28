import type { BabyMoodId, MoodAccent, MoodFamily } from '../types/hud';

export interface MoodFamilyMeta {
  id: MoodFamily;
  labelZh: string;
  emoji: string;
  accent: MoodAccent;
}

export interface MoodCatalogEntry {
  id: BabyMoodId;
  family: MoodFamily;
  labelZh: string;
  labelEn: string;
  emoji: string;
  accent: MoodAccent;
  triggerHintZh: string;
  earlyLines: string[];
  sustainedLines: string[];
}

export const MOOD_FAMILY_ORDER: MoodFamily[] = [
  'joy',
  'curiosity',
  'chatter',
  'sleepy',
  'pout',
  'fussy',
  'quirky',
  'calm',
];

export const MOOD_FAMILIES: Record<MoodFamily, MoodFamilyMeta> = {
  joy: { id: 'joy', labelZh: '開心笑意', emoji: '😊', accent: 'emerald' },
  curiosity: { id: 'curiosity', labelZh: '好奇探索', emoji: '👀', accent: 'sky' },
  chatter: { id: 'chatter', labelZh: '互動嘴仔', emoji: '💬', accent: 'cyan' },
  sleepy: { id: 'sleepy', labelZh: '眼瞓放空', emoji: '😴', accent: 'indigo' },
  pout: { id: 'pout', labelZh: '撒嬌委屈', emoji: '🥺', accent: 'amber' },
  fussy: { id: 'fussy', labelZh: '不適扭計', emoji: '😣', accent: 'rose' },
  quirky: { id: 'quirky', labelZh: '搞怪趣緻', emoji: '😜', accent: 'violet' },
  calm: { id: 'calm', labelZh: '乖巧平靜', emoji: '😌', accent: 'slate' },
};

export const MOOD_CATALOG: Record<BabyMoodId, MoodCatalogEntry> = {
  // ── joy (6) ───────────────────────────────────────────────
  grin_big: {
    id: 'grin_big',
    family: 'joy',
    labelZh: '開懷大笑',
    labelEn: 'BIG GRIN',
    emoji: '😄',
    accent: 'emerald',
    triggerHintZh: '大笑容＋張口開心',
    earlyLines: [
      '嘩！笑到見牙唔見眼喇（雖然未出牙）！',
      '哈哈！呢一招好笑呀，再嚟多一次！',
    ],
    sustainedLines: [
      '笑到成塊面珠仔彈起，今日幸福感爆燈！',
      '爸爸媽媽做嘅鬼臉真係滿分呀哈哈！',
      '嵐嵐大笑模式全開，快啲影低呢一刻！',
    ],
  },
  eye_smile: {
    id: 'eye_smile',
    family: 'joy',
    labelZh: '瞇眼甜笑',
    labelEn: 'EYE SMILE',
    emoji: '🥰',
    accent: 'emerald',
    triggerHintZh: '微笑＋眼尾瞇成彎月',
    earlyLines: [
      '嘻嘻，笑到對眼變咗兩隻小腰果～',
      '被你氹到成個人溶晒喇！',
    ],
    sustainedLines: [
      '眼仔瞇瞇望住你，呢種開心最真㗎！',
      '有爸爸媽媽喺身邊，嵐嵐成日都咁甜！',
      '笑到條縫咁細，但係我依然望實你㗎～',
    ],
  },
  sweet_smile: {
    id: 'sweet_smile',
    family: 'joy',
    labelZh: '微笑甜笑',
    labelEn: 'SWEET SMILE',
    emoji: '😊',
    accent: 'emerald',
    triggerHintZh: '嘴角輕柔上揚',
    earlyLines: [
      '嘴角郁郁下～好似有人氹我喎！',
      '咦嘻，你個樣好得意呀～',
    ],
    sustainedLines: [
      '靜靜地笑住望你，今日心情一百分！',
      '嘻嘻，望住你真係好開心呀！',
      '呢個淺笑專門留返畀最錫我嘅你哋～',
    ],
  },
  shy_smile: {
    id: 'shy_smile',
    family: 'joy',
    labelZh: '怕醜暗笑',
    labelEn: 'SHY SMILE',
    emoji: '☺️',
    accent: 'emerald',
    triggerHintZh: '輕笑＋垂眼或側望',
    earlyLines: [
      '哎呀唔好咁近望住我啦，有啲怕醜添～',
      '（偷偷笑）你讚得我咁甜，我都唔好意思！',
    ],
    sustainedLines: [
      '扮睇唔到你，其實個嘴角一路偷偷翹起！',
      '怕醜豬上線中，錫一啖先好再望我呀～',
      '畀你望到我面仔都熱熱哋喇～',
    ],
  },
  smirk_cheeky: {
    id: 'smirk_cheeky',
    family: 'joy',
    labelZh: '得戚偷笑',
    labelEn: 'CHEEKY SMIRK',
    emoji: '😏',
    accent: 'emerald',
    triggerHintZh: '單邊嘴角上揚',
    earlyLines: [
      '哼哼～我啱啱有個超聰明嘅 BB 諗法！',
      '（歪嘴笑）你唔知我收埋咗咩秘密呢？',
    ],
    sustainedLines: [
      '得戚仔上身，今日又要氹到大家團團轉！',
      '呢個表情夠唔夠串嘴可愛先？',
      '我知你好想攬我，但我偏要扮酷笑一笑～',
    ],
  },
  delighted_wow: {
    id: 'delighted_wow',
    family: 'joy',
    labelZh: '驚喜開心',
    labelEn: 'DELIGHTED',
    emoji: '🤩',
    accent: 'emerald',
    triggerHintZh: '微笑＋睜大眼挑眉',
    earlyLines: [
      '嘩！原來係咁㗎？好正呀！',
      '雙眼發光！呢個驚喜我好鍾意！',
    ],
    sustainedLines: [
      '世界咁多好玩嘢，我對眼都唔夠用喇！',
      '呢份開心即刻升到最高點，耶！',
      '快啲再拎出嚟睇下，我超級期待呀！',
    ],
  },

  // ── curiosity (6) ─────────────────────────────────────────
  wide_eyed_wonder: {
    id: 'wide_eyed_wonder',
    family: 'curiosity',
    labelZh: '驚呆睜眼',
    labelEn: 'WIDE WONDER',
    emoji: '😮',
    accent: 'sky',
    triggerHintZh: '睜大眼＋雙眉高抬',
    earlyLines: [
      '嘩——發生咩大事咁震撼呀？',
      '對眼睜到好似兩粒波子咁大！',
    ],
    sustainedLines: [
      '頭先嗰一幕令我震驚到唔記得眨眼！',
      '咦？點解可以咁神奇嘅呢？',
      '我個腦仔而家飛快處理緊呢個新發現！',
    ],
  },
  curious_scan: {
    id: 'curious_scan',
    family: 'curiosity',
    labelZh: '四圍探索',
    labelEn: 'EXPLORING',
    emoji: '👀',
    accent: 'sky',
    triggerHintZh: '眼神及頭部靈活周圍望',
    earlyLines: [
      '咦？嗰邊有咩咁得意嘅嘢呢？',
      '等我掃描下成間屋有咩新玩意先！',
    ],
    sustainedLines: [
      '左邊又有光、右邊又有聲，好忙呀！',
      '雷達啟動中，唔准有任何新嘢逃過我隻眼！',
      '呢個世界好大喎，樣樣都想睇真啲～',
    ],
  },
  head_tilt_curious: {
    id: 'head_tilt_curious',
    family: 'curiosity',
    labelZh: '歪頭問號',
    labelEn: 'HEAD TILT',
    emoji: '🤔',
    accent: 'sky',
    triggerHintZh: '頭部歪斜傾側觀察',
    earlyLines: [
      '咦？歪少少個頭睇會唔會清楚啲呢？',
      '（頭頂三個問號）你講緊邊樣嘢呀？',
    ],
    sustainedLines: [
      '呢個角度幾特別喎，我再諗多陣先～',
      '嵐嵐問號模式：點解大人講嘢咁有趣嘅？',
      '換個角度望，成個客廳好似唔同咗！',
    ],
  },
  looking_up_dream: {
    id: 'looking_up_dream',
    family: 'curiosity',
    labelZh: '抬眼好奇',
    labelEn: 'LOOKING UP',
    emoji: '🙄',
    accent: 'sky',
    triggerHintZh: '視線明顯向上望',
    earlyLines: [
      '天花板上面係咪有隻小飛象呀？',
      '嘩，頂燈嗰度好似閃緊咁得意喎～',
    ],
    sustainedLines: [
      '唔知上面個世界係咪軟綿綿咁呢？',
      '望上去睇到好多唔同嘅影子郁緊！',
      '（沉思望天）幾時先可以飛上去摸下呢？',
    ],
  },
  looking_down_study: {
    id: 'looking_down_study',
    family: 'curiosity',
    labelZh: '低頭研究',
    labelEn: 'STUDYING',
    emoji: '🧐',
    accent: 'sky',
    triggerHintZh: '視線專注望向下側',
    earlyLines: [
      '等我研究下自己隻手仔同腳仔點運作先！',
      '咦？呢件衫上面啲花紋好似識郁喎？',
    ],
    sustainedLines: [
      '小小科學家模式：專心檢查下面嘅細節！',
      '原來我雙手係咁聽話嘅，神奇～',
      '唔好阻我，我呢刻研究緊人生第一件玩具！',
    ],
  },
  side_eye_peek: {
    id: 'side_eye_peek',
    family: 'curiosity',
    labelZh: '斜眼偷望',
    labelEn: 'SIDE EYE',
    emoji: '👀',
    accent: 'sky',
    triggerHintZh: '眼球明顯向左或右偷望',
    earlyLines: [
      '（斜眼望過去）你以為我唔知你喺度呀？',
      '偷偷望下隔離做緊咩先，唔好出聲！',
    ],
    sustainedLines: [
      '個頭唔郁，但對眼已經睇穿晒全局！',
      '（暗中觀察）睇下你有冇偷食好嘢唔分畀我？',
      '靈魂眼珠仔啟動，全方位警戒中！',
    ],
  },

  // ── chatter (6) ───────────────────────────────────────────
  babble_chat: {
    id: 'babble_chat',
    family: 'chatter',
    labelZh: '郁嘴傾偈',
    labelEn: 'BABBLING',
    emoji: '💬',
    accent: 'cyan',
    triggerHintZh: '張口節奏開合想說話',
    earlyLines: [
      '（細細聲郁嘴）喂～我準備好同你傾偈喇！',
      '等我練下個嘴仔先，好快講嘢畀你聽！',
    ],
    sustainedLines: [
      '你聽唔聽到我同你講緊好重要嘅 BB 話呀？',
      '唔～我仲差少少就出到聲㗎喇，唔好行開！',
      '快啲回應下我嘛，我有好多故事想講～',
    ],
  },
  o_mouth_coo: {
    id: 'o_mouth_coo',
    family: 'chatter',
    labelZh: 'O嘴發聲',
    labelEn: 'O-MOUTH COO',
    emoji: '😯',
    accent: 'cyan',
    triggerHintZh: '嘴型呈圓潤「O」字',
    earlyLines: [
      '哦——個嘴仔變咗一粒小圓餅！',
      '唔～「O」音練習開始！聽唔聽到呀？',
    ],
    sustainedLines: [
      '我而家係一隻識發出「喔喔」聲嘅可愛魚仔！',
      '呢個 O 嘴形狀係唔係超級標準先？',
      '（嘟圓嘴仔）準備好接收你個飛吻喇～',
    ],
  },
  hungry_smack: {
    id: 'hungry_smack',
    family: 'chatter',
    labelZh: '尋乳開餐',
    labelEn: 'HUNGRY CUE',
    emoji: '🍼',
    accent: 'cyan',
    triggerHintZh: '張口節奏尋覓＋收嘴動作',
    earlyLines: [
      '（唧唧嘴）喂，肚仔好似打緊少少鼓喎…',
      '係咪差唔多到我飲 HiPP 奶嘅時間喇？',
    ],
    sustainedLines: [
      '細細聲提你：我個胃仔已經空出位置喇！',
      '聞到奶香味咁…快啲幫我開餐啦！',
      '再唔開奶，我可能就要出動呼叫警報㗎喇～',
    ],
  },
  blowing_bubbles: {
    id: 'blowing_bubbles',
    family: 'chatter',
    labelZh: '玩口水波',
    labelEn: 'BUBBLES',
    emoji: '🫧',
    accent: 'cyan',
    triggerHintZh: '張口＋嘟圓嘴吹泡動作',
    earlyLines: [
      '噗嚕嚕～等我表演吹個口水波波畀你睇！',
      '（微張嘟嘴）口水工廠今日正式開工！',
    ],
    sustainedLines: [
      '記得幫我預備好口水肩，波波陸續有嚟！',
      '咁樣「噗」一聲真係好好玩呀～',
      '嵐嵐專屬口水泡泡秀，免費入場睇！',
    ],
  },
  singing_mouth: {
    id: 'singing_mouth',
    family: 'chatter',
    labelZh: '張口唱K',
    labelEn: 'SINGING',
    emoji: '🎤',
    accent: 'cyan',
    triggerHintZh: '持續張口放鬆＋輕鬆神態',
    earlyLines: [
      '啦啦啦～嵐嵐小型演唱會而家開始！',
      '（大張口）高音部分要嚟喇，準備掌聲！',
    ],
    sustainedLines: [
      '冇咪高峰都唔緊要，氣勢一定要夠足！',
      '呀唔～呢首歌獻畀最錫我嘅爸爸媽媽！',
      'encore！encore！等我再唱多一段先！',
    ],
  },
  lip_bite_play: {
    id: 'lip_bite_play',
    family: 'chatter',
    labelZh: '咬嘴仔玩',
    labelEn: 'LIP PLAY',
    emoji: '😋',
    accent: 'cyan',
    triggerHintZh: '輕捲上下唇＋探索口型',
    earlyLines: [
      '（捲下嘴唇）咦，原來嘴唇咁軟綿綿咁得意！',
      '無牙仔都可以練習咬咬嘴玩㗎～',
    ],
    sustainedLines: [
      '我而家研究緊用個嘴唇可以做幾多款造型！',
      '（抿住嘴仔）係咪覺得我呢招好萌呢？',
      '呢個就係傳說中嘅 BB 嘴部體操！',
    ],
  },

  // ── sleepy (5) ────────────────────────────────────────────
  big_yawn: {
    id: 'big_yawn',
    family: 'sleepy',
    labelZh: '大打喊露',
    labelEn: 'BIG YAWN',
    emoji: '🥱',
    accent: 'indigo',
    triggerHintZh: '大張口＋瞇眼持續 ≥0.45 秒',
    earlyLines: [
      '啊——好大個喊露！眼瞓訊號收到未？',
      '唔…張大個嘴伸個懶腰先，準備入睡！',
    ],
    sustainedLines: [
      '呢個喊露傳染力爆燈，你有冇跟住打呀？',
      '電池剩返最後 10%，快啲準備哄睡模式！',
      '啊——瞓前最後一次深呼吸～',
    ],
  },
  dozing_off: {
    id: 'dozing_off',
    family: 'sleepy',
    labelZh: '眼皮打架',
    labelEn: 'DOZING OFF',
    emoji: '😪',
    accent: 'indigo',
    triggerHintZh: '雙眼垂重或反覆慢眨眼',
    earlyLines: [
      '唔…對眼開始有啲重重哋…',
      '我冇眼瞓…我只係眨眼眨得慢少少…',
    ],
    sustainedLines: [
      '幫我較暗啲燈、靜靜地陪我發個甜夢啦…',
      '眼皮已經跌緊落嚟喇，撐唔住喇…',
      '唔好再引我笑喇，嵐嵐要叉電呀～',
    ],
  },
  deep_sleep: {
    id: 'deep_sleep',
    family: 'sleepy',
    labelZh: '香甜熟睡',
    labelEn: 'DEEP SLEEP',
    emoji: '😴',
    accent: 'indigo',
    triggerHintZh: '雙眼持續緊閉放鬆 ≥1.2 秒',
    earlyLines: [
      'Zzz…嵐嵐已經安全降落夢之島喇。',
      '（呼吸平穩）靜靜地，唔好嘈醒我呀…',
    ],
    sustainedLines: [
      '發緊一個有奶奶飲同抱抱嘅超級甜夢…',
      '記得清空床面安全瞓覺，Zzz…',
      '叉電中…醒返再繼續同你哋玩啦！',
    ],
  },
  zoned_out: {
    id: 'zoned_out',
    family: 'sleepy',
    labelZh: '呆呆放空',
    labelEn: 'ZONED OUT',
    emoji: '🫥',
    accent: 'indigo',
    triggerHintZh: '視線靜止無表情持續 ≥2.5 秒',
    earlyLines: [
      '（靈魂出竅中）咦？你頭先叫我呀？',
      '系統緩衝緊…請稍候再重新開機。',
    ],
    sustainedLines: [
      '（已讀不回）我個腦仔去咗雲端散步～',
      '可能係剛玩完太攰，等我放空充電先。',
      '呆萌省電模式啟動，CPU 休息中。',
    ],
  },
  rubbing_tired: {
    id: 'rubbing_tired',
    family: 'sleepy',
    labelZh: '攰到皺眼',
    labelEn: 'TIRED SQUINT',
    emoji: '😫',
    accent: 'indigo',
    triggerHintZh: '瞇眼＋輕皺鼻或眉頭微蹙',
    earlyLines: [
      '對眼有啲掹掹哋，真係夠鐘瞓覺喇…',
      '玩得太盡興喇，而家開始攰攰哋。',
    ],
    sustainedLines: [
      '好似想捽眼喇，快啲抱我去暗暗哋嘅地方～',
      '再唔瞓我怕一陣會進入攰過頭扭計模式呀！',
      '輕輕掃下我背脊，好快就瞓著㗎喇…',
    ],
  },

  // ── pout (5) ──────────────────────────────────────────────
  pout_grieved: {
    id: 'pout_grieved',
    family: 'pout',
    labelZh: '扁嘴委屈',
    labelEn: 'POUTING',
    emoji: '🥺',
    accent: 'amber',
    triggerHintZh: '嘴角下撇＋眉頭輕蹙',
    earlyLines: [
      '哼，個嘴扁扁哋喇喎…',
      '點解唔理我多一陣呢？',
    ],
    sustainedLines: [
      '委屈豬上線中…等緊爸爸媽媽安撫。',
      '唔公平呀，要錫返一啖先原諒你～',
      '個嘴已經向下彎到咁，仲唔過嚟氹我？',
    ],
  },
  want_hug: {
    id: 'want_hug',
    family: 'pout',
    labelZh: '撒嬌要抱',
    labelEn: 'WANT HUG',
    emoji: '🥹',
    accent: 'amber',
    triggerHintZh: '內眉八字上揚＋輕扁嘴',
    earlyLines: [
      '（水汪汪八字眉）我要抱抱呀…',
      '快啲伸開雙手接住呢隻小樹熊啦！',
    ],
    sustainedLines: [
      '只要挨住你個膊頭，我就乜都唔怕喇～',
      '呢個八字眉眼神殺，有邊個頂得順唔抱呀？',
      '需要 100% 真人暖爐抱抱補充能量！',
    ],
  },
  sulking_huff: {
    id: 'sulking_huff',
    family: 'pout',
    labelZh: '嘟嘴扭計',
    labelEn: 'SULKING',
    emoji: '😤',
    accent: 'amber',
    triggerHintZh: '真實下撇＋抿唇嘟嘴',
    earlyLines: [
      '哼！我而家決定要扮嬲豬五秒鐘！',
      '唔理你喇～（但其實好想你嚟氹我）',
    ],
    sustainedLines: [
      '我個小嘴撇晒出嚟，快啲認輸抱抱我！',
      '再唔哄我，我會將嬲豬計時延長㗎！',
      '好啦好啦，其實一抱住就即刻冇事喇～',
    ],
  },
  about_to_cry: {
    id: 'about_to_cry',
    family: 'pout',
    labelZh: '快要爆喊',
    labelEn: 'ABOUT TO CRY',
    emoji: '😢',
    accent: 'amber',
    triggerHintZh: '明顯下撇＋眉頭緊蹙或微張',
    earlyLines: [
      '警報！眼淚仔就快喺眼眶排隊跌落嚟！',
      '我忍住緊㗎喇…快啲抱抱救場啦！',
    ],
    sustainedLines: [
      '仲有幾秒就轉入高分貝呼叫模式喇！',
      '檢查下係咪肚餓、濕片定係好眼瞓呀？',
      '爸爸媽媽救命呀，我真係好委屈喇！',
    ],
  },
  clingy_whine: {
    id: 'clingy_whine',
    family: 'pout',
    labelZh: '嗲嗲求哄',
    labelEn: 'CLINGY',
    emoji: '🥲',
    accent: 'amber',
    triggerHintZh: '內眉微揚＋輕扁嘴或細聲互動',
    earlyLines: [
      '唔～唔好行開啦，陪住嵐嵐嘛…',
      '我想黏實你哋做今日最黐身嘅 BB！',
    ],
    sustainedLines: [
      '哼哼唧唧…其實我只係好想你同我傾偈。',
      '摸下我隻手仔，咁樣就夠安心喇～',
      '今日嘅撒嬌額度仲有好多未用呀！',
    ],
  },

  // ── fussy (5) ─────────────────────────────────────────────
  frown_grumpy: {
    id: 'frown_grumpy',
    family: 'fussy',
    labelZh: '皺眉唔爽',
    labelEn: 'GRUMPY',
    emoji: '😠',
    accent: 'rose',
    triggerHintZh: '眉頭下壓皺緊',
    earlyLines: [
      '眉頭皺起喇，係咪有啲唔舒服呢？',
      '唔鍾意呢個姿勢，想轉下位呀。',
    ],
    sustainedLines: [
      '小眉頭打咗個死結，快啲幫我解開啦！',
      '呢個情況我唔係好滿意，請盡快處理～',
      '快啲檢查下件衫有冇焗住、或者有冇風呀！',
    ],
  },
  crying_loud: {
    id: 'crying_loud',
    family: 'fussy',
    labelZh: '大喊求救',
    labelEn: 'CRYING LOUD',
    emoji: '😭',
    accent: 'rose',
    triggerHintZh: '大張口＋緊皺眉或高音量',
    earlyLines: [
      '哇——爸爸媽媽快啲過嚟呀！',
      '急急急！我而家有重要需求要報告！',
    ],
    sustainedLines: [
      '快啲順序檢查：尿片、奶量、掃風、溫度！',
      '抱起輕輕搖一搖、畀啲安全感我好唔好？',
      '如持續異常尖聲哭鬧或發燒，記得盡快睇醫生！',
    ],
  },
  nose_scrunch_ew: {
    id: 'nose_scrunch_ew',
    family: 'fussy',
    labelZh: '皺鼻嫌棄',
    labelEn: 'NOSE SCRUNCH',
    emoji: '😖',
    accent: 'rose',
    triggerHintZh: '明顯皺鼻＋掀上唇表情',
    earlyLines: [
      '咦——嗰陣味／嗰個口感好似麻麻哋喎！',
      '（皺起鼻仔）唔要唔要，快啲拎開！',
    ],
    sustainedLines: [
      '嵐嵐內建質檢雷達響起：呢樣唔合心水！',
      '連鼻仔都皺晒，呢個反應夠唔夠真實？',
      '唔係好鍾意呢個感覺，幫我換一樣啦～',
    ],
  },
  straining_push: {
    id: 'straining_push',
    family: 'fussy',
    labelZh: '用力便便',
    labelEn: 'STRAINING',
    emoji: '😬',
    accent: 'rose',
    triggerHintZh: '皺眉＋緊閉抿唇用力狀',
    earlyLines: [
      '唔…面仔紅紅，我好似進行緊重大任務！',
      '等一等，唔好震我，嵐嵐要集中運氣！',
    ],
    sustainedLines: [
      '（用力中）差少少喇…大家幫我打氣！',
      '如果一陣有味，記得幫我換片兼抹乾淨～',
      '排便係正常動作，放鬆陪我慢慢完成啦！',
    ],
  },
  restless_fussy: {
    id: 'restless_fussy',
    family: 'fussy',
    labelZh: '煩躁郁動',
    labelEn: 'RESTLESS',
    emoji: '😣',
    accent: 'rose',
    triggerHintZh: '皺眉同時頭部頻密左右擺動',
    earlyLines: [
      '好似點擺個位都唔係好舒服咁…',
      '（擰來擰去）唔知道自己想點呀！',
    ],
    sustainedLines: [
      '可能係過度刺激或者好攰，帶我去靜少少嘅位啦。',
      '試下檢查會唔會太熱／太凍或者尿片濕咗～',
      '畀個安靜抱抱等我慢慢平復返落嚟。',
    ],
  },

  // ── quirky (4) ────────────────────────────────────────────
  wink_flirt: {
    id: 'wink_flirt',
    family: 'quirky',
    labelZh: '單眼放電',
    labelEn: 'WINK',
    emoji: '😉',
    accent: 'violet',
    triggerHintZh: '單眼明顯閉合而另一眼睜開',
    earlyLines: [
      '（單眼眨一眨）有冇畀我電親先？',
      '呢招單眼放電係我啱啱秘密練成㗎！',
    ],
    sustainedLines: [
      '雖然未必控得咁準，但係咪一樣超級可愛！',
      '收到我嘅秘密暗號未？係錫你一啖呀！',
      '搞怪嵐嵐今日營業中，快啲畀返個 Wink 我！',
    ],
  },
  skeptical_brow: {
    id: 'skeptical_brow',
    family: 'quirky',
    labelZh: '挑眉懷疑',
    labelEn: 'SKEPTICAL',
    emoji: '🤨',
    accent: 'violet',
    triggerHintZh: '單邊高低眉＋微抿唇',
    earlyLines: [
      '（高低眉）下？你講緊嘅係真定假㗎？',
      '等我用懷疑嘅眼神審視下你先！',
    ],
    sustainedLines: [
      '你話「最後一啖」⋯⋯我信你一次定兩次好？',
      '呢句說話聽落好可疑喎，嵐嵐法官開庭！',
      '冇證據我係唔會輕易上當㗎哼！',
    ],
  },
  crooked_mouth: {
    id: 'crooked_mouth',
    family: 'quirky',
    labelZh: '歪嘴搞怪',
    labelEn: 'CROOKED MOUTH',
    emoji: '🤪',
    accent: 'violet',
    triggerHintZh: '嘴型或下巴明顯偏向一側',
    earlyLines: [
      '（扯歪嘴仔）我係今日嘅表情包冠軍！',
      '無聊玩下歪嘴造型，係咪好搞笑呢？',
    ],
    sustainedLines: [
      '呢張相一定會成為以後大個嘅黑歷史哈哈！',
      '我個嘴仔今日有自己嘅獨立想法～',
      '再影多幾張，我要集齊全套搞怪系列！',
    ],
  },
  puffy_cheeks: {
    id: 'puffy_cheeks',
    family: 'quirky',
    labelZh: '鼓腮賣萌',
    labelEn: 'PUFFY CHEEKS',
    emoji: '🐡',
    accent: 'violet',
    triggerHintZh: '雙頰鼓起圓潤（河豚嘴）',
    earlyLines: [
      '（谷起兩塊面珠）睇我扮一隻小河豚！',
      '米芝蓮面珠仔加碼充氣中～',
    ],
    sustainedLines: [
      '呢兩粒彈彈面珠好似糯米糍咁想唔想搣呢？',
      '唔准笑我！我只係喺度練緊吹氣大法！',
      '鼓埋腮都咁得意，我都佩服自己呀！',
    ],
  },

  // ── calm (3) ──────────────────────────────────────────────
  focused_gaze: {
    id: 'focused_gaze',
    family: 'calm',
    labelZh: '專注凝視',
    labelEn: 'FOCUSED',
    emoji: '🧐',
    accent: 'slate',
    triggerHintZh: '目光定焦平穩＋輕抿嘴',
    earlyLines: [
      '（靜靜思考人生）等我睇真啲呢個世界先。',
      '專注力滿格，唔好打擾我研究！',
    ],
    sustainedLines: [
      '其實我係度默默記住爸爸媽媽嘅樣呀～',
      '我好認真㗎，每一個細節都記喺腦仔度！',
      '呆萌專注 mode，思考緊下一餐幾時開飯。',
    ],
  },
  cozy_content: {
    id: 'cozy_content',
    family: 'calm',
    labelZh: '滿足寫意',
    labelEn: 'COZY CONTENT',
    emoji: '😊',
    accent: 'slate',
    triggerHintZh: '神態柔和＋極輕微嘴角上揚',
    earlyLines: [
      '暖笠笠又好舒服，人生真係好寫意～',
      '飲飽飽或者啱啱抱完，就係呢種感覺啦！',
    ],
    sustainedLines: [
      '而家嘅舒適指數去到 100 分，好滿足！',
      '靜靜地享受親子慢時光，咁樣已經好幸福。',
      '多謝你哋照顧得我咁舒服呀～',
    ],
  },
  calm_zen: {
    id: 'calm_zen',
    family: 'calm',
    labelZh: '平靜放鬆',
    labelEn: 'CALM ZEN',
    emoji: '😌',
    accent: 'slate',
    triggerHintZh: '眉眼與嘴角自然放鬆',
    earlyLines: [
      '而家好舒服好寫意～就咁陪住我啦。',
      '風平浪靜，乖乖 BB 模式中。',
    ],
    sustainedLines: [
      '咁樣靜靜地望住你好安心呀～',
      '身心放鬆，繼續享受親子慢時光。',
      '今日個狀態幾 Chill 喎！',
    ],
  },
};

export const ALL_MOOD_IDS: BabyMoodId[] = Object.keys(MOOD_CATALOG) as BabyMoodId[];

export const SMILE_CAPTURE_MOODS: ReadonlySet<BabyMoodId> = new Set<BabyMoodId>([
  'grin_big',
  'eye_smile',
  'sweet_smile',
  'delighted_wow',
]);
