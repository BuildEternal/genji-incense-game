// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import rawBuckets from '../data/genji_buckets.json';
import poemsJsonl from '../data/genji_poems_v2.jsonl?raw';
import { parseDatabase, pieces } from '../src/buckets';
import { patternFor } from '../src/genjiko';
import { listed, mountGame, shownWords, wordSteps, groupFeedback, poemsInRightGroup, randomSeed, ROUNDS_PER_GAME, tutorialCards } from '../src/app';
import { correctLabels, generateRound, roundViolation } from '../src/round';

// Japanese-only database (no glosses): the fallback display.
const db = parseDatabase(poemsJsonl, rawBuckets);
let root: HTMLDivElement;
const button = (id: string) => root.querySelector<HTMLButtonElement>(id)!;
// Color each poem: label A = first dye (one click), B = second (two clicks), …
const answer = (labels: string[]) => labels.forEach((label, i) => {
  for (let k = 0; k <= label.charCodeAt(0) - 65; k++) root.querySelector<HTMLButtonElement>(`.dye[data-poem="${i}"]`)!.click();
});
const readAll = () => { for (let i = 0; i < 5; i++) button('#next').click(); };
// Replay a seed through the intro's seed form (a popup).
const playSeed = (seed: string) => {
  button('#seed-button').click();
  const input = root.querySelector<HTMLInputElement>('#seed')!;
  input.value = seed;
  input.dispatchEvent(new Event('input'));
  button('#play-seed').click();
};
const chooseMode = (mode: string) => { root.querySelector<HTMLInputElement>(`input[name="mode"][value="${mode}"]`)!.checked = true; };

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.querySelector('#app')!;
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve()); // jsdom cannot play audio
  mountGame(root, db);
});

describe('game', () => {
  it('shows one poem at a time and hides answers until submission', () => {
    const cards = generateRound(db, 'genji-game-1#1');
    playSeed('genji-game-1');
    for (let i = 0; i < 5; i++) {
      expect(root.querySelectorAll('main .ja')).toHaveLength(1);
      expect(root.querySelector('main .ja')!.textContent).toBe(cards[i].poem.japanese.split('/').join(''));
      for (const card of cards) { // the header and footer name Genji, so look only at the stage
        expect(root.querySelector('main')!.textContent).not.toContain(card.bucket.bucket_id);
        expect(root.querySelector('main')!.textContent).not.toContain(card.poem.speaker);
      }
      button('#next').click();
    }
    expect(root.querySelector('.ja')).toBeNull();
    expect(root.querySelectorAll('.dye.empty')).toHaveLength(5);
    answer(correctLabels(cards));
    button('#submit-answer').click();
    expect(root.querySelector('.seal.stamp')).not.toBeNull();
    expect(root.textContent).toContain(patternFor(correctLabels(cards)).romaji);
    // Each group shows its shared words on one line, and each poem with a partner marks the words
    // on its own edges in the run, exactly where its highlights place them, and nothing else.
    for (const group of root.querySelectorAll('.group-card')) {
      const slips = [...group.querySelectorAll('.revealed .slip')];
      const cardOf = (slip: Element) => cards[Number(slip.querySelector('.slip-no')!.textContent) - 1];
      const { bucket, edges } = cardOf(slips[0]);
      const words = wordSteps(bucket, edges).flat();
      expect([...group.querySelectorAll('.hooks .hook')].map(el => el.textContent)).toEqual(words.map(word => word.ja));
      expect([...group.querySelectorAll('.hooks .hook-en')].map(el => el.textContent)).toEqual(words.map(word => word.en));
      for (const slip of slips) {
        const card = cardOf(slip);
        const marked = [...slip.querySelectorAll('.ja mark')].map(mark => mark.textContent);
        if (slips.length === 1) { expect(slip.querySelector('mark')).toBeNull(); continue; }
        const shown = shownWords(card.edges, card.poem.poem_id);
        const expected = pieces(card.bucket.highlights[card.poem.poem_id].ja).filter(piece => piece.words.some(word => shown.has(word)));
        expect(marked).toEqual(expected.map(piece => piece.text));
        expect(marked.length).toBeGreaterThan(0);
        expect(slip.querySelector('.ja')!.textContent).toBe(card.poem.japanese.split('/').join(''));
      }
    }
  });

  it('cycles color buttons, draws the pattern live, and enables submit only when all are colored', () => {
    playSeed('genji-game-1');
    readAll();
    expect(button('#submit-answer').disabled).toBe(true);
    // Buttons run right to left: poem 1 is the last in document order.
    expect([...root.querySelectorAll<HTMLButtonElement>('.dye')].map(b => b.dataset.poem)).toEqual(['4', '3', '2', '1', '0']);
    answer(['A', 'B', 'C', 'B']);
    expect(button('#submit-answer').disabled).toBe(true);
    expect(root.querySelector('.live-name')!.textContent).toContain('Color 1 more poem.');
    root.querySelector<HTMLButtonElement>('.dye[data-poem="4"]')!.click(); // poem 5 → first color
    expect(root.querySelector('.live-name')!.textContent).toContain('真木柱');
    expect(button('#submit-answer').disabled).toBe(false);
    // Cycling past the fifth color wraps to the first; right-click steps back.
    const first = root.querySelector<HTMLButtonElement>('.dye[data-poem="0"]')!;
    expect(first.className).toContain('dye-ai');
    for (let k = 0; k < 5; k++) root.querySelector<HTMLButtonElement>('.dye[data-poem="0"]')!.click();
    expect(root.querySelector('.dye[data-poem="0"]')!.className).toContain('dye-ai');
    root.querySelector('.dye[data-poem="0"]')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(root.querySelector('.dye[data-poem="0"]')!.className).toContain('dye-fuji');
  });

  it('plays five rounds, counts only exact patterns, and summarizes', () => {
    playSeed('genji-game-1');
    let expected = 0;
    for (let round = 0; round < ROUNDS_PER_GAME; round++) {
      const cards = generateRound(db, `genji-game-1#${round + 1}`);
      expect(root.querySelector('.where')!.textContent).toContain(`Round ${round + 1} of ${ROUNDS_PER_GAME}`);
      readAll();
      const right = correctLabels(cards);
      // Rounds 1, 3, 5 exact; rounds 2 and 4 wrong (a different pattern).
      const labels = round % 2 === 0 ? right : (right.join('') === 'ABCDE' ? ['A', 'A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E']);
      if (round % 2 === 0) expected++;
      answer(labels);
      button('#submit-answer').click();
      expect(root.querySelector('.pairs')!.textContent).toContain('in exactly the right group');
      expect(root.textContent!.includes('does not change your score')).toBe(round % 2 !== 0);
      button('#next-round').click();
    }
    expect(root.querySelector('h1')!.textContent).toContain(`${expected} 玉`);
    expect(root.querySelectorAll('.record-rounds li')).toHaveLength(ROUNDS_PER_GAME);
    expect(root.querySelectorAll('.record-rounds li.won')).toHaveLength(expected);
    expect(root.querySelector('.seed-line code')!.textContent).toBe('genji-game-1');
    button('#new-game').click();
    expect(root.querySelector('#seed-button')).not.toBeNull();
  });

  it('starts a fresh random game when the seed is left blank, and replays an entered one', () => {
    const firstPoem = () => root.querySelector('main .ja')!.textContent;
    const seen = new Set<string | null>();
    for (let i = 0; i < 4; i++) {
      mountGame(root, db);
      button('#start-button').click();
      seen.add(firstPoem());
    }
    expect(seen.size).toBeGreaterThan(1);
    mountGame(root, db);
    playSeed('genji-game-1');
    expect(firstPoem()).toBe(generateRound(db, 'genji-game-1#1').map(c => c.poem.japanese.split('/').join(''))[0]);
  });

  it('easy mode lets the player reopen any poem in a popup while grouping', () => {
    chooseMode('easy');
    playSeed('genji-game-1');
    const cards = generateRound(db, 'genji-game-1#1');
    readAll();
    expect(root.querySelectorAll('.reread')).toHaveLength(5);
    root.querySelector<HTMLButtonElement>('.reread[data-poem="2"]')!.click();
    expect(root.querySelector('.popup')).not.toBeNull();
    expect(root.querySelector('.popup .ja')!.textContent).toBe(cards[2].poem.japanese.split('/').join(''));
    button('#close-popup').click();
    expect(root.querySelector('.popup')).toBeNull();
  });

  it('normal mode gives no reread', () => {
    playSeed('genji-game-1');
    readAll();
    expect(root.querySelector('.reread')).toBeNull();
    expect(root.querySelector('.popup')).toBeNull();
  });

  it('runs an unscored practice round with tips, then starts the real game', () => {
    button('#tutorial-button').click();
    expect(root.querySelector('.tip')).not.toBeNull();
    expect(root.querySelector('.where')!.textContent).toContain('Practice');
    readAll();
    answer(['A', 'B', 'C', 'B', 'A']);
    button('#submit-answer').click();
    expect(root.textContent).toContain('真木柱');
    expect(root.querySelector('.seal.stamp')).not.toBeNull();
    button('#start-after-tutorial').click();
    expect(root.querySelector('.where')!.textContent).toContain('Round 1 of 5');
    expect(root.querySelector('.tip')).toBeNull();
  });
});

describe('reveal labels', () => {
  it('lists poems as "1, 2 & 4"', () => {
    button('#tutorial-button').click();
    readAll();
    answer(['A', 'B', 'C', 'B', 'A']);
    button('#submit-answer').click();
    const eyebrows = [...root.querySelectorAll('.group-card .eyebrow')].map(el => el.textContent);
    expect(eyebrows.some(text => text!.endsWith('Poems 1 & 5'))).toBe(true);
    expect(eyebrows.some(text => text!.endsWith('Poem 3'))).toBe(true);
    expect(listed([1, 2, 4])).toBe('1, 2 & 4');
    expect(listed([1, 2, 3, 4])).toBe('1, 2, 3 & 4');
  });
});

describe('tutorial round', () => {
  it('is the fixed A B C B A round with an edge for both pairs', () => {
    const cards = tutorialCards(db);
    expect(cards.map(card => card.poem.poem_id)).toEqual([26, 206, 483, 207, 27]);
    expect(correctLabels(cards)).toEqual(['A', 'B', 'C', 'B', 'A']);
    expect(cards[0].edges.map(edge => `${edge.from}>${edge.to}`)).toEqual(['26>27']);
    expect(cards[1].edges.map(edge => `${edge.from}>${edge.to}`)).toEqual(['206>207']);
    expect(cards[2].edges).toHaveLength(0);
    const groups = [0, 1, 2].map(g => cards.filter(card => card.groupIndex === g))
      .map(group => ({ bucket: group[0].bucket, poemIds: group.map(card => card.poem.poem_id).sort((a, b) => a - b), edges: group[0].edges }));
    expect(roundViolation(db, groups)).toBeNull();
  });
});

describe('shared wording line', () => {
  const bucket = db.bucketOf.get(526)!;
  const run = (...ids: number[]) => ids.slice(1).map((to, i) => bucket.edges.find(edge => edge.from === ids[i] && edge.to === to)!);
  const line = (...ids: number[]) => wordSteps(bucket, run(...ids)).map(step => step.map(word => word.ja).join('・')).join(' → ');

  it('lists a pair\'s words once, in order', () => {
    expect(line(526, 527)).toBe('山・霧・たつ・空');
  });

  it('adds an arrow only where a longer run takes up new words', () => {
    expect(line(526, 530, 531)).toBe('霧・たつ → 露・わけゆく');
    expect(line(526, 527, 530)).toBe('山・霧・たつ・空'); // the second step repeats words already listed
  });

  it('marks in each poem only the words on its own edges', () => {
    const edges = run(526, 530, 531);
    expect([...shownWords(edges, 526)]).toEqual(['霧', 'たつ']);
    expect([...shownWords(edges, 530)]).toEqual(['霧', 'たつ', '露', 'わけゆく']);
    expect([...shownWords(edges, 531)]).toEqual(['露', 'わけゆく']);
  });
});

describe('sound', () => {
  it('starts on and remembers muting', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const el = document.querySelector<HTMLDivElement>('#app')!;
    localStorage.removeItem('genji-ko-sound');
    mountGame(el, db);
    const toggle = el.querySelector<HTMLButtonElement>('#sound-toggle')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('genji-ko-sound')).toBe('off');
    toggle.click();
    expect(localStorage.getItem('genji-ko-sound')).toBe('on');
  });
});

describe('next poem', () => {
  it('plays the paper sound only for presses that advance the poem', () => {
    vi.useFakeTimers();
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia; // motion allowed
    const played = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    try {
      document.body.innerHTML = '<div id="app"></div>';
      const el = document.querySelector<HTMLDivElement>('#app')!;
      localStorage.removeItem('genji-ko-sound');
      mountGame(el, db);
      el.querySelector<HTMLButtonElement>('#start-button')!.click();
      const papers = () => played.mock.contexts.filter(audio => (audio as HTMLAudioElement).src.includes('paper')).length;
      for (let i = 0; i < 4; i++) el.querySelector<HTMLButtonElement>('#next')!.click(); // spam during the exit animation
      expect(papers()).toBe(1);
      vi.advanceTimersByTime(300);
      expect(el.querySelector('.reading h1')!.textContent).toBe('Poem 2 of 5');
      el.querySelector<HTMLButtonElement>('#next')!.click();
      expect(papers()).toBe(2);
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
      played.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe('seed form', () => {
  it('makes short random seeds without a prefix or look-alike characters', () => {
    for (let i = 0; i < 50; i++) expect(randomSeed()).toMatch(/^[a-hjkmnp-z2-9]{6}$/);
  });

  it('opens from the intro, enables Play only with a seed, and cancels back', () => {
    document.body.innerHTML = '<div id="app"></div>';
    root = document.querySelector<HTMLDivElement>('#app')!;
    mountGame(root, db);
    expect(root.textContent).not.toContain('Research prototype');
    button('#seed-button').click();
    const input = root.querySelector<HTMLInputElement>('#seed')!;
    expect(button('#play-seed').disabled).toBe(true);
    input.value = '  ';
    input.dispatchEvent(new Event('input'));
    expect(button('#play-seed').disabled).toBe(true);
    input.value = 'genji-abc';
    input.dispatchEvent(new Event('input'));
    expect(button('#play-seed').disabled).toBe(false);
    button('#close-popup').click();
    expect(root.querySelector('.popup')).toBeNull();
    expect(root.querySelector('.stage-intro')).not.toBeNull();
  });
});

describe('credits', () => {
  it('opens from the footer, credits the CC BY sound, and closes', () => {
    button('#credits-button').click();
    const popup = root.querySelector('.popup.credits')!;
    expect(popup.textContent).toContain('the_very_Real_Horst');
    expect(popup.textContent).toContain('CC BY 4.0');
    button('#close-popup').click();
    expect(root.querySelector('.popup')).toBeNull();
  });
});

describe('group feedback', () => {
  it('counts poems whose whole group is exactly right', () => {
    // Aaron's workshop round: truth 1+2, 3, 4+5; answer 1+2+5, 3, 4. Only poem 3 counts.
    expect(poemsInRightGroup(['A', 'A', 'B', 'C', 'C'], ['A', 'A', 'B', 'C', 'A'])).toBe(1);
    // Truth 1+2, 3, 4, 5; answer 1+2, 3+4+5: poems 1 and 2.
    expect(poemsInRightGroup(['A', 'A', 'B', 'C', 'D'], ['A', 'A', 'B', 'B', 'B'])).toBe(2);
    // Truth 4+5 only; answer all one group: none.
    expect(poemsInRightGroup(['A', 'B', 'C', 'D', 'D'], ['A', 'A', 'A', 'A', 'A'])).toBe(0);
    // Relabeling does not matter.
    expect(poemsInRightGroup(['A', 'B', 'A', 'C', 'B'], ['C', 'A', 'C', 'B', 'A'])).toBe(5);
  });

  it('words the count', () => {
    expect(groupFeedback(2)).toBe('2 of 5 poems are in exactly the right group.');
    expect(groupFeedback(1)).toBe('1 of 5 poems is in exactly the right group.');
    expect(groupFeedback(0)).toBe('0 of 5 poems are in exactly the right group.');
    expect(groupFeedback(5)).toBe('All 5 poems are in exactly the right group.');
  });
});
