import { pieces, type Bucket, type Database, type Edge, type Poem } from './buckets';
import { drawPackets } from './genjikou';
import { contentWords, englishWords, hookTokens, normalizeText, stockImages } from './normalize';

// Round generator for the poem database. Round rules (data/genji_buckets_README.md):
// 1. A group is a run of poems from one bucket in story order, each joined to the next by an edge.
// 2. Each group, singletons included, comes from a different bucket.
// 3. Echo check: no poem outside a group may repeat the shared words on the edges among its poems
//    (in its Japanese text, and in its English gloss when glosses are loaded).
// 4. No two poems from the same chapter unless they are in one group (option sameChapterRule).
// 5. Stock imagery: no two poems from different groups may share two or more stock images
//    (flowers, spring, dew, sleeves...) in their English glosses, when glosses are loaded.
// Within a game, each round avoids the buckets of the game's earlier rounds (generateGameRound).

export type Template = readonly number[]; // group sizes, e.g. [2, 2, 1]; must sum to 5
export const TEMPLATES: Record<string, Template> = {
  '2+2+1': [2, 2, 1],
  '2+1+1+1': [2, 1, 1, 1],
  '3+1+1': [3, 1, 1],
  '3+2': [3, 2],
};

/** One poem in a round. `edges` are every edge among its group's poems (empty for a singleton). */
export type Card = { poem: Poem; bucket: Bucket; groupIndex: number; edges: Edge[] };
export type RoundOptions = {
  template?: Template; sameChapterRule?: boolean; maxAttempts?: number;
  /** Buckets to leave out, such as those of a game's earlier rounds. Ignored for a group size they would leave empty. */
  avoidBuckets?: ReadonlySet<string>;
};

/** A showable group: poems in story order (a run, each joined to the next), and every edge among them. */
export type Group = { bucket: Bucket; poemIds: number[]; edges: Edge[] };

function seededRandom(seed: string) {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(values: readonly T[], random: () => number): T => values[Math.floor(random() * values.length)];
function shuffled<T>(values: readonly T[], random: () => number): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Every showable group of a given size: one poem, or a run of 2–5 poems of one bucket joined edge to edge. */
export function candidateGroups(db: Database, size: number): Group[] {
  if (size === 1) return [...db.poems.keys()].map(id => ({ bucket: db.bucketOf.get(id)!, poemIds: [id], edges: [] }));
  const groups: Group[] = [];
  for (const bucket of db.buckets) {
    const extend = (poemIds: number[]) => {
      if (poemIds.length === size) { groups.push({ bucket, poemIds, edges: edgesAmong(bucket, poemIds) }); return; }
      for (const edge of bucket.edges) if (edge.from === poemIds.at(-1)) extend([...poemIds, edge.to]);
    };
    for (const id of bucket.poem_ids) extend([id]);
  }
  return groups;
}

/** Every edge of the bucket between two of the given poems. */
export const edgesAmong = (bucket: Bucket, poemIds: readonly number[]) =>
  bucket.edges.filter(edge => poemIds.includes(edge.from) && poemIds.includes(edge.to));

/** The poems' marked forms of one shared word, as text: Japanese or English spans. */
const spansOf = (bucket: Bucket, id: number, side: 'ja' | 'en', word: string) =>
  pieces(bucket.highlights[id][side]).filter(piece => piece.words.includes(word)).map(piece => piece.text);

type Echo = { ja: string[]; en: string[] };
const echoCache = new WeakMap<Edge, Echo>();
/**
 * What an edge's shared words look like elsewhere. Japanese: each word's label (tokens of 2+
 * characters) and the forms both poems mark (3+ characters), as normalized kana. English: the
 * content words both poems' marked renderings share, or all of them when the two share none.
 */
export function echoOf(bucket: Bucket, edge: Edge): Echo {
  let echo = echoCache.get(edge);
  if (echo) return echo;
  const ja = new Set<string>(), en = new Set<string>();
  for (const word of edge.words) {
    for (const token of hookTokens(word)) ja.add(token);
    for (const id of [edge.from, edge.to]) for (const span of spansOf(bucket, id, 'ja', word)) {
      const token = normalizeText(span);
      if (token.length >= 3) ja.add(token);
    }
    const [a, b] = [edge.from, edge.to].map(id => new Set(spansOf(bucket, id, 'en', word).flatMap(span => [...contentWords(span)])));
    const shared = [...a].filter(w => b.has(w));
    for (const w of shared.length ? shared : [...a, ...b]) en.add(w);
  }
  echoCache.set(edge, (echo = { ja: [...ja], en: [...en] }));
  return echo;
}

const textCache = new WeakMap<Database, Map<number, string>>();
function normalizedText(db: Database, id: number): string {
  let cache = textCache.get(db);
  if (!cache) textCache.set(db, (cache = new Map()));
  if (!cache.has(id)) cache.set(id, normalizeText(db.poems.get(id)!.japanese));
  return cache.get(id)!;
}

const englishCache = new WeakMap<Database, Map<number, Set<string>>>();
function glossWords(db: Database, id: number): Set<string> | undefined {
  const gloss = db.glosses.get(id);
  if (!gloss) return undefined;
  let cache = englishCache.get(db);
  if (!cache) englishCache.set(db, (cache = new Map()));
  if (!cache.has(id)) cache.set(id, englishWords(gloss.english));
  return cache.get(id);
}

const imageCache = new WeakMap<Database, Map<number, Set<string>>>();
function imagesOf(db: Database, id: number): Set<string> | undefined {
  const gloss = db.glosses.get(id);
  if (!gloss) return undefined;
  let cache = imageCache.get(db);
  if (!cache) imageCache.set(db, (cache = new Map()));
  if (!cache.has(id)) cache.set(id, stockImages(gloss.english));
  return cache.get(id);
}

/** Returns the first broken rule for a proposed set of groups, or null when the round is fair. */
export function roundViolation(db: Database, groups: readonly Group[], sameChapterRule = true): string | null {
  const buckets = new Set(groups.map(group => group.bucket.bucket_id));
  if (buckets.size !== groups.length) return 'two groups from one bucket';
  const all = groups.flatMap((group, index) => group.poemIds.map(id => ({ id, index })));
  if (new Set(all.map(entry => entry.id)).size !== all.length) return 'repeated poem';
  for (const [index, group] of groups.entries()) {
    const echoes = group.edges.map(edge => echoOf(group.bucket, edge));
    const tokens = [...new Set(echoes.flatMap(echo => echo.ja))];
    const english = [...new Set(echoes.flatMap(echo => echo.en))];
    for (const other of all) {
      if (other.index === index) continue;
      const token = tokens.find(t => normalizedText(db, other.id).includes(t));
      if (token) return `echo: poem ${other.id} repeats shared word ${token}`;
      const word = english.find(w => glossWords(db, other.id)?.has(w));
      if (word) return `echo: poem ${other.id} repeats shared English word "${word}"`;
    }
  }
  if (sameChapterRule) for (const x of all) for (const y of all)
    if (x.id < y.id && x.index !== y.index && db.poems.get(x.id)!.chapter_number === db.poems.get(y.id)!.chapter_number)
      return `same chapter: ${x.id} and ${y.id}`;
  for (const x of all) for (const y of all) {
    if (x.id >= y.id || x.index === y.index) continue;
    const a = imagesOf(db, x.id), b = imagesOf(db, y.id);
    const shared = a && b ? [...a].filter(image => b.has(image)) : [];
    if (shared.length >= 2) return `stock imagery: ${x.id} and ${y.id} share ${shared.join(', ')}`;
  }
  return null;
}

/**
 * Builds a fair round. By default the shape comes from the real Genji-kō draw (25 packets,
 * five drawn), so every one of the 52 patterns has its real-life odds, and poems are placed
 * in the drawn positions. Passing `template` instead fixes the group sizes and shuffles.
 */
export function generateRound(db: Database, seed: string, options: RoundOptions = {}): Card[] {
  if (!seed.trim()) throw new Error('A round needs a nonempty seed');
  const random = seededRandom(seed);
  let positions: number[] | undefined; // incense label for each of the five positions
  let template = options.template;
  if (!template) {
    positions = drawPackets(random);
    const order = [...new Set(positions)];
    template = order.map(label => positions!.filter(value => value === label).length);
    positions = positions.map(label => order.indexOf(label));
  }
  if (template.reduce((sum, size) => sum + size, 0) !== 5 || template.some(size => size < 1 || size > 5))
    throw new Error('A template needs group sizes of 1–5 summing to 5');
  const avoid = options.avoidBuckets;
  const pools = new Map(template.map(size => {
    const pool = poolCache(db, size);
    const kept = avoid?.size ? pool.filter(runs => !avoid.has(runs[0].bucket.bucket_id)) : pool;
    return [size, kept.length ? kept : pool];
  }));
  for (let attempt = 0; attempt < (options.maxAttempts ?? 4000); attempt++) {
    // Bucket first, then one of its runs, so a bucket with many runs (CH44-04) is not drawn
    // more often than any other. Lone poems are drawn evenly.
    const groups = template.map(size => pick(pick(pools.get(size)!, random), random));
    if (roundViolation(db, groups, options.sameChapterRule ?? true)) continue;
    const card = (group: Group, groupIndex: number, id: number): Card => ({
      poem: db.poems.get(id)!, bucket: group.bucket, groupIndex, edges: group.edges,
    });
    // A group's poems come up in story order: the later poem answers the earlier one.
    const order = positions ?? shuffled(groups.flatMap((group, i) => group.poemIds.map(() => i)), random);
    const queues = groups.map(group => [...group.poemIds]);
    return order.map(groupIndex => card(groups[groupIndex], groupIndex, queues[groupIndex].shift()!));
  }
  throw new Error('No fair round found for this seed');
}

/**
 * Round `index` (from 0) of the game with this seed. Round seeds are "<seed>#1" to "<seed>#5", and
 * each round avoids the buckets of the earlier ones, so a game does not repeat a poem or a scene
 * (unless no group of a needed size is left, as for a group of five).
 */
export function generateGameRound(db: Database, seed: string, index: number): Card[] {
  const used = new Set<string>();
  let cards: Card[] = [];
  for (let i = 0; i <= index; i++) {
    cards = generateRound(db, `${seed}#${i + 1}`, { avoidBuckets: used });
    for (const card of cards) used.add(card.bucket.bucket_id);
  }
  return cards;
}

/** Candidate groups of one size, as one list of runs per bucket (each lone poem its own list). */
const pools = new WeakMap<Database, Map<number, Group[][]>>();
function poolCache(db: Database, size: number): Group[][] {
  let cache = pools.get(db);
  if (!cache) pools.set(db, (cache = new Map()));
  if (!cache.has(size)) {
    const groups = candidateGroups(db, size);
    const byBucket = new Map<string, Group[]>();
    for (const group of groups) {
      const key = size === 1 ? `${group.poemIds[0]}` : group.bucket.bucket_id;
      byBucket.set(key, [...(byBucket.get(key) ?? []), group]);
    }
    cache.set(size, [...byBucket.values()]);
  }
  return cache.get(size)!;
}

/** Groups as canonical labels by first appearance, e.g. [A, B, A, C, B]. */
export function correctLabels(cards: readonly Card[]): string[] {
  const labels = new Map<number, string>();
  return cards.map(card => {
    if (!labels.has(card.groupIndex)) labels.set(card.groupIndex, String.fromCharCode(65 + labels.size));
    return labels.get(card.groupIndex)!;
  });
}

export function scoreRound(cards: readonly Card[], assignments: readonly string[]) {
  if (cards.length !== 5 || assignments.length !== 5 || assignments.some(value => !value.trim()))
    throw new Error('Assign a group to every poem');
  const canon = (values: readonly string[]) => {
    const map = new Map<string, string>();
    return values.map(v => { if (!map.has(v)) map.set(v, String.fromCharCode(65 + map.size)); return map.get(v)!; });
  };
  const correct = correctLabels(cards);
  const submitted = canon(assignments);
  let actualPairs = 0, matchingPairsFound = 0, falseMatches = 0;
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
    const actual = correct[i] === correct[j];
    const guessed = submitted[i] === submitted[j];
    if (actual) actualPairs++;
    if (actual && guessed) matchingPairsFound++;
    if (!actual && guessed) falseMatches++;
  }
  return { correct, submitted, actualPairs, matchingPairsFound, falseMatches,
    exact: correct.every((label, index) => label === submitted[index]) };
}
