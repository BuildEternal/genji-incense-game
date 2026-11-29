// Light normalization so a hook (e.g. 雁, かざし) can be found in historical-kana poem text.
// Approximate by design: it only feeds the echo check, never the stored transcription.
const KANJI: Record<string, string> = {"涙": "なみた", "鴬": "うくひす", "鶯": "うくひす", "花": "はな", "月": "つき", "袖": "そて", "露": "つゆ", "秋": "あき", "春": "はる", "風": "かせ", "雲": "くも", "夢": "ゆめ", "人": "ひと", "世": "よ", "心": "こころ", "身": "み", "宿": "やと", "松": "まつ", "山": "やま", "色": "いろ", "雪": "ゆき", "桜": "さくら", "梅": "うめ", "竹": "たけ", "藤": "ふち", "河": "かは", "川": "かは", "笛": "ふえ", "香": "か", "名": "な", "君": "きみ", "思": "おも", "見": "み", "声": "こゑ", "音": "ね", "我": "われ", "今": "いま", "昔": "むかし", "里": "さと", "浦": "うら", "浪": "なみ", "波": "なみ", "水": "みつ", "空": "そら", "日": "ひ", "夜": "よ", "木": "き", "草": "くさ", "野": "の", "峰": "みね", "滝": "たき", "煙": "けふり", "衣": "ころも", "島": "しま", "海": "うみ", "舟": "ふね", "船": "ふね", "神": "かみ", "鳥": "とり", "虫": "むし", "菊": "きく", "霜": "しも", "霞": "かすみ", "都": "みやこ", "影": "かけ", "跡": "あと", "道": "みち", "中": "なか", "上": "うへ", "下": "した", "物": "もの", "事": "こと", "言": "こと", "行": "ゆ", "来": "く", "知": "し", "待": "ま", "頃": "ころ", "後": "のち", "又": "また", "哉": "かな", "捨": "す", "落": "おち", "立": "た", "入": "い", "白": "しら", "紅葉": "もみち", "葉": "は", "根": "ね", "枝": "えた", "岩": "いは", "緒": "を", "玉": "たま", "糸": "いと", "恋": "こひ", "死": "し", "命": "いのち", "雨": "あめ", "嶺": "みね", "間": "ま", "程": "ほと", "方": "かた", "大": "おほ", "小": "こ", "若": "わか", "深": "ふか", "長": "なか", "久": "ひさ", "千": "ち", "代": "よ", "一": "ひと", "八重": "やへ", "九重": "ここのへ", "伊勢": "いせ", "須磨": "すま"};
const HOOK_EXTRA: Record<string, string> = {"雁": "かり", "鹿": "しか", "蕨": "わらひ", "橘": "たちはな", "榊": "さかき", "薪": "たきき", "鶴": "たつ", "鏡": "かかみ", "綱": "つな", "帯": "おひ", "弓": "ゆみ", "霧": "きり", "荻": "をき", "菊": "きく", "巣": "す", "関": "せき", "淵": "ふち", "鴬": "うくひす", "蛍": "ほたる", "杉": "すき", "嵐": "あらし", "汀": "みきは", "氷": "こほり", "若菜": "わかな", "宿り木": "やとりき", "宿": "やと", "常陸": "ひたち", "住吉": "すみよし", "住の江": "すみのえ", "明石": "あかし", "伊勢": "いせ", "須磨": "すま", "竹河": "たけかは", "松島": "まつしま", "布留川": "ふるかは", "小塩山": "をしほやま", "妹背山": "いもせやま", "宇治橋": "うちはし", "橋姫": "はしひめ", "葉守の神": "はもりのかみ", "真木の柱": "まきのはしら", "石間の水": "いしまのみつ", "山吹": "やまふき", "朝顔": "あさかほ", "夕顔": "ゆふかほ", "末摘花": "すゑつむはな", "浅茅": "あさち", "小萩": "こはき", "小松": "こまつ", "小櫛": "をくし", "煙": "けふり", "光": "ひかり", "鏡の神": "かかみのかみ", "千鳥": "ちとり", "薄": "すすき", "藤衣": "ふちころも", "から衣": "からころも", "涙の河": "なみたのかは", "身を投げ": "みをなけ", "身をすつ": "みをはすつ", "恋ふる涙": "こふるなみた", "かすみの衣": "かすみのころも", "花の香": "はなのか", "梅のはつ花": "うめのはつはな"};
const DAKUTEN_FROM = 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ';
const DAKUTEN_TO = 'かきくけこさしすせそたちつてとはひふへほはひふへほ';
const byLength = (map: Record<string, string>) => Object.keys(map).sort((a, b) => b.length - a.length);
const KANJI_KEYS = byLength(KANJI);
const HOOK_KEYS = byLength(HOOK_EXTRA);

function replaceAll(value: string, keys: string[], map: Record<string, string>): string {
  for (const key of keys) value = value.split(key).join(map[key]);
  return value;
}

export function normalizeText(value: string): string {
  value = replaceAll(value.replaceAll('/', ''), KANJI_KEYS, KANJI);
  const out: string[] = [];
  for (const ch of value) {
    if ((ch === 'ゝ' || ch === 'ゞ') && out.length) out.push(out[out.length - 1]);
    else if (ch === '〱' && out.length >= 2) out.push(out[out.length - 2], out[out.length - 1]);
    else out.push(ch);
  }
  return out.join('')
    .replace(/[がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ]/g, ch => DAKUTEN_TO[DAKUTEN_FROM.indexOf(ch)])
    .replace(/[^\u3041-\u3096\u4e00-\u9fff]/g, '');
}

/**
 * normalizeText, keeping track of where each output character came from: sources[k] is the
 * [start, end) range of characters (code points of the original) that produced text[k].
 * Used only to highlight hook words in the reveal; a test keeps text equal to normalizeText.
 */
export function normalizeWithSources(value: string, extra: Record<string, string> = {}): { text: string; sources: [number, number][] } {
  const map = { ...KANJI, ...extra };
  const keys = byLength(map);
  const chars = Array.from(value);
  const out: string[] = [];
  const sources: [number, number][] = [];
  const emit = (ch: string, start: number, end: number) => { out.push(ch); sources.push([start, end]); };
  for (let i = 0; i < chars.length;) {
    const ch = chars[i];
    if (ch === '/') { i++; continue; }
    const key = keys.find(k => chars.slice(i, i + Array.from(k).length).join('') === k);
    if (key) {
      const end = i + Array.from(key).length;
      for (const reading of map[key]) emit(reading, i, end);
      i = end;
      continue;
    }
    if ((ch === 'ゝ' || ch === 'ゞ') && out.length) emit(out[out.length - 1], i, i + 1);
    else if (ch === '〱' && out.length >= 2) { const [a, b] = out.slice(-2); emit(a, i, i + 1); emit(b, i, i + 1); }
    else emit(ch, i, i + 1);
    i++;
  }
  const text: string[] = [];
  const kept: [number, number][] = [];
  out.forEach((ch, k) => {
    const plain = DAKUTEN_FROM.includes(ch) ? DAKUTEN_TO[DAKUTEN_FROM.indexOf(ch)] : ch;
    if (/[\u3041-\u3096\u4e00-\u9fff]/.test(plain)) { text.push(plain); kept.push(sources[k]); }
  });
  return { text: text.join(''), sources: kept };
}

// Highlighting (the reveal only) uses a looser matcher than the echo check, so that a hook is
// found in the forms poems actually use: inflected words (むすぶ in むすひ, かざし in かさゝむ),
// kana spelling variants (をる in おれる, さへづる in さえつる), kanji written either way
// (契 or ちきり, 女郎花 or をみなへし), and the separate words of a compound (山桜 in さくら).
// READINGS apply to both the hook and the poem; they are approximate and display-only.
const READINGS: Record<string, string> = {
  '契': 'ちきり', '親': 'おや', '紫': 'むらさき', '桂': 'かつら', '姫': 'ひめ', '野辺': 'のへ', '青葉': 'あをは',
  '常夏': 'とこなつ', '常世': 'とこよ', '前世': 'さきのよ', '来世': 'こむよ', '夕露': 'ゆふつゆ', '上露': 'うはつゆ',
  '雲居': 'くもゐ', '雲井': 'くもゐ', '居': 'ゐ', '井': 'ゐ', '年': 'とし', '暮': 'くれ', '別れ': 'わかれ', '惜し': 'をし',
  '恋ふ': 'こふ', '散る': 'ちる', '摘む': 'つむ', '折る': 'をる', '染め': 'そめ', '吹く': 'ふく', '鳴く': 'なく',
  '着る': 'きる', '晴れ': 'はれ', '焼く': 'やく', '絶え': 'たえ', '忘る': 'わする', '勝ち': 'かち', '負け': 'まけ',
  '来つ': 'きつ', '塩': 'しほ', '匂': 'にほ', '卵': 'かひ', '氷': 'こほり', '浮': 'うき', '岸': 'きし', '口': 'くち',
  '清水': 'しみつ', '荒れ': 'あれ', '瀬々': 'せせ', '郭公': 'ほとときす', '女郎花': 'をみなへし', '路': 'ち',
};
// Historical spellings fold to one form on both sides. わ is written は inside words (ことはる for
// ことわる), so a hook with わ also tries は; the poem keeps its わ, or わか would match …は/か….
const FOLD: Record<string, string> = { 'を': 'お', 'ゐ': 'い', 'ゑ': 'え', 'へ': 'え' };
const fold = (value: string) => value.replace(/[をゐゑへ]/g, ch => FOLD[ch]);
const ROWS = ['かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'らりるれろ', 'あいうえお'].map(row => fold(row));
const HAN = '\\u4e00-\\u9fff々';
const SCRIPT_RUN = new RegExp(`[${HAN}]+|[^${HAN}]+`, 'g');
const WITH_OKURIGANA = new RegExp(`[${HAN}]+[^${HAN}]*`, 'g');
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALL_READINGS = { ...HOOK_EXTRA, ...READINGS };
const ALL_READING_KEYS = byLength(ALL_READINGS);
const AS_WRITTEN = Object.fromEntries(Object.keys(KANJI).map(key => [key, key]));
const forHighlight = (value: string) => fold(normalizeText(replaceAll(value, ALL_READING_KEYS, ALL_READINGS)));
// An inflecting word, written in the hook with a kana ending, matches its other forms: the last
// kana may be any kana of its row (dictionary forms such as たつ from length 2, other forms such as
// かざし from length 3). A kanji's reading (水, みつ) is a noun and matches only as it is.
const inflected = (form: string, kanaEnding: boolean) => {
  const row = ROWS.find(r => r.includes(form.at(-1)!));
  return kanaEnding && row && (form.length >= 3 || row[2] === form.at(-1)) ? `${escapeRegExp(form.slice(0, -1))}[${row}]` : escapeRegExp(form);
};

/**
 * Patterns that find a hook's words in a poem (see hookMarks): `read` runs on the poem with
 * kanji turned into kana; `literal` finds single kanji as written (世, 身), whose one-kana
 * readings would match far too much.
 */
export function highlightPatterns(hook: string): { read: RegExp[]; literal: RegExp[] } {
  const read = new Map<string, boolean>(); // form → whether it may inflect
  const literal = new Set<string>();
  const add = (value: string) => {
    const form = forHighlight(value);
    const kanaEnding = /[\u3041-\u3096]$/.test(value);
    const forms = [form, ...(form.length >= 3 && form.includes('わ') ? [form.replaceAll('わ', 'は')] : [])];
    for (const f of forms) if (f.length >= 2) read.set(f, (read.get(f) ?? false) || kanaEnding);
    if (/^[\u4e00-\u9fff]$/.test(value)) literal.add(value);
  };
  for (const part of hook.split(/[・/（）()]/).map(p => p.trim()).filter(Boolean)) {
    // The whole part, then its words: split at の, by script, as kanji with okurigana, and kanji one
    // by one (山桜 → 桜), except a verb's kanji (思 of 思ふ), whose short reading おも matches too much.
    const single = Array.from(part).filter((ch, i, chars) => /[\u4e00-\u9fff]/.test(ch) && !/[\u3041-\u3096]/.test(chars[i + 1] ?? ''));
    // A kana run that is a known word's okurigana (ふる of 恋ふる) is not a word of its own.
    const runs = [...part.matchAll(SCRIPT_RUN)].filter(run => !(run.index > 0 && `${part[run.index - 1]}${run[0][0]}` in READINGS)).map(run => run[0]);
    const pieces = [part, ...part.split('の'), ...runs, ...(part.match(WITH_OKURIGANA) ?? []), ...single];
    for (const piece of pieces) if (piece) add(piece);
  }
  return { read: [...read].map(([form, kanaEnding]) => new RegExp(inflected(form, kanaEnding), 'g')), literal: [...literal].map(form => new RegExp(form, 'g')) };
}

/** For each character (code point) of a poem, whether the highlight patterns of its hooks find it. */
export function hookMarks(poem: string, patterns: { read: readonly RegExp[]; literal: readonly RegExp[] }): boolean[] {
  const marks = Array<boolean>(Array.from(poem).length).fill(false);
  const pass = (map: Record<string, string>, list: readonly RegExp[]) => {
    const { text, sources } = normalizeWithSources(poem, map);
    const folded = fold(text);
    // A match must take a kanji's whole reading: おも may not be を plus the も of 物 (もの).
    const whole = (k: number) => k <= 0 || k >= sources.length || sources[k][0] !== sources[k - 1][0];
    for (const pattern of list) for (const match of folded.matchAll(pattern)) {
      const end = match.index + match[0].length;
      if (!whole(match.index) || !whole(end)) continue;
      for (let k = match.index; k < end; k++) for (let c = sources[k][0]; c < sources[k][1]; c++) marks[c] = true;
    }
  };
  pass(ALL_READINGS, patterns.read);
  if (patterns.literal.length) pass(AS_WRITTEN, patterns.literal);
  return marks;
}

/** Searchable tokens of a hook such as "竹河・ふし" → ["たけかは", "ふし"]. Tokens under 2 characters are dropped. */
export function hookTokens(hook: string): string[] {
  return hook.split(/[・/（）()]/).map(part => part.trim()).filter(Boolean)
    .map(part => normalizeText(replaceAll(part, HOOK_KEYS, HOOK_EXTRA)))
    .filter(token => token.length >= 2);
}

// English side of the echo check. Must match scripts/derive_hook_en.py.
export const englishStem = (word: string) => {
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('es') && /(sh|ch|ss|x)$/.test(word.slice(0, -2))) return word.slice(0, -2);
  if (word.endsWith('s') && !/(ss|us|is)$/.test(word) && word.length > 3) return word.slice(0, -1); // keeps iris, lotus
  return word;
};

/** Lowercased, plural-stripped words of an English gloss. */
export function englishWords(text: string): Set<string> {
  return new Set((text.toLowerCase().replaceAll("'s", '').match(/[a-z]+/g) ?? []).map(englishStem));
}
