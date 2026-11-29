// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import rawBuckets from '../data/genji_buckets.json';
import rawGlosses from '../data/genji_glosses.json';
import poemsJsonl from '../data/genji_poems_v2.jsonl?raw';
import { parseDatabase } from '../src/buckets';
import { mountGame } from '../src/app';
import { candidateGroups, correctLabels, generateRound, roundViolation, TEMPLATES } from '../src/round';
import { englishWords } from '../src/normalize';

const db = parseDatabase(poemsJsonl, rawBuckets, rawGlosses);

describe('English glosses', () => {
  it('cover every poem exactly once', () => {
    expect(db.glosses.size).toBe(db.poems.size);
    expect(db.poems.size).toBe(795);
  });

  it('reject glosses for unknown or duplicated poems', () => {
    const base = { translation_credits: 'test' };
    expect(() => parseDatabase(poemsJsonl, rawBuckets, { ...base, glosses: [{ poem_id: 9999, english: 'x' }] })).toThrow(/unknown poem/);
    expect(() => parseDatabase(poemsJsonl, rawBuckets, { ...base, glosses: [{ poem_id: 1, english: 'x' }, { poem_id: 1, english: 'y' }] })).toThrow(/Duplicate gloss/);
  });

  it('show English with the Japanese original, and notes only after submission', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.querySelector<HTMLDivElement>('#app')!;
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    mountGame(root, db);
    const cards = generateRound(db, 'genji-game-1#1');
    root.querySelector<HTMLButtonElement>('#seed-button')!.click();
    root.querySelector<HTMLInputElement>('#seed')!.value = 'genji-game-1';
    root.querySelector<HTMLInputElement>('#seed')!.dispatchEvent(new Event('input'));
    root.querySelector<HTMLButtonElement>('#play-seed')!.click();
    for (let i = 0; i < 5; i++) {
      expect(root.querySelector('blockquote')!.textContent).toBe(db.glosses.get(cards[i].poem.poem_id)!.english);
      expect(root.querySelectorAll('main .ja')).toHaveLength(1);
      expect(root.textContent).toContain('Provisional English gloss');
      expect(root.querySelector('.gloss-note')).toBeNull();
      root.querySelector<HTMLButtonElement>('#next')!.click();
    }
    correctLabels(cards).forEach((label, i) => {
      for (let k = 0; k <= label.charCodeAt(0) - 65; k++) root.querySelector<HTMLButtonElement>(`.dye[data-poem="${i}"]`)!.click();
    });
    root.querySelector<HTMLButtonElement>('#submit-answer')!.click();
    for (const card of cards) expect(root.textContent).toContain(db.glosses.get(card.poem.poem_id)!.english);
    const notes = cards.filter(card => db.glosses.get(card.poem.poem_id)!.note).length;
    expect(root.querySelectorAll('.gloss-note')).toHaveLength(notes);
  });
});

describe('English shared wording', () => {
  it('every link has an English rendering of its hook', () => {
    for (const bucket of db.buckets) for (const link of bucket.links) expect(link.hook_gloss?.trim(), link.hook).toBeTruthy();
  });

  it('renders a hook the same way wherever it recurs', () => {
    const seen = new Map<string, string>();
    for (const bucket of db.buckets) for (const link of bucket.links) {
      if (seen.has(link.hook)) expect(link.hook_gloss, link.hook).toBe(seen.get(link.hook));
      seen.set(link.hook, link.hook_gloss!);
    }
  });

  it('rejects an empty English hook', () => {
    const copy = structuredClone(rawBuckets) as typeof rawBuckets;
    copy.buckets.find(b => b.links.length)!.links[0].hook_gloss = ' ';
    expect(() => parseDatabase(poemsJsonl, copy, rawGlosses)).toThrow();
  });
});

describe('Hook marks', () => {
  const links = db.buckets.flatMap(bucket => bucket.links);
  const wholeWord = (text: string, phrase: string) =>
    new RegExp(`(?<![A-Za-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`).test(text);

  it('mark the hook in both poems of every link, in words each poem really has', () => {
    for (const link of links) {
      expect(Object.keys(link.marks ?? {}).sort(), link.hook).toEqual(link.poems.map(String).sort());
      for (const id of link.poems) {
        const { ja, en } = link.marks![id];
        const japanese = db.poems.get(id)!.japanese;
        const english = db.glosses.get(id)!.english;
        expect(ja.length, `${id} ${link.hook}`).toBeGreaterThan(0);
        for (const word of ja) expect(japanese.includes(word) && !word.includes('/'), `${id} ${word}`).toBe(true);
        for (const word of en) expect(wholeWord(english, word), `${id} ${word}`).toBe(true);
      }
    }
  });

  it('keep a single kana mark to one place in its poem', () => {
    for (const link of links) for (const id of link.poems) for (const word of link.marks![id].ja) {
      if (/^[\u3041-\u309f]$/.test(word)) expect(db.poems.get(id)!.japanese.split(word).length - 1, `${id} ${word}`).toBe(1);
    }
  });

  it('rejects marks for a poem outside the link', () => {
    const copy = structuredClone(rawBuckets) as typeof rawBuckets;
    const link = copy.buckets.find(b => b.links.length)!.links[0] as { marks?: Record<string, unknown> };
    link.marks = { ...link.marks, 999: { ja: ['花'], en: [] } };
    expect(() => parseDatabase(poemsJsonl, copy, rawGlosses)).toThrow();
  });
});

describe('English echo check', () => {
  it('every link has English hook words', () => {
    for (const bucket of db.buckets) for (const link of bucket.links) expect(link.hook_en?.length).toBeGreaterThan(0);
  });

  it('rejects a round where an unrelated poem reuses an English hook word', () => {
    const pairs = candidateGroups(db, 2);
    const singles = candidateGroups(db, 1);
    let found = false;
    for (const pair of pairs) {
      const word = pair.links[0].hook_en![0];
      const outsider = singles.find(single => single.bucket !== pair.bucket
        && englishWords(db.glosses.get(single.poemIds[0])!.english).has(word)
        && roundViolation(db, [pair, single], false)?.includes('English'));
      if (outsider) { found = true; break; }
    }
    expect(found).toBe(true);
  });

  it('generated rounds never show a group\'s English hook word in another group', () => {
    for (let i = 0; i < 100; i++) {
      const cards = generateRound(db, `en-echo-${i}`, { template: TEMPLATES['2+2+1'] });
      for (const card of cards) {
        const words = card.bucket.links.filter(link => link.poems.every(id => cards.some(c => c.poem.poem_id === id && c.groupIndex === card.groupIndex)))
          .flatMap(link => link.hook_en!);
        for (const other of cards) if (other.groupIndex !== card.groupIndex)
          for (const word of words) expect(englishWords(db.glosses.get(other.poem.poem_id)!.english).has(word)).toBe(false);
      }
    }
  });
});
