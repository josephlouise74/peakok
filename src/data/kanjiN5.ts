import type { KanjiCategory, KanjiN5Entry, KanjiReading } from "../types";

// Kanji set: the widely-accepted JLPT N5 list (~103 kanji) matching the
// KANJIDIC `jlpt-n5` grade used by most N5 resources. Where N5 lists disagree,
// the common-core reading is preferred. Readings were cross-checked for
// correctness; only the most common N5-appropriate readings are listed.
//
// Categories are a pedagogical split for the deck explorer:
//   numbers / time / people / body / nature / places / verbs-adjectives / core

type Spec = readonly [
  character: string,
  category: KanjiCategory,
  onyomi: readonly (readonly [kana: string, romaji: string])[],
  kunyomi: readonly (readonly [kana: string, romaji: string])[],
  meaning: string,
  word: string,
  reading: string,
  exampleMeaning: string,
];

const r = (kana: string, romaji: string): KanjiReading => ({ kana, romaji });

const SPECS: readonly Spec[] = [
  // ---- numbers ----
  ["一", "numbers", [["いち", "ichi"]], [["ひと", "hito"], ["ひとつ", "hitotsu"]], "one", "一つ", "ひとつ", "one thing"],
  ["二", "numbers", [["に", "ni"]], [["ふた", "futa"], ["ふたつ", "futatsu"]], "two", "二人", "ふたり", "two people"],
  ["三", "numbers", [["さん", "san"]], [["み", "mi"], ["みっつ", "mittsu"]], "three", "三月", "さんがつ", "March"],
  ["四", "numbers", [["し", "shi"]], [["よん", "yon"], ["よ", "yo"], ["よっつ", "yottsu"]], "four", "四月", "しがつ", "April"],
  ["五", "numbers", [["ご", "go"]], [["いつ", "itsu"], ["いつつ", "itsutsu"]], "five", "五日", "いつか", "the 5th day"],
  ["六", "numbers", [["ろく", "roku"]], [["む", "mu"], ["むっつ", "muttsu"]], "six", "六月", "ろくがつ", "June"],
  ["七", "numbers", [["しち", "shichi"], ["なな", "nana"]], [["なな", "nana"], ["ななつ", "nanatsu"]], "seven", "七月", "しちがつ", "July"],
  ["八", "numbers", [["はち", "hachi"]], [["や", "ya"], ["やっつ", "yattsu"]], "eight", "八つ", "やっつ", "eight things"],
  ["九", "numbers", [["きゅう", "kyuu"], ["く", "ku"]], [["ここの", "kokono"], ["ここのつ", "kokonotsu"]], "nine", "九月", "くがつ", "September"],
  ["十", "numbers", [["じゅう", "juu"]], [["とお", "too"], ["と", "to"]], "ten", "十日", "とおか", "the 10th day"],
  ["百", "numbers", [["ひゃく", "hyaku"]], [], "hundred", "百円", "ひゃくえん", "100 yen"],
  ["千", "numbers", [["せん", "sen"]], [], "thousand", "千円", "せんえん", "1,000 yen"],
  ["万", "numbers", [["まん", "man"]], [], "ten thousand", "一万円", "いちまんえん", "10,000 yen"],
  ["円", "numbers", [["えん", "en"]], [], "yen; circle", "円", "えん", "yen"],
  // ---- time ----
  ["時", "time", [["じ", "ji"]], [["とき", "toki"]], "time; hour", "時間", "じかん", "time"],
  ["分", "time", [["ぶん", "bun"], ["ふん", "fun"]], [["わける", "wakeru"]], "minute; to divide", "五分", "ごふん", "five minutes"],
  ["半", "time", [["はん", "han"]], [], "half", "半分", "はんぶん", "half"],
  ["週", "time", [["しゅう", "shuu"]], [], "week", "毎週", "まいしゅう", "every week"],
  ["年", "time", [["ねん", "nen"]], [["とし", "toshi"]], "year", "今年", "ことし", "this year"],
  ["月", "time", [["がつ", "gatsu"], ["げつ", "getsu"]], [["つき", "tsuki"]], "month; moon", "一月", "いちがつ", "January"],
  ["日", "time", [["にち", "nichi"], ["じつ", "jitsu"]], [["ひ", "hi"], ["か", "ka"]], "day; sun", "今日", "きょう", "today"],
  ["曜", "time", [["よう", "you"]], [], "weekday suffix", "曜日", "ようび", "day of the week"],
  ["火", "time", [["か", "ka"]], [["ひ", "hi"]], "fire", "火曜日", "かようび", "Tuesday"],
  ["水", "time", [["すい", "sui"]], [["みず", "mizu"]], "water", "水曜日", "すいようび", "Wednesday"],
  ["木", "time", [["もく", "moku"], ["ぼく", "boku"]], [["き", "ki"]], "tree", "木曜日", "もくようび", "Thursday"],
  ["金", "time", [["きん", "kin"], ["こん", "kon"]], [["かね", "kane"]], "gold; money", "金曜日", "きんようび", "Friday"],
  ["土", "time", [["ど", "do"], ["と", "to"]], [["つち", "tsuchi"]], "earth; soil", "土曜日", "どようび", "Saturday"],
  ["今", "time", [["こん", "kon"]], [["いま", "ima"]], "now", "今", "いま", "now"],
  ["毎", "time", [["まい", "mai"]], [], "every", "毎日", "まいにち", "every day"],
  ["今日", "time", [], [["きょう", "kyou"], ["こんにち", "konnichi"]], "today", "今日", "きょう", "today"],
  ["早", "time", [["そう", "sou"]], [["はや", "haya"], ["はやい", "hayai"]], "early", "早い", "はやい", "early"],
  ["晩", "time", [["ばん", "ban"]], [], "evening", "晩ごはん", "ばんごはん", "dinner"],
  ["午", "time", [["ご", "go"]], [], "noon", "午前", "ごぜん", "a.m."],
  // ---- people ----
  ["人", "people", [["じん", "jin"], ["にん", "nin"]], [["ひと", "hito"]], "person", "人", "ひと", "person"],
  ["男", "people", [["だん", "dan"], ["なん", "nan"]], [["おとこ", "otoko"]], "man", "男の人", "おとこのひと", "man"],
  ["女", "people", [["じょ", "jo"], ["にょ", "nyo"]], [["おんな", "onna"], ["め", "me"]], "woman", "女の人", "おんなのひと", "woman"],
  ["子", "people", [["し", "shi"], ["す", "su"]], [["こ", "ko"], ["ね", "ne"]], "child", "子ども", "こども", "child"],
  ["父", "people", [["ふ", "fu"]], [["ちち", "chichi"]], "father", "父", "ちち", "my father"],
  ["母", "people", [["ぼ", "bo"]], [["はは", "haha"]], "mother", "母", "はは", "my mother"],
  ["友", "people", [["ゆう", "yuu"]], [["とも", "tomo"]], "friend", "友だち", "ともだち", "friend"],
  ["先", "people", [["せん", "sen"]], [["さき", "saki"]], "ahead; previous", "先生", "せんせい", "teacher"],
  ["生", "people", [["せい", "sei"], ["しょう", "shou"]], [["いきる", "ikiru"], ["うまれる", "umareru"], ["なま", "nama"]], "life; birth", "生徒", "せいと", "student"],
  // ---- body ----
  ["手", "body", [["しゅ", "shu"]], [["て", "te"]], "hand", "手", "て", "hand"],
  ["足", "body", [["そく", "soku"]], [["あし", "ashi"], ["たりる", "tariru"]], "foot; leg", "足", "あし", "foot"],
  ["目", "body", [["もく", "moku"]], [["め", "me"]], "eye", "目", "め", "eye"],
  ["耳", "body", [["じ", "ji"]], [["みみ", "mimi"]], "ear", "耳", "みみ", "ear"],
  ["口", "body", [["こう", "kou"], ["く", "ku"]], [["くち", "kuchi"], ["ぐち", "guchi"]], "mouth", "口", "くち", "mouth"],
  // ---- nature ----
  ["山", "nature", [["さん", "san"]], [["やま", "yama"]], "mountain", "山", "やま", "mountain"],
  ["川", "nature", [["せん", "sen"]], [["かわ", "kawa"]], "river", "川", "かわ", "river"],
  ["空", "nature", [["くう", "kuu"]], [["そら", "sora"], ["あく", "aku"]], "sky", "空", "そら", "sky"],
  ["気", "nature", [["き", "ki"], ["け", "ke"]], [], "spirit; air", "元気", "げんき", "energy; healthy"],
  // ---- places ----
  ["上", "places", [["じょう", "jou"]], [["うえ", "ue"], ["あがる", "agaru"]], "up; above", "上", "うえ", "above; on"],
  ["下", "places", [["か", "ka"], ["げ", "ge"]], [["した", "shita"], ["さがる", "sagaru"]], "down; below", "下", "した", "below; under"],
  ["中", "places", [["ちゅう", "chuu"]], [["なか", "naka"]], "middle; inside", "中", "なか", "inside"],
  ["右", "places", [["う", "u"], ["ゆう", "yuu"]], [["みぎ", "migi"]], "right", "右", "みぎ", "right"],
  ["左", "places", [["さ", "sa"]], [["ひだり", "hidari"]], "left", "左", "ひだり", "left"],
  ["外", "places", [["がい", "gai"], ["げ", "ge"]], [["そと", "soto"], ["ほか", "hoka"]], "outside", "外", "そと", "outside"],
  ["内", "places", [["ない", "nai"], ["だい", "dai"]], [["うち", "uchi"]], "inside", "内側", "うちがわ", "inside"],
  ["家", "places", [["か", "ka"], ["け", "ke"]], [["いえ", "ie"], ["や", "ya"]], "house; home", "家", "いえ", "house"],
  ["校", "places", [["こう", "kou"]], [], "school", "学校", "がっこう", "school"],
  ["駅", "places", [["えき", "eki"]], [], "station", "駅", "えき", "station"],
  ["店", "places", [["てん", "ten"]], [["みせ", "mise"], ["たな", "tana"]], "shop", "店", "みせ", "store"],
  ["社", "places", [["しゃ", "sha"]], [], "company; shrine", "会社", "かいしゃ", "company"],
  // ---- verbs-adjectives ----
  ["見", "verbs-adjectives", [["けん", "ken"]], [["み", "mi"], ["みる", "miru"]], "to see", "見る", "みる", "to see"],
  ["聞", "verbs-adjectives", [["ぶん", "bun"], ["もん", "mon"]], [["き", "ki"], ["きく", "kiku"]], "to hear; to ask", "聞く", "きく", "to listen"],
  ["食", "verbs-adjectives", [["しょく", "shoku"], ["じき", "jiki"]], [["た", "ta"], ["く", "ku"], ["たべる", "taberu"]], "to eat; food", "食べる", "たべる", "to eat"],
  ["飲", "verbs-adjectives", [["いん", "in"]], [["の", "no"], ["のむ", "nomu"]], "to drink", "飲む", "のむ", "to drink"],
  ["行", "verbs-adjectives", [["こう", "kou"], ["ぎょう", "gyou"]], [["い", "i"], ["ゆ", "yu"], ["いく", "iku"], ["ゆく", "yuku"]], "to go", "行く", "いく", "to go"],
  ["来", "verbs-adjectives", [["らい", "rai"]], [["く", "ku"], ["きた", "kita"]], "to come", "来る", "くる", "to come"],
  ["帰", "verbs-adjectives", [["き", "ki"]], [["かえ", "kae"], ["かえる", "kaeru"]], "to return", "帰る", "かえる", "to go home"],
  ["立", "verbs-adjectives", [["りつ", "ritsu"]], [["た", "ta"], ["たつ", "tatsu"]], "to stand", "立つ", "たつ", "to stand"],
  ["会", "verbs-adjectives", [["かい", "kai"]], [["あ", "a"], ["あう", "au"]], "to meet; association", "会う", "あう", "to meet"],
  ["読", "verbs-adjectives", [["どく", "doku"], ["とく", "toku"]], [["よ", "yo"], ["よむ", "yomu"]], "to read", "読む", "よむ", "to read"],
  ["書", "verbs-adjectives", [["しょ", "sho"]], [["か", "ka"], ["かく", "kaku"]], "to write", "書く", "かく", "to write"],
  ["言", "verbs-adjectives", [["げん", "gen"], ["ごん", "gon"]], [["い", "i"], ["いう", "iu"]], "to say", "言う", "いう", "to say"],
  ["開", "verbs-adjectives", [["かい", "kai"]], [["ひら", "hira"], ["ひらく", "hiraku"], ["あける", "akeru"]], "to open", "開く", "あく", "to open"],
  ["閉", "verbs-adjectives", [["へい", "hei"]], [["と", "to"], ["し", "shi"], ["とじる", "tojiru"], ["しめる", "shimeru"]], "to close", "閉める", "しめる", "to close"],
  ["入", "verbs-adjectives", [["にゅう", "nyuu"]], [["い", "i"], ["はい", "hai"], ["はいる", "hairu"]], "to enter", "入る", "はいる", "to enter"],
  ["出", "verbs-adjectives", [["しゅつ", "shutsu"]], [["で", "de"], ["だ", "da"]], "to exit; to go out", "出る", "でる", "to go out"],
  ["休", "verbs-adjectives", [["きゅう", "kyuu"]], [["やす", "yasu"], ["やすむ", "yasumu"]], "to rest", "休む", "やすむ", "to rest"],
  ["高", "verbs-adjectives", [["こう", "kou"]], [["たか", "taka"], ["たかい", "takai"]], "high; expensive", "高い", "たかい", "expensive"],
  ["安", "verbs-adjectives", [["あん", "an"]], [["やす", "yasu"], ["やすい", "yasui"]], "cheap; safe", "安い", "やすい", "cheap"],
  ["新", "verbs-adjectives", [["しん", "shin"]], [["あたら", "atara"], ["あたらしい", "atarashii"]], "new", "新しい", "あたらしい", "new"],
  ["古", "verbs-adjectives", [["こ", "ko"]], [["ふる", "furu"], ["ふるい", "furui"]], "old", "古い", "ふるい", "old"],
  ["長", "verbs-adjectives", [["ちょう", "chou"]], [["なが", "naga"], ["ながい", "nagai"]], "long", "長い", "ながい", "long"],
  ["小", "verbs-adjectives", [["しょう", "shou"]], [["ちい", "chii"], ["こ", "ko"], ["ちいさい", "chiisai"]], "small", "小さい", "ちいさい", "small"],
  ["大", "verbs-adjectives", [["だい", "dai"], ["たい", "tai"]], [["おお", "oo"], ["おおきい", "ookii"]], "big", "大きい", "おおきい", "big"],
  ["多", "verbs-adjectives", [["た", "ta"]], [["おお", "oo"], ["おおい", "ooi"]], "many", "多い", "おおい", "many"],
  ["少", "verbs-adjectives", [["しょう", "shou"]], [["すく", "suku"], ["すこ", "suko"], ["すくない", "sukunai"], ["すこし", "sukoshi"]], "few; little", "少ない", "すくない", "few"],
  ["白", "verbs-adjectives", [["はく", "haku"]], [["しろ", "shiro"], ["しろい", "shiroi"]], "white", "白い", "しろい", "white"],
  ["黒", "verbs-adjectives", [["こく", "koku"]], [["くろ", "kuro"], ["くろい", "kuroi"]], "black", "黒い", "くろい", "black"],
  ["赤", "verbs-adjectives", [["せき", "seki"], ["しゃく", "shaku"]], [["あか", "aka"], ["あかい", "akai"]], "red", "赤い", "あかい", "red"],
  ["青", "verbs-adjectives", [["せい", "sei"], ["しょう", "shou"]], [["あお", "ao"], ["あおい", "aoi"]], "blue; green", "青い", "あおい", "blue"],
  // ---- core ----
  ["何", "core", [["か", "ka"]], [["なに", "nani"], ["なん", "nan"]], "what", "何", "なに", "what"],
  ["語", "core", [["ご", "go"]], [["かた", "kata"]], "language; word", "日本語", "にほんご", "Japanese language"],
  ["話", "core", [["わ", "wa"]], [["はな", "hana"], ["はなす", "hanasu"]], "to talk; story", "話す", "はなす", "to talk"],
  ["国", "core", [["こく", "koku"]], [["くに", "kuni"]], "country", "国", "くに", "country"],
  ["名", "core", [["めい", "mei"], ["みょう", "myou"]], [["な", "na"], ["なまえ", "namae"]], "name", "名前", "なまえ", "name"],
  ["事", "core", [["じ", "ji"], ["ず", "zu"]], [["こと", "koto"]], "thing; matter", "食事", "しょくじ", "meal"],
  ["字", "core", [["じ", "ji"]], [], "character; letter", "漢字", "かんじ", "kanji"],
  ["紙", "core", [["し", "shi"]], [["かみ", "kami"]], "paper", "紙", "かみ", "paper"],
  ["本", "core", [["ほん", "hon"]], [["もと", "moto"]], "book; origin", "本", "ほん", "book"],
  ["車", "core", [["しゃ", "sha"]], [["くるま", "kuruma"]], "car; vehicle", "電車", "でんしゃ", "train"],
  ["電", "core", [["でん", "den"]], [], "electricity", "電車", "でんしゃ", "train"],
  ["力", "core", [["りき", "riki"], ["りょく", "ryoku"]], [["ちから", "chikara"]], "power; strength", "力", "ちから", "strength"],
  ["学", "core", [["がく", "gaku"]], [["まな", "mana"], ["まなぶ", "manabu"]], "study; learning", "学生", "がくせい", "student"],
];

export const KANJI_N5: readonly KanjiN5Entry[] = Object.freeze(
  SPECS.map(([character, category, onyomi, kunyomi, meaning, word, reading, exampleMeaning]) => ({
    character,
    category,
    onyomi: onyomi.map(([kana, romaji]) => r(kana, romaji)),
    kunyomi: kunyomi.map(([kana, romaji]) => r(kana, romaji)),
    meaning,
    example: { word, reading, meaning: exampleMeaning },
  })),
);

export const KANJI_CATEGORIES: readonly KanjiCategory[] = [
  "numbers",
  "time",
  "people",
  "body",
  "nature",
  "places",
  "verbs-adjectives",
  "core",
];

export function getKanjiByCategory(category: KanjiCategory): readonly KanjiN5Entry[] {
  return KANJI_N5.filter((entry) => entry.category === category);
}
