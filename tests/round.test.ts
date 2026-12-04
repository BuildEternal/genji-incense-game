import { describe, expect, it } from 'vitest';
import rawBuckets from '../data/genji_buckets.json';
import rawPoems from '../data/genji_poems.json';
import { edgeBetween, parseDatabase } from '../src/buckets';
import { candidateGroups, echoOf, edgesAmong, generateGameRound, generateRound, roundViolation, TEMPLATES } from '../src/round';
import { englishWords, hookTokens, normalizeText } from '../src/normalize';

const db = parseDatabase(rawPoems, rawBuckets);
// A group of poems in story order, with every edge among them.
const group = (...ids: number[]) => ({ bucket: db.bucketOf.get(ids[0])!, poemIds: ids, edges: edgesAmong(db.bucketOf.get(ids[0])!, ids) });
// True when the poems, in story order, are joined edge to edge.
const isRun = (ids: number[]) => ids.slice(1).every((to, i) => edgeBetween(db, ids[i], to));

describe('normalization', () => {
  it('expands iteration marks and maps common kanji without touching stored text', () => {
    expect(normalizeText('はゝき木')).toBe('ははきき');
    expect(normalizeText('なく〱も')).toBe('なくなくも');
    expect(hookTokens('竹河・ふし')).toEqual(['たけかは', 'ふし']);
    expect(normalizeText(db.poems.get(599)!.japanese)).toContain('たけかは');
  });

  it('keeps English words ending in -us and -is whole when stripping plurals', () => {
    expect([...englishWords('Iris and lotus, reeds and flowers')]).toEqual(['iris', 'and', 'lotus', 'reed', 'flower']);
  });
});

describe('round generator', () => {
  it.each(Object.entries(TEMPLATES))('builds fair %s rounds for many seeds', (_, template) => {
    for (let i = 0; i < 60; i++) {
      const cards = generateRound(db, `seed-${i}`, { template });
      expect(cards).toHaveLength(5);
      expect(new Set(cards.map(card => card.poem.poem_id)).size).toBe(5);
      const sizes = [...new Set(cards.map(c => c.groupIndex))].map(g => cards.filter(c => c.groupIndex === g).length);
      expect(sizes.sort()).toEqual([...template].sort());
      for (const a of cards) for (const b of cards) if (a !== b) {
        if (a.groupIndex === b.groupIndex) expect(a.bucket).toBe(b.bucket);
        else {
          expect(a.bucket).not.toBe(b.bucket);
          expect(a.poem.chapter_number).not.toBe(b.poem.chapter_number);
        }
      }
      for (const card of cards) {
        const run = cards.filter(c => c.groupIndex === card.groupIndex).map(c => c.poem.poem_id).sort((a, b) => a - b);
        expect(isRun(run)).toBe(true);
        // In play, a group's poems come up in story order.
        expect(cards.filter(c => c.groupIndex === card.groupIndex).map(c => c.poem.poem_id)).toEqual(run);
        expect(card.edges).toEqual(edgesAmong(card.bucket, run));
      }
    }
  });

  it('reproduces a seed and varies across seeds', () => {
    const ids = (seed: string) => generateRound(db, seed).map(card => card.poem.poem_id);
    expect(ids('repeat')).toEqual(ids('repeat'));
    expect(new Set(Array.from({ length: 20 }, (_, i) => ids(String(i)).join())).size).toBeGreaterThan(15);
  });

  it('never offers a pair without an edge as a group', () => {
    const pairs = candidateGroups(db, 2).map(g => g.poemIds.join('-'));
    expect(pairs).toContain('597-612');
    expect(pairs).not.toContain('598-611');
    expect(pairs).not.toContain('567-568');
    expect(pairs).toHaveLength(db.buckets.reduce((sum, bucket) => sum + bucket.edges.length, 0));
  });

  it('groups three or more poems only as a run in story order, joined edge to edge', () => {
    const runs = (size: number) => candidateGroups(db, size).map(g => g.poemIds.join('-'));
    expect(runs(3)).toContain('526-530-531');    // mist, then dew: one thread of the conversation
    expect(runs(3)).toContain('528-529-531');    // wet sleeves, then the wet robe
    expect(runs(3)).not.toContain('194-196-197'); // two answers to 194 do not answer each other
    for (const size of [3, 4, 5]) for (const { bucket, poemIds, edges } of candidateGroups(db, size)) {
      expect(isRun(poemIds)).toBe(true);
      expect(edges).toEqual(edgesAmong(bucket, poemIds)); // a skipping edge such as 556 → 558 counts too
    }
  });

  it('checks a group\'s shared words in their marked forms as well as their labels', () => {
    // 契 is one kanji, too short to search for; the poems' own ちきり is not.
    const bucket = db.bucketOf.get(292)!;
    expect(echoOf(bucket, edgeBetween(db, 292, 293)!).ja).toContain('ちきり');
    expect(echoOf(bucket, edgeBetween(db, 292, 293)!).ja).not.toContain('契');
  });

  it('rejects the known traps', () => {
    // Same bucket shown as two groups (plum suitor bucket).
    expect(roundViolation(db, [group(597, 598), group(611, 612)])).toMatch(/bucket/);
    // Suma letters to different women share あま: same chapter, and an echo of a shared word.
    expect(roundViolation(db, [group(189, 191), group(190, 192)])).not.toBeNull();
    expect(roundViolation(db, [group(189, 191), group(190, 192)], false)).toMatch(/echo/);
    // A rare shared word blocks only poems that repeat it: 竹河 appears only in its bucket.
    expect(roundViolation(db, [group(599, 600), group(26, 27), group(206)])).toBeNull();
  });

  it('allows same-chapter groups with the same-chapter rule off (generator option; no game mode uses it)', () => {
    const pairs = candidateGroups(db, 2);
    const single = candidateGroups(db, 1);
    const found = pairs.flatMap(a => pairs.filter(b =>
      a.bucket !== b.bucket && db.poems.get(a.poemIds[0])!.chapter_number === db.poems.get(b.poemIds[0])!.chapter_number
      && roundViolation(db, [a, b, single[0]], false) === null).map(b => [a, b]));
    expect(found.length).toBeGreaterThan(0);
    const [a, b] = found[0];
    expect(roundViolation(db, [a, b, single[0]], true)).toMatch(/chapter/);
  });

  it('keeps the buckets of a game\'s rounds apart, unless no group of a needed size is left', () => {
    for (let i = 0; i < 200; i++) {
      const rounds = [0, 1, 2, 3, 4].map(r => generateGameRound(db, `game-${i}`, r));
      expect(rounds[0]).toEqual(generateRound(db, `game-${i}#1`));
      const used = new Set<string>();
      for (const cards of rounds) {
        const big = cards.some(card => cards.filter(other => other.groupIndex === card.groupIndex).length >= 4);
        for (const card of cards) if (!big) expect(used.has(card.bucket.bucket_id)).toBe(false);
        for (const card of cards) used.add(card.bucket.bucket_id);
      }
    }
  });

  it('draws a bucket before one of its runs, so CH44-04 is not favored', () => {
    let cherry = 0;
    for (let i = 0; i < 2000; i++) {
      const cards = generateRound(db, `three-${i}`, { template: [3, 1, 1] });
      if (cards.some(card => card.bucket.bucket_id === 'CH44-04' && card.edges.length)) cherry++;
    }
    // CH44-04 holds 20 of the 78 runs of three but is only one of the 29 buckets that have one.
    expect(cherry / 2000).toBeLessThan(0.1);
  });
});
