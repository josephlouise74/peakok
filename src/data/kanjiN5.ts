import type { KanjiCategory, KanjiN5Entry, KanjiReading } from "../types";

// Kanji set: the 80-kanji JLPT N5 list from JLPT Sensei
// (https://jlptsensei.com/jlpt-n5-kanji-list/), plus extra common kanji
// tagged `extra: true` so Packs can order or exclude them. Only full-word
// readings are listed — bare okurigana stems are never used as answers.
// Example words come from the JLPT N5 vocabulary list; where a kanji has no
// dedicated vocabulary entry, a compound containing it is used instead.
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
  extra?: boolean,
];

const r = (kana: string, romaji: string): KanjiReading => ({ kana, romaji });

const SPECS: readonly Spec[] = [
  // ---- numbers ----
  ["一", "numbers", [["いち", "ichi"]], [["ひとつ", "hitotsu"]], "one", "一つ", "ひとつ", "one thing"],
  ["二", "numbers", [["に", "ni"], ["じ", "ji"]], [["ふたつ", "futatsu"], ["ふたり", "futari"]], "two", "二人", "ふたり", "two people"],
  ["三", "numbers", [["さん", "san"]], [["みっつ", "mittsu"]], "three", "三月", "さんがつ", "March"],
  ["四", "numbers", [["し", "shi"]], [["よっつ", "yottsu"], ["よん", "yon"]], "four", "四月", "しがつ", "April"],
  ["五", "numbers", [["ご", "go"]], [["いつか", "itsuka"], ["いつつ", "itsutsu"]], "five", "五日", "いつか", "the 5th day"],
  ["六", "numbers", [["ろく", "roku"]], [["むっつ", "muttsu"], ["むい", "mui"]], "six", "六月", "ろくがつ", "June"],
  ["七", "numbers", [["しち", "shichi"]], [["ななつ", "nanatsu"], ["なの", "nano"]], "seven", "七月", "しちがつ", "July"],
  ["八", "numbers", [["はち", "hachi"]], [["やっつ", "yattsu"], ["よう", "you"]], "eight", "八つ", "やっつ", "eight things"],
  ["九", "numbers", [["きゅう", "kyuu"], ["く", "ku"]], [["ここのつ", "kokonotsu"]], "nine", "九月", "くがつ", "September"],
  ["十", "numbers", [["じゅう", "juu"]], [["とお", "too"], ["と", "to"]], "ten", "十日", "とおか", "the 10th day"],
  ["百", "numbers", [["ひゃく", "hyaku"], ["びゃく", "byaku"]], [["もも", "momo"]], "hundred", "百", "ひゃく", "hundred"],
  ["千", "numbers", [["せん", "sen"]], [["ち", "chi"]], "thousand", "千", "せん", "thousand"],
  ["万", "numbers", [["まん", "man"], ["ばん", "ban"]], [], "ten thousand", "万", "まん", "ten thousand"],
  ["円", "numbers", [["えん", "en"]], [["まるい", "marui"]], "yen; circle", "円", "えん", "yen"],
  // ---- time ----
  ["時", "time", [["じ", "ji"]], [["とき", "toki"], ["どき", "doki"]], "time; hour", "時間", "じかん", "time"],
  ["分", "time", [["ぶん", "bun"], ["ふん", "fun"], ["ぶ", "bu"]], [["わける", "wakeru"]], "minute; to divide", "五分", "ごふん", "five minutes"],
  ["半", "time", [["はん", "han"]], [["なかば", "nakaba"]], "half", "半分", "はんぶん", "half"],
  ["年", "time", [["ねん", "nen"]], [["とし", "toshi"], ["ことし", "kotoshi"]], "year", "今年", "ことし", "this year"],
  ["月", "time", [["げつ", "getsu"], ["がつ", "gatsu"]], [["つき", "tsuki"]], "month; moon", "一月", "いちがつ", "January"],
  ["日", "time", [["にち", "nichi"], ["じつ", "jitsu"]], [["ひ", "hi"], ["び", "bi"], ["か", "ka"]], "day; sun", "日", "ひ", "day; sun"],
  ["火", "time", [["か", "ka"]], [["ひ", "hi"], ["び", "bi"], ["ほ", "ho"]], "fire", "火曜日", "かようび", "Tuesday"],
  ["水", "time", [["すい", "sui"]], [["みず", "mizu"]], "water", "水曜日", "すいようび", "Wednesday"],
  ["木", "time", [["ぼく", "boku"], ["もく", "moku"]], [["き", "ki"], ["こ", "ko"]], "tree", "木曜日", "もくようび", "Thursday"],
  ["金", "time", [["きん", "kin"], ["こん", "kon"], ["ごん", "gon"]], [["かね", "kane"], ["かな", "kana"], ["がね", "gane"]], "gold; money", "金曜日", "きんようび", "Friday"],
  ["土", "time", [["ど", "do"], ["と", "to"]], [["つち", "tsuchi"]], "earth; soil", "土曜日", "どようび", "Saturday"],
  ["後", "time", [["ご", "go"], ["こう", "kou"]], [["のち", "nochi"], ["うしろ", "ushiro"], ["あと", "ato"]], "behind; after", "後", "あと", "behind; after"],
  ["間", "time", [["かん", "kan"], ["けん", "ken"]], [["あいだ", "aida"], ["ま", "ma"], ["あい", "ai"]], "interval; space", "時間", "じかん", "time"],
  ["今", "time", [["こん", "kon"], ["きん", "kin"]], [["いま", "ima"]], "now", "今", "いま", "now"],
  ["毎", "time", [["まい", "mai"]], [["ごとに", "gotoni"]], "every", "毎日", "まいにち", "every day"],
  ["午", "time", [["ご", "go"]], [["うま", "uma"]], "noon", "午前", "ごぜん", "a.m."],
  ["週", "time", [["しゅう", "shuu"]], [], "week", "毎週", "まいしゅう", "every week", true],
  ["曜", "time", [["よう", "you"]], [], "weekday suffix", "曜日", "ようび", "day of the week", true],
  ["早", "time", [["そう", "sou"]], [["はやい", "hayai"]], "early", "早い", "はやい", "early", true],
  ["晩", "time", [["ばん", "ban"]], [], "evening", "晩ごはん", "ばんごはん", "dinner", true],
  // ---- people ----
  ["人", "people", [["じん", "jin"], ["にん", "nin"]], [["ひと", "hito"]], "person", "人", "ひと", "person"],
  ["男", "people", [["だん", "dan"], ["なん", "nan"]], [["おとこ", "otoko"]], "man", "男の人", "おとこのひと", "man"],
  ["女", "people", [["じょ", "jo"]], [["おんな", "onna"], ["め", "me"]], "woman", "女の人", "おんなのひと", "woman"],
  ["子", "people", [["し", "shi"], ["す", "su"], ["つ", "tsu"]], [["こ", "ko"], ["ね", "ne"]], "child", "子ども", "こども", "child"],
  ["父", "people", [["ふ", "fu"]], [["ちち", "chichi"], ["とう", "tou"]], "father", "父", "ちち", "my father"],
  ["母", "people", [["ぼ", "bo"]], [["はは", "haha"], ["かあ", "kaa"]], "mother", "母", "はは", "my mother"],
  ["友", "people", [["ゆう", "yuu"]], [["とも", "tomo"]], "friend", "友だち", "ともだち", "friend"],
  ["先", "people", [["せん", "sen"]], [["さき", "saki"], ["まず", "mazu"]], "ahead; previous", "先生", "せんせい", "teacher"],
  ["生", "people", [["せい", "sei"], ["しょう", "shou"]], [["いきる", "ikiru"], ["うまれる", "umareru"], ["おう", "ou"], ["はえる", "haeru"], ["なま", "nama"]], "life; birth", "生徒", "せいと", "student"],
  // ---- body ----
  ["手", "body", [["しゅ", "shu"]], [["て", "te"]], "hand", "手", "て", "hand", true],
  ["足", "body", [["そく", "soku"]], [["あし", "ashi"], ["たりる", "tariru"]], "foot; leg", "足", "あし", "foot", true],
  ["目", "body", [["もく", "moku"]], [["め", "me"]], "eye", "目", "め", "eye", true],
  ["耳", "body", [["じ", "ji"]], [["みみ", "mimi"]], "ear", "耳", "みみ", "ear", true],
  ["口", "body", [["こう", "kou"], ["く", "ku"]], [["くち", "kuchi"]], "mouth", "口", "くち", "mouth", true],
  // ---- nature ----
  ["山", "nature", [["さん", "san"], ["せん", "sen"]], [["やま", "yama"]], "mountain", "山", "やま", "mountain"],
  ["川", "nature", [["せん", "sen"]], [["かわ", "kawa"]], "river", "川", "かわ", "river"],
  ["気", "nature", [["き", "ki"], ["け", "ke"]], [["いき", "iki"]], "spirit; air", "元気", "げんき", "energy; healthy"],
  ["天", "nature", [["てん", "ten"]], [["あまつ", "amatsu"]], "heavens; sky", "天気", "てんき", "weather"],
  ["雨", "nature", [["う", "u"]], [["あめ", "ame"], ["あま", "ama"]], "rain", "雨", "あめ", "rain"],
  ["空", "nature", [["くう", "kuu"]], [["そら", "sora"], ["すく", "suku"], ["あく", "aku"], ["むなしい", "munashii"]], "sky; empty", "空", "そら", "sky", true],
  // ---- places ----
  ["上", "places", [["じょう", "jou"], ["しょう", "shou"], ["しゃん", "shan"]], [["うえ", "ue"], ["かみ", "kami"], ["あげる", "ageru"], ["のぼる", "noboru"], ["たてまつる", "tatematsuru"]], "up; above", "上", "うえ", "above; on"],
  ["下", "places", [["か", "ka"], ["げ", "ge"]], [["した", "shita"], ["しも", "shimo"], ["もと", "moto"], ["さげる", "sageru"], ["くだる", "kudaru"], ["おろす", "orosu"]], "down; below", "下", "した", "below; under"],
  ["中", "places", [["ちゅう", "chuu"]], [["なか", "naka"], ["うち", "uchi"], ["あたる", "ataru"]], "middle; inside", "中", "なか", "inside"],
  ["右", "places", [["う", "u"], ["ゆう", "yuu"]], [["みぎ", "migi"]], "right", "右", "みぎ", "right"],
  ["左", "places", [["さ", "sa"], ["しゃ", "sha"]], [["ひだり", "hidari"]], "left", "左", "ひだり", "left"],
  ["前", "places", [["ぜん", "zen"]], [["まえ", "mae"]], "in front; before", "前", "まえ", "front"],
  ["北", "places", [["ほく", "hoku"]], [["きた", "kita"]], "north", "北", "きた", "north"],
  ["南", "places", [["なん", "nan"], ["な", "na"]], [["みなみ", "minami"]], "south", "南", "みなみ", "south"],
  ["東", "places", [["とう", "tou"]], [["ひがし", "higashi"]], "east", "東", "ひがし", "east"],
  ["西", "places", [["せい", "sei"], ["さい", "sai"]], [["にし", "nishi"]], "west", "西", "にし", "west"],
  ["外", "places", [["がい", "gai"], ["げ", "ge"]], [["そと", "soto"], ["ほか", "hoka"]], "outside", "外", "そと", "outside"],
  ["内", "places", [["ない", "nai"], ["だい", "dai"]], [["うち", "uchi"]], "inside", "内側", "うちがわ", "inside", true],
  ["家", "places", [["か", "ka"], ["け", "ke"]], [["いえ", "ie"]], "house; home", "家", "いえ", "house", true],
  ["校", "places", [["こう", "kou"]], [], "school", "学校", "がっこう", "school"],
  ["駅", "places", [["えき", "eki"]], [], "station", "駅", "えき", "station", true],
  ["店", "places", [["てん", "ten"]], [["みせ", "mise"]], "shop", "店", "みせ", "store", true],
  ["社", "places", [["しゃ", "sha"]], [], "company; shrine", "会社", "かいしゃ", "company", true],
  // ---- verbs-adjectives ----
  ["見", "verbs-adjectives", [["けん", "ken"]], [["みる", "miru"], ["みせる", "miseru"]], "to see", "見る", "みる", "to see"],
  ["聞", "verbs-adjectives", [["ぶん", "bun"], ["もん", "mon"]], [["きく", "kiku"]], "to hear; to ask", "聞く", "きく", "to listen"],
  ["食", "verbs-adjectives", [["しょく", "shoku"], ["じき", "jiki"]], [["たべる", "taberu"], ["くう", "kuu"], ["はむ", "hamu"]], "to eat; food", "食べる", "たべる", "to eat"],
  ["飲", "verbs-adjectives", [["いん", "in"]], [["のむ", "nomu"]], "to drink", "飲む", "のむ", "to drink", true],
  ["行", "verbs-adjectives", [["こう", "kou"], ["ぎょう", "gyou"], ["あん", "an"]], [["いく", "iku"], ["ゆく", "yuku"], ["おこなう", "okonau"]], "to go", "行く", "いく", "to go"],
  ["来", "verbs-adjectives", [["らい", "rai"], ["たい", "tai"]], [["くる", "kuru"], ["きたる", "kitaru"]], "to come", "来る", "くる", "to come"],
  ["入", "verbs-adjectives", [["にゅう", "nyuu"]], [["いる", "iru"], ["はいる", "hairu"]], "to enter", "入る", "はいる", "to enter"],
  ["出", "verbs-adjectives", [["しゅつ", "shutsu"], ["すい", "sui"]], [["でる", "deru"], ["だす", "dasu"], ["いでる", "ideru"]], "to exit; to go out", "出る", "でる", "to go out"],
  ["休", "verbs-adjectives", [["きゅう", "kyuu"]], [["やすむ", "yasumu"]], "to rest", "休む", "やすむ", "to rest"],
  ["話", "verbs-adjectives", [["わ", "wa"]], [["はなす", "hanasu"], ["はなし", "hanashi"]], "to talk; story", "話す", "はなす", "to talk"],
  ["読", "verbs-adjectives", [["どく", "doku"], ["とく", "toku"], ["とう", "tou"]], [["よむ", "yomu"]], "to read", "読む", "よむ", "to read"],
  ["書", "verbs-adjectives", [["しょ", "sho"]], [["かく", "kaku"]], "to write", "書く", "かく", "to write"],
  ["会", "verbs-adjectives", [["かい", "kai"]], [["あう", "au"]], "to meet; association", "会う", "あう", "to meet", true],
  ["帰", "verbs-adjectives", [["き", "ki"]], [["かえる", "kaeru"]], "to return", "帰る", "かえる", "to go home", true],
  ["立", "verbs-adjectives", [["りつ", "ritsu"]], [["たつ", "tatsu"]], "to stand", "立つ", "たつ", "to stand", true],
  ["言", "verbs-adjectives", [["げん", "gen"], ["ごん", "gon"]], [["いう", "iu"]], "to say", "言う", "いう", "to say", true],
  ["開", "verbs-adjectives", [["かい", "kai"]], [["あく", "aku"], ["あける", "akeru"], ["ひらく", "hiraku"]], "to open", "開く", "あく", "to open", true],
  ["閉", "verbs-adjectives", [["へい", "hei"]], [["とじる", "tojiru"], ["しめる", "shimeru"]], "to close", "閉める", "しめる", "to close", true],
  ["高", "verbs-adjectives", [["こう", "kou"]], [["たかい", "takai"]], "high; expensive", "高い", "たかい", "expensive"],
  ["長", "verbs-adjectives", [["ちょう", "chou"]], [["ながい", "nagai"], ["おさ", "osa"]], "long", "長い", "ながい", "long"],
  ["小", "verbs-adjectives", [["しょう", "shou"]], [["ちいさい", "chiisai"]], "small", "小さい", "ちいさい", "small"],
  ["大", "verbs-adjectives", [["だい", "dai"], ["たい", "tai"]], [["おおきい", "ookii"]], "big", "大きい", "おおきい", "big"],
  ["白", "verbs-adjectives", [["はく", "haku"], ["びゃく", "byaku"]], [["しろい", "shiroi"]], "white", "白い", "しろい", "white"],
  ["安", "verbs-adjectives", [["あん", "an"]], [["やすい", "yasui"]], "cheap; safe", "安い", "やすい", "cheap", true],
  ["新", "verbs-adjectives", [["しん", "shin"]], [["あたらしい", "atarashii"]], "new", "新しい", "あたらしい", "new", true],
  ["古", "verbs-adjectives", [["こ", "ko"]], [["ふるい", "furui"]], "old", "古い", "ふるい", "old", true],
  ["多", "verbs-adjectives", [["た", "ta"]], [["おおい", "ooi"]], "many", "多い", "おおい", "many", true],
  ["少", "verbs-adjectives", [["しょう", "shou"]], [["すくない", "sukunai"], ["すこし", "sukoshi"]], "few; little", "少ない", "すくない", "few", true],
  ["黒", "verbs-adjectives", [["こく", "koku"]], [["くろい", "kuroi"]], "black", "黒い", "くろい", "black", true],
  ["赤", "verbs-adjectives", [["せき", "seki"], ["しゃく", "shaku"]], [["あかい", "akai"]], "red", "赤い", "あかい", "red", true],
  ["青", "verbs-adjectives", [["せい", "sei"], ["しょう", "shou"]], [["あおい", "aoi"]], "blue; green", "青い", "あおい", "blue", true],
  // ---- core ----
  ["何", "core", [["か", "ka"]], [["なに", "nani"], ["なん", "nan"]], "what", "何", "なに", "what"],
  ["語", "core", [["ご", "go"]], [["かたる", "kataru"]], "language; word", "日本語", "にほんご", "Japanese language"],
  ["国", "core", [["こく", "koku"]], [["くに", "kuni"]], "country", "国", "くに", "country"],
  ["名", "core", [["めい", "mei"], ["みょう", "myou"]], [["な", "na"], ["なまえ", "namae"]], "name", "名前", "なまえ", "name"],
  ["本", "core", [["ほん", "hon"]], [["もと", "moto"]], "book; origin", "本", "ほん", "book"],
  ["車", "core", [["しゃ", "sha"]], [["くるま", "kuruma"]], "car; vehicle", "電車", "でんしゃ", "train"],
  ["電", "core", [["でん", "den"]], [], "electricity", "電車", "でんしゃ", "train"],
  ["学", "core", [["がく", "gaku"]], [["まなぶ", "manabu"]], "study; learning", "学生", "がくせい", "student"],
  ["事", "core", [["じ", "ji"], ["ず", "zu"]], [["こと", "koto"]], "thing; matter", "食事", "しょくじ", "meal", true],
  ["字", "core", [["じ", "ji"]], [], "character; letter", "漢字", "かんじ", "kanji", true],
  ["紙", "core", [["し", "shi"]], [["かみ", "kami"]], "paper", "紙", "かみ", "paper", true],
  ["力", "core", [["りき", "riki"], ["りょく", "ryoku"]], [["ちから", "chikara"]], "power; strength", "力", "ちから", "strength", true],
];

export const KANJI_N5: readonly KanjiN5Entry[] = Object.freeze(
  SPECS.map(([character, category, onyomi, kunyomi, meaning, word, reading, exampleMeaning, extra]) => ({
    character,
    category,
    onyomi: onyomi.map(([kana, romaji]) => r(kana, romaji)),
    kunyomi: kunyomi.map(([kana, romaji]) => r(kana, romaji)),
    meaning,
    example: { word, reading, meaning: exampleMeaning },
    ...(extra ? { extra: true as const } : {}),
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

export const KANJI_CATEGORY_LABELS: Record<KanjiCategory, string> = {
  numbers: "Numbers",
  time: "Time",
  people: "People",
  body: "Body",
  nature: "Nature",
  places: "Places & directions",
  "verbs-adjectives": "Verbs & adjectives",
  core: "Core",
};

export function getKanjiByCategory(category: KanjiCategory): readonly KanjiN5Entry[] {
  return KANJI_N5.filter((entry) => entry.category === category);
}
