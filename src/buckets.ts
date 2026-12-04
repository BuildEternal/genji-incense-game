import { z } from 'zod';

// Schema for the poem database (data/genji_buckets.json + data/genji_poems.json).
// A bucket = poems that must never be shown as different groups in one round.
// Its words = the wording its poems share, each with a Japanese label and one English rendering.
// An edge = an earlier poem whose wording a later poem takes up, naming the words they share.
// A group = a run of poems in story order, each joined to the next by an edge.
// Highlights = each linked poem's Japanese and English with every shared word marked in place.

const text = z.string().trim().min(1);
const poemId = z.number().int().min(1);

const poemSchema = z.object({
  poem_id: poemId,
  chapter_number: z.number().int().min(1).max(54),
  chapter_title_ja: text,
  // Validation must not transform the original transcription.
  japanese: z.string().refine(value => {
    const units = value.split('/');
    return units.length === 5 && units.every(unit => unit.trim().length > 0);
  }, 'Expected five nonempty Japanese verse units'),
  speaker: text,
  original_page_url: z.url(),
}).loose();
const poemFileSchema = z.object({
  source: text,
  poem_count: z.number().int(),
  poems: z.array(poemSchema),
}).loose().refine(file => file.poems.length === file.poem_count, 'poem_count does not match the poems listed');

const wordSchema = z.object({ ja: text, en: text }).strict();
const edgeSchema = z.object({ from: poemId, to: poemId, words: z.array(text).min(1) }).strict();
/** A poem's text with its shared words marked: `[text]{word}`, or `[text]{word|word}` for a span that carries two. */
const highlightSchema = z.object({ ja: text, en: text }).strict();

const bucketSchema = z.object({
  bucket_id: text,
  kind: z.enum(['single', 'exchange', 'chorus', 'solo']),
  poem_ids: z.array(poemId).min(1),
  context: text,
  words: z.array(wordSchema),
  edges: z.array(edgeSchema),
  highlights: z.record(z.string(), highlightSchema),
  split_from: text.optional(),
  merged_from: z.array(text).optional(),
});

const bucketFileSchema = z.object({
  dataset_id: text,
  version: text,
  poem_database: text,
  buckets: z.array(bucketSchema).min(1),
}).loose();

export type Poem = z.infer<typeof poemSchema>;
export type Word = z.infer<typeof wordSchema>;
export type Edge = z.infer<typeof edgeSchema>;
export type Bucket = z.infer<typeof bucketSchema>;
export type Gloss = { english: string; note?: string };
export type Database = {
  poems: Map<number, Poem>;
  buckets: Bucket[];
  bucketOf: Map<number, Bucket>;
  /** Provisional English glosses (data/genji_glosses.json). Empty when none were supplied. */
  glosses: Map<number, Gloss>;
};

const glossFileSchema = z.object({
  translation_credits: text,
  glosses: z.array(z.object({ poem_id: poemId, english: text, note: text.optional() })),
}).loose();

/** A piece of a highlighted text: plain text (no words), or a span marking the shared words it carries. */
export type Piece = { text: string; words: string[] };
const SPAN = /\[([^[\]{}]+)\]\{([^[\]{}]+)\}/g;
/** Splits highlight markup into plain and marked pieces. */
export function pieces(marked: string): Piece[] {
  const result: Piece[] = [];
  let at = 0;
  for (const match of marked.matchAll(SPAN)) {
    if (match.index > at) result.push({ text: marked.slice(at, match.index), words: [] });
    result.push({ text: match[1], words: match[2].split('|') });
    at = match.index + match[0].length;
  }
  if (at < marked.length) result.push({ text: marked.slice(at), words: [] });
  return result;
}
/** The text without its markup. */
export const unmarked = (marked: string) => pieces(marked).map(piece => piece.text).join('');

export function parseDatabase(poemsJson: unknown, bucketsJson: unknown, glossesJson?: unknown): Database {
  const { poems: poemList } = poemFileSchema.parse(poemsJson);
  const poems = new Map<number, Poem>();
  for (const poem of poemList) {
    if (poems.has(poem.poem_id)) throw new Error(`Duplicate poem ${poem.poem_id}`);
    poems.set(poem.poem_id, poem);
  }
  const { buckets } = bucketFileSchema.parse(bucketsJson);
  const bucketIds = new Set<string>();
  const bucketOf = new Map<number, Bucket>();
  for (const bucket of buckets) {
    if (bucketIds.has(bucket.bucket_id)) throw new Error(`Duplicate bucket ${bucket.bucket_id}`);
    bucketIds.add(bucket.bucket_id);
    for (const id of bucket.poem_ids) {
      if (!poems.has(id)) throw new Error(`${bucket.bucket_id}: unknown poem ${id}`);
      if (bucketOf.has(id)) throw new Error(`Poem ${id} is in ${bucketOf.get(id)!.bucket_id} and ${bucket.bucket_id}`);
      bucketOf.set(id, bucket);
    }
    if (bucket.kind === 'single' && bucket.poem_ids.length !== 1)
      throw new Error(`${bucket.bucket_id}: kind "single" needs exactly one poem`);
  }
  for (const id of poems.keys())
    if (!bucketOf.has(id)) throw new Error(`Poem ${id} is not in any bucket`);
  const glosses = new Map<number, Gloss>();
  if (glossesJson !== undefined) {
    for (const { poem_id, english, note } of glossFileSchema.parse(glossesJson).glosses) {
      if (!poems.has(poem_id)) throw new Error(`Gloss for unknown poem ${poem_id}`);
      if (glosses.has(poem_id)) throw new Error(`Duplicate gloss for poem ${poem_id}`);
      glosses.set(poem_id, note ? { english, note } : { english });
    }
  }
  for (const bucket of buckets) checkSharedWords(bucket, poems, glosses);
  return { poems, buckets, bucketOf, glosses };
}

// Words, edges and highlights must agree with each other and with the poems (data/genji_buckets_README.md).
function checkSharedWords(bucket: Bucket, poems: Map<number, Poem>, glosses: Map<number, Gloss>) {
  const fail = (message: string) => { throw new Error(`${bucket.bucket_id}: ${message}`); };
  const labels = new Set<string>();
  for (const word of bucket.words) {
    if (labels.has(word.ja)) fail(`word ${word.ja} listed twice`);
    labels.add(word.ja);
  }
  const order = new Map(bucket.poem_ids.map((id, i) => [id, i]));
  const seen = new Set<string>();
  const used = new Set<string>();
  const onEdges = new Map<number, Set<string>>(); // poem → the words of its edges
  for (const { from, to, words } of bucket.edges) {
    const key = `${from} > ${to}`;
    if (!order.has(from) || !order.has(to)) fail(`edge ${key} leaves the bucket`);
    if (order.get(from)! >= order.get(to)!) fail(`edge ${key} must run forward in story order`);
    if (seen.has(key)) fail(`edge ${key} listed twice`);
    seen.add(key);
    if (new Set(words).size !== words.length) fail(`edge ${key} repeats a word`);
    for (const word of words) {
      if (!labels.has(word)) fail(`edge ${key} names unknown word ${word}`);
      used.add(word);
      for (const id of [from, to]) onEdges.set(id, (onEdges.get(id) ?? new Set()).add(word));
    }
  }
  for (const label of labels) if (!used.has(label)) fail(`word ${label} is on no edge`);
  const marked = Object.keys(bucket.highlights).map(Number).sort((a, b) => a - b);
  const linked = [...onEdges.keys()].sort((a, b) => a - b);
  if (marked.join() !== linked.join()) fail(`highlights must be given for exactly the linked poems ${linked.join(', ')}`);
  for (const [id, words] of onEdges) {
    const { ja, en } = bucket.highlights[id];
    const gloss = glosses.get(id)?.english;
    const sides: [string, string, string | undefined][] = [['Japanese', ja, poems.get(id)!.japanese], ['English', en, gloss]];
    for (const [side, text, source] of sides) {
      if (source === undefined) continue; // no gloss loaded
      if (unmarked(text) !== source) fail(`poem ${id}: ${side} highlights do not match its text`);
      const spans = pieces(text).filter(piece => piece.words.length);
      if (side === 'Japanese' && spans.some(piece => piece.text.includes('/'))) fail(`poem ${id}: a highlight crosses a verse break`);
      for (const word of spans.flatMap(piece => piece.words))
        if (!words.has(word)) fail(`poem ${id}: ${side} highlight ${word} is on none of its edges`);
      for (const word of words)
        if (!spans.some(piece => piece.words.includes(word))) fail(`poem ${id}: ${side} does not highlight ${word}`);
    }
  }
}

/** The edge from an earlier poem to a later one in the same bucket, if they share wording. */
export function edgeBetween(db: Database, from: number, to: number): Edge | undefined {
  const bucket = db.bucketOf.get(from);
  if (!bucket || bucket !== db.bucketOf.get(to)) return undefined;
  return bucket.edges.find(edge => edge.from === from && edge.to === to);
}
