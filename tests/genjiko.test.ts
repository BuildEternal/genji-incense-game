import { describe, expect, it } from 'vitest';
import rawBuckets from '../data/genji_buckets.json';
import rawGlosses from '../data/genji_glosses.json';
import poemsJsonl from '../data/genji_poems_v2.jsonl?raw';
import { edgeBetween, parseDatabase } from '../src/buckets';
import { barLevels, canonicalKey, drawPackets, PATTERNS, patternFor, patternKey, patternSvg } from '../src/genjiko';
import { correctLabels, generateRound } from '../src/round';

const db = parseDatabase(poemsJsonl, rawBuckets, rawGlosses);
const shape = (key: string) => [...new Set(key)].map(c => [...key].filter(x => x === c).length).sort((a, b) => b - a).join('+');

// Exact odds of each shape under the real draw (5 incenses × 5 packets, draw 5).
const EXACT: Record<string, number> = {
  '2+1+1+1': 0.4705, '2+2+1': 0.2823, '3+1+1': 0.1412, '1+1+1+1+1': 0.0588, '3+2': 0.0376, '4+1': 0.0094, '5': 0.00009,
};

describe('Genji-kō patterns', () => {
  it('has 52 patterns, one for every way to group five, chapters 2–53', () => {
    expect(PATTERNS).toHaveLength(52);
    expect(new Set(PATTERNS.map(patternKey)).size).toBe(52);
    expect(PATTERNS.map(p => p.chapter)).toEqual(Array.from({ length: 52 }, (_, i) => i + 2));
    for (const p of PATTERNS) expect(p.groups.flat().sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('names known patterns', () => {
    expect(patternFor(['A', 'B', 'C', 'D', 'E']).ja).toBe('帚木');
    expect(patternFor(['A', 'A', 'A', 'A', 'A']).ja).toBe('手習');
    expect(patternFor([1, 2, 3, 2, 1]).ja).toBe('真木柱');
  });

  it('treats relabelings as the same pattern', () => {
    expect(canonicalKey(['C', 'A', 'C', 'B', 'A'])).toBe(canonicalKey(['A', 'B', 'A', 'C', 'B']));
    expect(patternFor(['E', 'D', 'E', 'C', 'D'])).toBe(patternFor(['A', 'B', 'A', 'C', 'B']));
  });

  it('draws shapes with their real-life odds', () => {
    let state = 1;
    const random = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
    const counts = new Map<string, number>();
    const n = 200000;
    for (let i = 0; i < n; i++) { const s = shape(canonicalKey(drawPackets(random))); counts.set(s, (counts.get(s) ?? 0) + 1); }
    for (const [s, p] of Object.entries(EXACT)) if (p > 0.001) expect(Math.abs((counts.get(s) ?? 0) / n - p)).toBeLessThan(0.005);
  });

  it('draws an SVG with five lines plus one bar per joined group', () => {
    for (const p of PATTERNS) {
      const lines = (patternSvg(p.groups).match(/<line /g) ?? []).length;
      expect(lines).toBe(5 + p.groups.filter(g => g.length > 1).length);
    }
  });

  it('runs a grouped line from its own beam straight through a lower beam', () => {
    // 絵合: (1 4) 2 (3 5). The 1–4 beam is on top; line 4 crosses the lower 3–5 beam.
    const svg = patternSvg([[1, 4], [2], [3, 5]]);
    const starts = [...svg.matchAll(/<line class="stroke[^"]*" x1="([\d.]+)" y1="([\d.]+)" x2="[\d.]+" y2="100"/g)].map(m => Number(m[2]));
    expect(starts).toEqual([0, 20, 20, 0, 20]); // positions 1–5: 3 and 5 hang from the lower beam, 2 sits under the top one
  });
});

describe('rounds built from the real draw', () => {
  it('fill every shape, put poems in the drawn positions, and keep rounds fair', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1500; i++) {
      const cards = generateRound(db, `draw-${i}`);
      const labels = correctLabels(cards);
      seen.add(shape(labels.join('')));
      expect(new Set(cards.map(c => c.poem.poem_id)).size).toBe(5);
      patternFor(labels);
      for (const a of cards) for (const b of cards) if (a !== b && a.groupIndex !== b.groupIndex) expect(a.bucket).not.toBe(b.bucket);
      for (const g of new Set(cards.map(c => c.groupIndex))) {
        const ids = cards.filter(c => c.groupIndex === g).map(c => c.poem.poem_id);
        expect(ids).toEqual([...ids].sort((a, b) => a - b)); // story order in play
        for (let k = 1; k < ids.length; k++) expect(edgeBetween(db, ids[k - 1], ids[k])).toBeDefined();
      }
    }
    for (const s of ['2+1+1+1', '2+2+1', '3+1+1', '1+1+1+1+1', '3+2', '4+1']) expect(seen).toContain(s);
  });

  it('can build 4-poem and 5-poem groups', () => {
    expect(generateRound(db, 'x', { template: [4, 1] })).toHaveLength(5);
    expect(new Set(generateRound(db, 'x', { template: [5] }).map(c => c.groupIndex)).size).toBe(1);
  });
});

describe('orientation (first incense = rightmost line)', () => {
  // Same-incense positions as Japanese sources number them, from the right
  // (kazz921.sakura.ne.jp/kumiko/genjiko, www5a.biglobe.ne.jp/~sunomono/genziko.html, ja.wikipedia 香の図).
  const fromSources: Record<string, number[][]> = {
    空蝉: [[1, 2]], 夕顔: [[2, 3]], 若紫: [[1, 2], [3, 4]], 末摘花: [[2, 3, 4, 5]], 葵: [[4, 5]],
    花散里: [[1, 3], [2, 4]], 初音: [[2, 4], [3, 5]], 薄雲: [[1, 2, 3, 4]], 梅枝: [[1, 3, 4, 5]],
    橋姫: [[1, 2, 3, 5]], 藤袴: [[2, 5]],
  };
  it.each(Object.entries(fromSources))('%s joins the documented incenses', (ja, joined) => {
    const pattern = PATTERNS.find(p => p.ja === ja)!;
    expect(pattern.groups.filter(g => g.length > 1)).toEqual(joined);
  });
});

describe('bar heights (traditional chart)', () => {
  // Every pattern with a lowered bar, as group:level (0 = top), from Looney's chart-checked layouts
  // mirrored to number from the right. All other patterns keep every bar at the top.
  const lowered: Record<string, string> = {
    花散里: '1,3:1 2,4:0', 須磨: '1,4:0 2,3,5:1', 絵合: '1,4:0 3,5:1', 初音: '2,4:0 3,5:1', 胡蝶: '1,3,4:1 2,5:0',
    行幸: '1,2,4:1 3,5:0', 真木柱: '1,5:0 2,4:1', 藤裏葉: '1,4:0 2,3:1', 若菜上: '1,4,5:0 2,3:1', 鈴虫: '1,5:0 2,3:1',
    夕霧: '1,3:0 2,5:1', 御法: '1,4:1 2,5:0', 匂宮: '1,3:0 2,4,5:1', 竹河: '1,5:0 2,3,4:1', 椎本: '2,5:0 3,4:1',
    総角: '1,2,5:0 3,4:1', 浮舟: '1,5:0 3,4:1', 蜻蛉: '1,3,5:0 2,4:1',
  };
  it.each(PATTERNS.map(p => [p.ja, p] as const))('%s', (ja, pattern) => {
    const levels = barLevels(pattern.groups);
    const multi = pattern.groups.filter(g => g.length > 1);
    const expected = lowered[ja] ?? multi.map(g => `${g.join()}:0`).join(' ');
    expect(multi.map(g => `${g.join()}:${levels.get(g.join())}`).sort().join(' ')).toBe(expected.split(' ').sort().join(' '));
  });
});
