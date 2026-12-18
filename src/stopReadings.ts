// Search aliases only. Do not infer readings from individual kanji or
// transfer a reading to a nearby stop with a different name.
// Station names checked against https://real-estate.leosense.co.jp/chimei/eki/yamaguchi/
// and https://mb.jorudan.co.jp/os/eki/menu_ubj/
const stationNames: Record<string, string> = {
  下関: 'しものせき', 新下関: 'しんしものせき', 小月: 'おづき', 長府: 'ちょうふ',
  幡生: 'はたぶ', 安岡: 'やすおか', 吉見: 'よしみ', 黒井村: 'くろいむら', 小串: 'こぐし',
  湯玉: 'ゆたま', 滝部: 'たきべ', 特牛: 'こっとい', 阿川: 'あがわ',
  宇部: 'うべ', 宇部新川: 'うべしんかわ', 東新川: 'ひがししんかわ', 琴芝: 'ことしば',
  厚東: 'ことう', 丸尾: 'まるお', 岐波: 'きわ', 草江: 'くさえ', 常盤: 'ときわ',
  山口: 'やまぐち', 新山口: 'しんやまぐち', 湯田温泉: 'ゆだおんせん', 宮野: 'みやの',
  上郷: 'かみごう', 嘉川: 'かがわ', 阿知須: 'あじす', 岩倉: 'いわくら', 本由良: 'ほんゆら',
  周防佐山: 'すおうさやま', 四辻: 'よつつじ', 仁保: 'にほ', 仁保津: 'にほづ',
  三谷: 'みたに', 徳佐: 'とくさ', 船平山: 'ふなひらやま',
  萩: 'はぎ', 東萩: 'ひがしはぎ', 須佐: 'すさ', 三見: 'さんみ', 玉江: 'たまえ',
  越ヶ浜: 'こしがはま', 防府: 'ほうふ', 大道: 'だいどう', 下松: 'くだまつ',
  岩国: 'いわくに', 新岩国: 'しんいわくに', 南岩国: 'みなみいわくに', 西岩国: 'にしいわくに',
  北河内: 'きたごうち', 南河内: 'みなみごうち', 玖珂: 'くが', 通津: 'つづ',
  錦町: 'にしきちょう', 藤生: 'ふじゅう', 根笠: 'ねがさ', 椋野: 'むくの',
  高水: 'たかみず', 周防高森: 'すおうたかもり', 米川: 'よねかわ', 由宇: 'ゆう',
  柱野: 'はしらの', 欽明路: 'きんめいじ', 河山: 'かわやま', 神代: 'こうじろ', 行波: 'ゆかば',
  光: 'ひかり', 岩田: 'いわた', 島田: 'しまた', 柳井: 'やない', 大畠: 'おおばたけ',
  長門市: 'ながとし', 仙崎: 'せんざき', 長門湯本: 'ながとゆもと', 人丸: 'ひとまる', 黄波戸: 'きわど',
  美祢: 'みね', 厚保: 'あつ', 重安: 'しげやす', 徳山: 'とくやま', 新南陽: 'しんなんよう',
  櫛ヶ浜: 'くしがはま', 福川: 'ふくがわ', 戸田: 'へた', 大河内: 'おおかわち',
  厚狭: 'あさ', 小野田: 'おのだ', 湯の峠: 'ゆのとう', 和木: 'わき', 田布施: 'たぶせ',
  奈古: 'なご', 木与: 'きよ', 宇田郷: 'うたごう',
};
// Local names checked against J-LIS and the named stops / public buildings.
// https://www.j-lis.go.jp/spd/code-address/chuugoku/cms_15614184.html
// https://www.navitime.co.jp/poi?node=00460882
// https://www.navitime.co.jp/poi?node=00459938
// https://www.fukushi-map.pref.yamaguchi.lg.jp/spot/8612
const localNames = new Map([
  ['秋吉台', 'あきよしだい'], ['和木町役場', 'わきちょうやくば'],
  ['上関', 'かみのせき'], ['平生', 'ひらお'],
  ['周防大島町橘庁舎前', 'すおうおおしまちょうたちばなちょうしゃまえ'],
]);

const suffix: Record<string, string> = {
  前: 'まえ', 東口: 'ひがしぐち', 西口: 'にしぐち', 北口: 'きたぐち', 南口: 'みなみぐち',
  入口: 'いりぐち', 新幹線口: 'しんかんせんぐち',
};

export function stopReading(name: string): string {
  if (!name.includes('駅')) return localNames.get(name) ?? '';
  const match = /^(?:JR)?([^駅]+)駅(前|東口|西口|北口|南口|入口|新幹線口)?$/.exec(name);
  if (!match || !Object.hasOwn(stationNames, match[1])) return '';
  return stationNames[match[1]] + 'えき' + (suffix[match[2]] ?? '');
}

// Only a whole municipality name is a filter. For example, みね is a
// name fragment, while みねし can disambiguate a second term.
const municipalNames = new Map([
  ['しものせきし', '下関市'], ['うべし', '宇部市'], ['やまぐちし', '山口市'], ['はぎし', '萩市'],
  ['ほうふし', '防府市'], ['くだまつし', '下松市'], ['いわくにし', '岩国市'], ['ひかりし', '光市'],
  ['ながとし', '長門市'], ['やないし', '柳井市'], ['みねし', '美祢市'], ['しゅうなんし', '周南市'],
  ['さんようおのだし', '山陽小野田市'], ['すおうおおしまちょう', '周防大島町'], ['わきちょう', '和木町'],
  ['かみのせきちょう', '上関町'], ['たぶせちょう', '田布施町'], ['ひらおちょう', '平生町'], ['あぶちょう', '阿武町'],
]);
const municipalities = new Set(municipalNames.values());

export function municipalityName(term: string) {
  return municipalities.has(term) ? term : municipalNames.get(term);
}
