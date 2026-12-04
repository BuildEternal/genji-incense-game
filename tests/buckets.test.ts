import { describe, expect, it } from 'vitest';
import rawBuckets from '../data/genji_buckets.json';
import { edgeBetween, parseDatabase, unmarked, type Bucket } from '../src/buckets';
import poemsJsonl from '../data/genji_poems_v2.jsonl?raw';

const db = parseDatabase(poemsJsonl, rawBuckets);

describe('bucket database', () => {
  it('covers all 795 poems exactly once', () => {
    expect(db.poems.size).toBe(795);
    expect(db.buckets.flatMap(bucket => bucket.poem_ids)).toHaveLength(795);
    expect(db.buckets).toHaveLength(428);
  });

  it('preserves every Japanese transcription from the poem file', () => {
    const original = poemsJsonl.split('\n').filter(Boolean).map((line: string) => JSON.parse(line).japanese);
    expect([...db.poems.values()].map(poem => poem.japanese)).toEqual(original);
  });

  it('applies the agreed membership changes', () => {
    expect(db.bucketOf.get(224)!.bucket_id).not.toBe(db.bucketOf.get(226)!.bucket_id);
    expect(db.bucketOf.get(644)).toBe(db.bucketOf.get(650));
    expect(db.bucketOf.get(431)).toBe(db.bucketOf.get(435));
    expect(edgeBetween(db, 431, 435)?.words).toEqual(['香', 'うつる']);
  });

  it('joins only poems with shared wording, not every pair in a bucket', () => {
    expect(edgeBetween(db, 597, 612)).toBeDefined();   // 花に心をうつす quoted back
    expect(edgeBetween(db, 598, 611)).toBeUndefined(); // same bucket, no shared wording
    expect(db.bucketOf.get(598)).toBe(db.bucketOf.get(611));
    expect(edgeBetween(db, 26, 206)).toBeUndefined();  // different buckets
    expect(edgeBetween(db, 612, 597)).toBeUndefined(); // edges run forward in story order
  });

  it('highlights every word of an edge in both its poems, and only words on that poem\'s edges', () => {
    for (const bucket of db.buckets) {
      const linked = new Set(bucket.edges.flatMap(edge => [edge.from, edge.to]));
      expect(Object.keys(bucket.highlights).map(Number).sort((a, b) => a - b), bucket.bucket_id).toEqual([...linked].sort((a, b) => a - b));
      for (const id of linked) {
        const { ja } = bucket.highlights[id];
        expect(unmarked(ja)).toBe(db.poems.get(id)!.japanese);
        const own = new Set(bucket.edges.filter(edge => edge.from === id || edge.to === id).flatMap(edge => edge.words));
        const tagged = new Set([...ja.matchAll(/\{([^}]+)\}/g)].flatMap(match => match[1].split('|')));
        expect(tagged, `${bucket.bucket_id} ${id}`).toEqual(own);
      }
    }
  });

  const linked = (copy: typeof rawBuckets) => copy.buckets.find(b => b.bucket_id === 'CH01-02')! as unknown as Bucket;
  const mutations: [string, (copy: typeof rawBuckets) => void][] = [
    ['a poem in two buckets', copy => { copy.buckets[1].poem_ids.push(copy.buckets[0].poem_ids[0]); }],
    ['a missing poem', copy => {
      const bucket = copy.buckets.find(b => b.poem_ids.length === 2)!;
      bucket.poem_ids = [bucket.poem_ids[0]];
      Object.assign(bucket, { words: [], edges: [], highlights: {} });
    }],
    ['an edge outside its bucket', copy => { linked(copy).edges[0].to = 795; }],
    ['an edge running backward', copy => {
      const edge = linked(copy).edges[0];
      [edge.from, edge.to] = [edge.to, edge.from];
    }],
    ['an edge listed twice', copy => { const bucket = linked(copy); bucket.edges.push(structuredClone(bucket.edges[0])); }],
    ['an edge naming an unknown word', copy => { linked(copy).edges[0].words.push('無'); }],
    ['a word on no edge', copy => { linked(copy).words.push({ ja: '無', en: 'nothing' }); }],
    ['an empty English rendering', copy => { linked(copy).words[0].en = ' '; }],
    ['highlights that change the poem', copy => {
      const highlight = Object.values(linked(copy).highlights)[0]!;
      highlight.ja = highlight.ja.replace('/', '');
    }],
    ['an edge word left unmarked', copy => {
      const highlight = Object.values(linked(copy).highlights)[0]!;
      highlight.ja = highlight.ja.replace(/\[([^\]]*)\]\{[^}]*\}/g, '$1');
    }],
    ['a highlight for a word on none of the poem\'s edges', copy => {
      const highlight = Object.values(linked(copy).highlights)[0]!;
      highlight.ja = highlight.ja.replace(/\{[^}]*\}/, '{無}');
    }],
    ['highlights for a poem with no edge', copy => {
      const bucket = copy.buckets.find(b => b.bucket_id === 'CH12-16')! as unknown as Bucket;
      bucket.highlights[195] = { ja: db.poems.get(195)!.japanese, en: 'x' };
    }],
    ['a duplicate bucket id', copy => { copy.buckets[1].bucket_id = copy.buckets[0].bucket_id; }],
  ];
  it('rejects a highlight across a verse break', () => {
    const copy = structuredClone(rawBuckets);
    const bucket = linked(copy);
    const id = bucket.edges[0].from;
    const highlight = bucket.highlights[id];
    const at = highlight.ja.search(/[^\]}]\/[^[]/); // a verse break between plain characters
    highlight.ja = `${highlight.ja.slice(0, at)}[${highlight.ja.slice(at, at + 3)}]{${bucket.edges[0].words[0]}}${highlight.ja.slice(at + 3)}`;
    expect(unmarked(highlight.ja)).toBe(db.poems.get(id)!.japanese);
    expect(() => parseDatabase(poemsJsonl, copy)).toThrow(/verse break/);
  });

  it.each(mutations)('rejects %s', (_, mutate) => {
    const copy = structuredClone(rawBuckets);
    mutate(copy);
    expect(() => parseDatabase(poemsJsonl, copy)).toThrow();
  });
});
