import { pieces, type Bucket, type Database, type Edge, type Piece } from './buckets';
import { chapterEnglish, PATTERNS, patternFor, patternKey, patternSvg, type GenjiPattern } from './genjiko';
import { correctLabels, edgesAmong, generateRound, scoreRound, type Card } from './round';
import { play, preloadSound, setSoundEnabled, soundEnabled, warmUpSound } from './sound';
import './style.css';

// The game: five rounds, played like Genji-kō.
// Each round's shape comes from the real draw (see genjiko.ts). Players answer by coloring
// five buttons (right to left, like the diagram's lines); a round scores only if the whole
// pattern is right (marked 玉, gyoku). English gloss first, Japanese original beside it.
// Visuals are CSS and code-drawn SVG; sounds are found recordings (ASSETS.md).

export type Mode = 'easy' | 'normal';
export const ROUNDS_PER_GAME = 5;
const MODES: Record<Mode, { name: string; text: string }> = {
  easy: { name: 'Easy', text: 'Reopen any poem while you group them.' },
  normal: { name: 'Normal', text: 'Each poem is gone once you move on.' },
};
// Code-drawn speaker; the waves hide and a cross shows when sound is off (CSS, by aria-pressed).
const SOUND_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke-width="1.2"/><path class="wave" d="M15.5 9.2a4 4 0 0 1 0 5.6"/><path class="wave" d="M18.2 6.6a7.6 7.6 0 0 1 0 10.8"/><path class="mute" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>`;

const CREDITS = `<h2>Credits</h2>
<p class="credits-lead">A research prototype, made for a class project.</p>
<h3>Poems</h3>
<p>The 795 waka of the <i>Tale of Genji</i>, with chapter texts and notes, from <a href="https://genji-monogatari.net/html/" target="_blank" rel="noopener noreferrer">Genji Monogatari no Sekai</a>.</p>
<h3>English</h3>
<p>The English glosses of the poems and of their shared wording were drafted for this project with AI assistance and are not a published translation. No specialist has reviewed them, so the glosses, the groupings and the links between poems are all provisional.</p>
<h3>Sounds</h3>
<ul class="credit-list">
<li><span class="credit-what">Wood block</span><span><a href="https://freesound.org/s/205999/" target="_blank" rel="noopener noreferrer">Fischtrommel_<wbr>Muyu.mp3</a> by the_very_Real_Horst, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>, trimmed and level-adjusted</span></li>
<li><span class="credit-what">Paper</span><span><a href="https://freesound.org/s/181774/" target="_blank" rel="noopener noreferrer">rustling paper.wav</a> by keweldog, CC0</span></li>
<li><span class="credit-what">Singing bowls</span><span><a href="https://freesound.org/s/116315/" target="_blank" rel="noopener noreferrer">Big Singing Bowl</a> by Garuda1982 and <a href="https://freesound.org/s/365416/" target="_blank" rel="noopener noreferrer">Tibetan_<wbr>Singing_<wbr>Bowls_<wbr>Improv.wav</a> by RutgerMuller, CC0</span></li>
<li><span class="credit-what">Koto</span><span><a href="https://freesound.org/s/365215/" target="_blank" rel="noopener noreferrer">Japan_<wbr>Koto_<wbr>My_<wbr>Amateur_<wbr>Improv_<wbr>Session_<wbr>2.wav</a> by RutgerMuller, CC0</span></li>
</ul>
<p class="fine">All from Freesound.</p>
<h3>Fonts</h3>
<ul class="credit-list">
<li><span class="credit-what">English</span><span><a href="https://github.com/productiontype/Newsreader" target="_blank" rel="noopener noreferrer">Newsreader</a> by Production Type, SIL Open Font License 1.1</span></li>
<li><span class="credit-what">Japanese</span><span><a href="https://github.com/notofonts/noto-cjk" target="_blank" rel="noopener noreferrer">Noto Serif JP</a> by Google, SIL Open Font License 1.1</span></li>
</ul>
<h3>Artwork</h3>
<p>The Genji-kō patterns, smoke and seals are drawn in code.</p>`;

/** The five dye colors of the answer buttons, with a numeral mark so color is never the only cue. */
export const DYES = [
  { id: 'ai', name: 'Indigo', mark: '一' },
  { id: 'beni', name: 'Safflower', mark: '二' },
  { id: 'kuchinashi', name: 'Gardenia', mark: '三' },
  { id: 'matsuba', name: 'Pine', mark: '四' },
  { id: 'fuji', name: 'Wisteria', mark: '五' },
] as const;
// Tutorial: a fixed round with a known answer (A B C B A, the pattern 真木柱). It began as the
// project's fixture [26, 206, 638, 207, 27]. 483 replaced 638, whose "evening" echoes the
// evening-face pair, and 644 and 645 replaced 206 and 207, whose shared 心 echoes 26's 心あてに.
const TUTORIAL_IDS = [26, 644, 483, 645, 27];

const escape = (value: string | number) => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const kindLabel = { single: 'A single poem', exchange: 'A poetic exchange', chorus: 'Poems from one gathering', solo: 'Private poems' } as const;
/** "1", "1 & 2", "1, 2 & 4". */
export const listed = (items: readonly (string | number)[]) => items.length < 3 ? items.join(' & ') : `${items.slice(0, -1).join(', ')} & ${items.at(-1)}`;
/**
 * Pieces of HTML joined with a separator, each in a .keep span: a line may break between pieces
 * but never inside one, so a title or "Chapter 14" is never split across lines.
 */
const keep = (pieces: readonly string[], separator = ' ·') =>
  pieces.map((piece, i) => `<span class="keep">${piece}${i < pieces.length - 1 ? separator : ''}</span>`).join(separator.startsWith(' ') ? ' ' : '');
/** Plain text with " · " between its parts (or "・" in Japanese), kept whole part by part. */
const keepText = (text: string, separator = ' · ') => keep(text.split(separator).map(escape), separator.trimEnd());
/** A group's shared words for the reveal's line: every word on an edge among its poems, in the bucket's order. */
export const sharedWords = (bucket: Bucket, edges: readonly Edge[]) => {
  const on = new Set(edges.flatMap(edge => edge.words));
  return bucket.words.filter(word => on.has(word.ja));
};
/** The shared words to mark in one poem of a group: those it shares with another poem of the group. */
export const shownWords = (edges: readonly Edge[], poemId: number) =>
  new Set(edges.filter(edge => edge.from === poemId || edge.to === poemId).flatMap(edge => edge.words));
/** An escaped piece of highlight markup, in a <mark> when it carries one of the shown words. */
const markPiece = ({ text, words }: Piece, shown: ReadonlySet<string>) =>
  words.some(word => shown.has(word)) ? `<mark>${escape(text)}</mark>` : escape(text);
const withMarks = (marked: string, shown: ReadonlySet<string>) => pieces(marked).map(piece => markPiece(piece, shown)).join('');
const RIGHT_TO_LEFT = [4, 3, 2, 1, 0]; // display order: poem 1 on the right

/**
 * Poems placed in exactly the right group: a poem counts only if the player's group for it holds
 * the same poems as the true group (so a wrongly added poem spoils the whole group, singletons included).
 */
export function poemsInRightGroup(correct: readonly string[], submitted: readonly string[]): number {
  const members = (labels: readonly string[], i: number) => labels.flatMap((label, j) => (label === labels[i] ? [j] : [])).join();
  return correct.filter((_, i) => members(correct, i) === members(submitted, i)).length;
}

/** e.g. "2 of 5 poems are in exactly the right group." */
export function groupFeedback(right: number): string {
  return right === 5 ? 'All 5 poems are in exactly the right group.' : `${right} of 5 poems ${right === 1 ? 'is' : 'are'} in exactly the right group.`;
}

type Popup = number | 'credits' | 'seed';
type RoundRecord = { cards: Card[]; assignments: string[]; exact: boolean };

export function tutorialCards(db: Database): Card[] {
  const groupOf = new Map<number, number>();
  return TUTORIAL_IDS.map(id => {
    const bucket = db.bucketOf.get(id)!;
    const shown = TUTORIAL_IDS.filter(other => db.bucketOf.get(other) === bucket);
    if (!groupOf.has(bucket.poem_ids[0])) groupOf.set(bucket.poem_ids[0], groupOf.size);
    return { poem: db.poems.get(id)!, bucket, groupIndex: groupOf.get(bucket.poem_ids[0])!, edges: edgesAmong(bucket, shown) };
  });
}

/** Groups of positions (1–5) from color indexes; uncolored positions stand alone. */
function groupsFrom(colors: readonly (number | null)[]): number[][] {
  const groups = new Map<string, number[]>();
  colors.forEach((color, i) => {
    const key = color === null ? `empty-${i}` : `c${color}`;
    groups.set(key, [...(groups.get(key) ?? []), i + 1]);
  });
  return [...groups.values()];
}

/** A short, shareable seed such as "4f7k2q": six characters from an alphabet without look-alikes (no i, l, o, 0, 1). */
export function randomSeed(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
}

export function mountGame(root: HTMLElement, db: Database) {
  let phase: 'intro' | 'reading' | 'grouping' | 'results' | 'summary' = 'intro';
  let mode: Mode = 'normal';
  let seed = '';
  let tutorial = false;
  let round = 0;
  let cards: Card[] = [];
  let position = 0;
  let colors: (number | null)[] = Array(5).fill(null);
  let history: RoundRecord[] = [];
  let readingHeight = 0; // reserved height of the reading slip for this round (0 = not measured yet)
  let popup: Popup | null = null; // poem index for the easy-mode reread popup, the credits, or the seed form

  const assignments = () => colors.map(c => (c === null ? '' : String.fromCharCode(65 + c)));
  const complete = () => colors.every(c => c !== null);
  const score = () => history.filter(record => record.exact).length;
  const roundLabel = () => tutorial ? 'Practice' : phase === 'summary' ? 'Evening complete' : `Round ${round + 1} of ${ROUNDS_PER_GAME}`;
  const tip = (text: string) => tutorial ? `<aside class="tip"><span class="tip-mark">Practice</span> ${text}</aside>` : '';

  // Japanese in its five verse units. Split after parsing the markup: a label such as
  // なでしこ/とこなつ has a slash too, but a marked span never crosses a verse break.
  const japanese = (marked: string, shown: ReadonlySet<string>) => {
    const units = [''];
    for (const piece of pieces(marked)) {
      if (piece.words.length) units[units.length - 1] += markPiece(piece, shown);
      else piece.text.split('/').forEach((part, i) => { if (i) units.push(''); units[units.length - 1] += escape(part); });
    }
    return `<p class="ja" lang="ja">${units.map(unit => `<span>${unit}</span>`).join('')}</p>`;
  };
  // A poem's English gloss and Japanese. At the reveal, `card` marks its shared words in both languages.
  const slip = (poem: Card['poem'], extra = '', card?: Card) => {
    const gloss = db.glosses.get(poem.poem_id);
    const shown = card ? shownWords(card.edges, poem.poem_id) : new Set<string>();
    const marked = shown.size ? card!.bucket.highlights[poem.poem_id] : { ja: poem.japanese, en: gloss?.english ?? '' };
    return `<div class="slip-body">${gloss ? `<div class="en"><blockquote>${withMarks(marked.en, shown)}</blockquote></div>` : ''}${japanese(marked.ja, shown)}</div>${extra}`;
  };
  const noteFor = (poem: Card['poem']) => {
    const note = db.glosses.get(poem.poem_id)?.note;
    return note ? `<p class="gloss-note"><strong>Note:</strong> ${escape(note)}</p>` : '';
  };
  // A group's shared words on one line, each in Japanese with its provisional English beside it.
  const sharedWording = (bucket: Bucket, edges: readonly Edge[]) =>
    `<div class="hook-line"><p class="hook-label">Shared wording</p><p class="hooks">${sharedWords(bucket, edges).map((word, i, all) =>
      `<span class="keep word"><span class="hook" lang="ja">${escape(word.ja)}</span> <span class="hook-en">${escape(word.en)}</span>${i < all.length - 1 ? '<span class="sep"> ·</span>' : ''}</span>`).join(' ')}</p></div>`;
  const patternName = (p: GenjiPattern) => `<span class="pname"><span class="keep" lang="ja">${p.ja}</span> <span class="romaji keep">${escape(p.romaji)}</span></span><span class="pgloss">${keepText(`${p.english} · Chapter ${p.chapter}`)}</span>`;

  function render(focus = true) {
    popup = null; // a full render never keeps a popup; popups open on top without re-rendering
    root.innerHTML = `
      <header class="bar">
        <a class="brand" href="./" aria-label="Genji-kō home"><span lang="ja">源氏香</span><span class="brand-en">Genji-kō</span></a>
        <span class="where">${phase === 'intro' ? '' : keep([escape(roundLabel()), MODES[mode].name, ...(tutorial ? [] : [`${score()} <span lang="ja">玉</span>`])])}</span>
        <button id="sound-toggle" class="icon-button sound" type="button" aria-pressed="${soundEnabled()}" aria-label="Sound" title="${soundEnabled() ? 'Sound on' : 'Sound off'}">${SOUND_ICON}</button>
      </header>
      <main id="main" class="stage stage-${phase}" tabindex="-1">${content()}</main>
      <footer class="foot"><span>795 Waka from the Tale of Genji</span><button type="button" class="link-button" id="credits-button">Credits</button></footer>`;
    bind();
    if (phase === 'reading' && !readingHeight) measureReading();
    if (focus) root.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }

  function content(): string {
    if (phase === 'intro') return `
      <section class="title">
        <div class="smoke" aria-hidden="true"><span></span><span></span><span></span></div>
        <h1 tabindex="-1"><span class="title-ja" lang="ja">源氏香</span><span class="title-en">Genji-kō</span></h1>
        <p class="lead">In Genji-kō, guests smell five incenses and say which were the same, answering with one of fifty-two patterns named after chapters of the Tale. Tonight the incense is poetry, across five rounds.</p>
        <ol class="steps">
          <li><strong>Listen</strong> Five poems arrive one by one. Poems that belong together come from one moment in the Tale and echo each other's wording or imagery. Some stand alone.</li>
          <li><strong>Remember</strong> Each poem folds away once you move on. On Easy you can reopen them while grouping.</li>
          <li><strong>Answer</strong> Color the five poems into groups to form the pattern. Only an exact pattern earns a <span lang="ja">玉</span>.</li>
        </ol>
        <fieldset class="modes"><legend>Difficulty</legend>${(Object.keys(MODES) as Mode[]).map(m =>
          `<label class="mode${m === mode ? ' chosen' : ''}"><input type="radio" name="mode" value="${m}" ${m === mode ? 'checked' : ''}><strong>${MODES[m].name}</strong><span>${MODES[m].text}</span></label>`).join('')}</fieldset>
        <div class="actions"><button id="start-button" class="primary" type="button">Begin</button><button id="tutorial-button" class="secondary" type="button">Practice Round</button></div>
        <button type="button" class="link-button seed-link" id="seed-button">Replay a Game</button>
      </section>`;

    if (phase === 'reading') return `
      <section class="reading">
        <h1 class="sr-only" tabindex="-1">Poem ${position + 1} of 5</h1>
        <div class="reading-body"${readingHeight ? ` style="min-height:${readingHeight}px"` : ''}>${readingSlip(position, true)}</div>
        ${tray()}
        <div class="actions"><button id="next" class="primary" type="button">${position === 4 ? 'Group Poems' : 'Next Poem'}</button></div>
      </section>`;

    if (phase === 'grouping') {
      const groups = groupsFrom(colors);
      const empty = colors.flatMap((c, i) => (c === null ? [i + 1] : []));
      const pattern = complete() ? patternFor(assignments()) : null;
      return `
      <section class="grouping">
        <h1 tabindex="-1">Which poems <em>belong together?</em></h1>
        ${tip('Poems 1 and 5 both speak of the evening-face flower; poems 2 and 4 both speak of snow on the pine. Poem 3, the little cat, matches nothing. Give 1 and 5 one color, 2 and 4 another, and 3 a third: the pattern 真木柱, Makibashira.')}
        <p class="lead">Tap a poem's circle to give it a color; tap again for the next color. Poems of one color are one group. Right-click or long-press to step back.</p>
        <div class="answer-board">
          <div class="live-pattern" aria-live="polite">${patternSvg(groups, pattern ? `${pattern.ja} ${pattern.romaji}` : 'Your pattern so far', { wide: true, faint: empty })}<p class="live-name">${pattern ? patternName(pattern) : `<span class="pgloss">${empty.length === 5 ? 'Color all 5 poems.' : `Color ${empty.length} more poem${empty.length === 1 ? '' : 's'}.`}</span>`}</p></div>
          <div class="dye-row">${RIGHT_TO_LEFT.map(i => dyeButton(i)).join('')}</div>
          ${mode === 'easy' ? `<div class="reread-row">${RIGHT_TO_LEFT.map(i => `<button type="button" class="reread" data-poem="${i}">Reread ${i + 1}</button>`).join('')}</div>` : ''}
        </div>
        <div class="actions"><button id="submit-answer" class="primary" type="button" ${complete() ? '' : 'disabled'}>Submit</button></div>
      </section>`;
    }

    if (phase === 'summary') {
      const won = new Set(history.filter(r => r.exact).map(r => patternKey(patternFor(correctLabels(r.cards)))));
      const seen = new Set(history.map(r => patternKey(patternFor(correctLabels(r.cards)))));
      return `
      <section class="summary">
        <div class="record">
          <p class="record-head"><span lang="ja">香之記</span><span class="record-en">Record of the Incense</span></p>
          <h1 tabindex="-1">${score()} <span lang="ja">玉</span> <em>of ${ROUNDS_PER_GAME}</em></h1>
          <p class="lead">${score() === ROUNDS_PER_GAME ? 'Every pattern named. A perfect evening.' : score() ? 'Each <span lang="ja">玉</span> is a pattern named exactly.' : 'No <span lang="ja">玉</span> tonight. The patterns grow easier to hear with practice.'}</p>
          <ol class="record-rounds">${history.map((record, i) => {
            const actual = patternFor(correctLabels(record.cards));
            return `<li class="${record.exact ? 'won' : ''}"><span class="rno">${i + 1}</span>${patternSvg(actual.groups)}<span class="rname">${patternName(actual)}</span><span class="mark">${record.exact ? '<span class="seal small" lang="ja">玉</span>' : '—'}</span></li>`;
          }).join('')}</ol>
        </div>
        <details class="chart"><summary>All 52 Patterns</summary><p class="fine">Gold: patterns that came up tonight. Sealed <span lang="ja">玉</span>: the ones you named exactly.</p><div class="chart-grid">${PATTERNS.map(p => {
          const key = patternKey(p);
          return `<div class="chart-cell${seen.has(key) ? ' seen' : ''}${won.has(key) ? ' won' : ''}">${patternSvg(p.groups)}<span lang="ja">${p.ja}</span><span class="romaji">${escape(p.romaji)}</span><span class="chart-en">${escape(p.english)}</span></div>`;
        }).join('')}</div></details>
        <div class="actions"><button class="primary" id="new-game" type="button">New Game</button><button class="secondary" id="replay-game" type="button">Replay</button></div>
        ${seedLine()}
      </section>`;
    }

    // Results
    const result = scoreRound(cards, assignments());
    const actual = patternFor(result.correct);
    const answered = patternFor(result.submitted);
    const groupIndexes = [...new Set(cards.map(card => card.groupIndex))];
    const last = tutorial || round === ROUNDS_PER_GAME - 1;
    return `
      <section class="results ${result.exact ? 'exact' : 'miss'}">
        <h1 tabindex="-1">${result.exact ? 'The pattern is yours.' : 'Not this time.'}</h1>
        ${result.exact ? '<div class="seal stamp" lang="ja" role="img" aria-label="Gyoku: a perfect answer">玉</div>' : ''}
        ${tip(result.exact ? 'That is a <span lang="ja">玉</span>: the whole pattern right. In the real game only an exact answer counts.' : 'Only an exact pattern scores. Below you can see how close you came and how each group is linked.')}
        <div class="compare">
          <figure><figcaption>Your answer</figcaption>${patternSvg(answered.groups, `${answered.ja} ${answered.romaji}`, { wide: true, className: 'mine' })}<p>${patternName(answered)}</p></figure>
          ${result.exact ? '' : `<figure><figcaption>The incense was</figcaption>${patternSvg(actual.groups, `${actual.ja} ${actual.romaji}`, { wide: true, className: 'draw' })}<p>${patternName(actual)}</p></figure>`}
        </div>
        <div class="pairs"><p>${escape(groupFeedback(poemsInRightGroup(result.correct, result.submitted)))}</p>${result.exact ? '' : '<p class="fine">This count is only to show how close you came. It does not change your score: a <span lang="ja">玉</span> needs the exact pattern.</p>'}</div>
        <div class="groups">${groupIndexes.map(groupIndex => {
          const selected = cards.flatMap((card, index) => card.groupIndex === groupIndex ? [{ card, index }] : []);
          const { bucket, edges } = selected[0].card;
          const first = selected[0].card.poem;
          return `<article class="group-card">
            <p class="eyebrow">${selected.length === 1 ? 'On its own' : escape(kindLabel[bucket.kind])} · ${selected.length === 1 ? 'Poem' : 'Poems'} ${listed(selected.map(item => item.index + 1))}</p>
            <h2><span class="keep" lang="ja">${escape(first.chapter_title_ja)}</span> <span class="fine">${keepText(`${chapterEnglish(first.chapter_number)} · Chapter ${first.chapter_number}`)}</span></h2>
            <p class="context">${escape(bucket.context)}</p>
            ${edges.length ? sharedWording(bucket, edges) : '<p class="fine">No other poem in this round belongs with this one.</p>'}
            <div class="revealed">${selected.map(({ card, index }) => `<div class="slip small"><p class="slip-no">${index + 1}</p>${slip(card.poem, `${noteFor(card.poem)}<p class="attribution">${escape(card.poem.speaker)} · <a href="${escape(card.poem.original_page_url)}" target="_blank" rel="noopener noreferrer">Source Text</a> · Poem ${card.poem.poem_id}</p>`, card)}</div>`).join('')}</div>
          </article>`;
        }).join('')}</div>
        <details class="chart"><summary>All 52 Patterns</summary><p class="fine">Gold: the incense. Dashed: your answer.</p><div class="chart-grid">${PATTERNS.map(p => {
          const key = patternKey(p);
          const cls = key === patternKey(actual) ? ' seen' : key === patternKey(answered) ? ' guess' : '';
          return `<div class="chart-cell${cls}">${patternSvg(p.groups)}<span lang="ja">${p.ja}</span><span class="romaji">${escape(p.romaji)}</span><span class="chart-en">${escape(p.english)}</span></div>`;
        }).join('')}</div></details>
        <div class="actions">${tutorial
          ? '<button class="primary" id="start-after-tutorial" type="button">Begin Game</button>'
          : `<button class="primary" id="next-round" type="button">${last ? 'Final Record' : 'Next Round'}</button>`}</div>
        ${tutorial ? '' : seedLine()}
      </section>`;
  }

  // The game seed with a Copy button, shown the same way after each round and on the final record.
  function seedLine() {
    return `<p class="fine seed-line">Game Seed <code>${escape(seed)}</code> <button type="button" class="link-button" id="copy-seed">Copy</button></p>`;
  }

  function tray() {
    return `<ol class="tray" aria-label="Poems read">${RIGHT_TO_LEFT.map(i =>
      `<li class="${i < position ? 'done' : i === position ? 'now' : ''}"><span>${i + 1}</span></li>`).join('')}</ol>`;
  }

  function dyeButton(i: number) {
    const color = colors[i];
    const dye = color === null ? null : DYES[color];
    const label = `Poem ${i + 1}: ${dye ? dye.name : 'no color yet'}`;
    return `<div class="dye-slot"><button type="button" class="dye${dye ? ` dye-${dye.id}` : ' empty'}" data-poem="${i}" aria-label="${label}" title="${label}">${dye ? `<span lang="ja">${dye.mark}</span>` : ''}</button><span class="dye-no">${i + 1}</span></div>`;
  }

  // The tip and slip for one reading position. All five are measured off-screen at the start of
  // a round so the space below can be reserved for the tallest, keeping the controls still.
  function readingSlip(i: number, animate: boolean) {
    const tipText = i === 0 ? `Read the poem and notice its wording and imagery. ${mode === 'easy' ? 'On Easy you can reopen it while grouping.' : 'Once you continue, you will not see it again until the answer.'}` : i === 4 ? `Last poem. Next you color all five${mode === 'easy' ? '' : ' from memory'}.` : 'Does this poem echo the wording or imagery of one you have read? Some poems match nothing.';
    return `${tip(tipText)}<article class="slip${animate ? ' unfold' : ''}"><p class="slip-no">${i + 1}</p>${slip(cards[i].poem)}</article>`;
  }

  function measureReading() {
    const body = root.querySelector<HTMLElement>('.reading-body');
    if (phase !== 'reading' || !body) return;
    const probe = document.createElement('div');
    probe.className = 'reading-body reading-probe';
    probe.setAttribute('aria-hidden', 'true');
    body.parentElement!.append(probe);
    let tallest = 0;
    for (let i = 0; i < cards.length; i++) {
      probe.innerHTML = readingSlip(i, false);
      tallest = Math.max(tallest, probe.getBoundingClientRect().height);
    }
    probe.remove();
    readingHeight = Math.ceil(tallest);
    if (readingHeight) body.style.minHeight = `${readingHeight}px`;
  }

  // Popups are laid over the page as extra elements; the page underneath is left untouched,
  // so nothing behind them re-animates when they open or close.
  function openPopup(which: Popup) {
    if (popup !== null) return;
    popup = which;
    root.insertAdjacentHTML('beforeend', popupHtml(which));
    const dialog = root.querySelector<HTMLElement>('.popup')!;
    root.querySelector('#close-popup')!.addEventListener('click', closePopup);
    root.querySelector('.veil')!.addEventListener('click', closePopup);
    dialog.addEventListener('keydown', event => { if (event.key === 'Escape') closePopup(); });
    if (which === 'seed') bindSeedForm();
    else dialog.focus({ preventScroll: true });
  }

  function bindSeedForm() {
    const input = root.querySelector<HTMLInputElement>('#seed')!;
    const play = root.querySelector<HTMLButtonElement>('#play-seed')!;
    input.addEventListener('input', () => { play.disabled = !input.value.trim(); });
    root.querySelector('#seed-form')!.addEventListener('submit', event => {
      event.preventDefault();
      const typed = input.value.trim();
      if (!typed) return;
      readSettings(typed);
      startGame();
    });
    input.focus({ preventScroll: true });
  }

  function closePopup() {
    leave('.popup, .veil', () => {
      const last = popup;
      popup = null;
      root.querySelectorAll('.popup, .veil').forEach(el => el.remove());
      const opener = last === 'credits' ? '#credits-button' : last === 'seed' ? '#seed-button' : `.reread[data-poem="${last}"]`;
      root.querySelector<HTMLButtonElement>(opener)?.focus({ preventScroll: true });
    });
  }

  function popupHtml(i: Popup) {
    if (i === 'seed') return `<div class="veil"></div><div class="popup slip seed-popup" role="dialog" aria-modal="true" aria-labelledby="seed-title" tabindex="-1">
      <h2 id="seed-title">Replay a Game</h2>
      <p>Every game has a seed, shown after each round and on the final record. Enter one to play the same five rounds again, on either difficulty.</p>
      <form id="seed-form" autocomplete="off"><label for="seed" class="sr-only">Game seed</label><input id="seed" maxlength="100" placeholder="e.g. 4f7k2q" spellcheck="false" autocapitalize="off">
      <div class="actions"><button type="button" class="secondary" id="close-popup">Cancel</button><button type="submit" class="primary" id="play-seed" disabled>Play</button></div></form></div>`;
    if (i === 'credits') return `<div class="veil"></div><div class="popup slip credits" role="dialog" aria-modal="true" aria-label="Credits" tabindex="-1">${CREDITS}<div class="actions"><button type="button" class="secondary" id="close-popup">Close</button></div></div>`;
    return `<div class="veil"></div><div class="popup slip" role="dialog" aria-modal="true" aria-label="Poem ${i + 1}" tabindex="-1"><p class="slip-no">${i + 1}</p>${slip(cards[i].poem)}<div class="actions"><button type="button" class="secondary" id="close-popup">Close</button></div></div>`;
  }

  // Each round's generator seed is the game seed plus its number, e.g. "4f7k2q#3".
  const roundSeed = (index: number) => `${seed}#${index + 1}`;

  // Play a short exit animation on the matched elements, then continue. Skipped where motion
  // is reduced or unsupported, so the change is immediate there (and in tests).
  let leaving = false;
  function leave(selector: string, then: () => void) {
    const els = [...root.querySelectorAll<HTMLElement>(selector)];
    const motion = typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!motion || els.length === 0) { then(); return; }
    if (leaving) return;
    leaving = true;
    els.forEach(el => el.classList.add('leaving'));
    window.setTimeout(() => { leaving = false; then(); }, 220);
  }

  function go(next: typeof phase) {
    phase = next;
    popup = null;
    render();
    window.scrollTo?.(0, 0);
  }

  function startRound() {
    cards = tutorial ? tutorialCards(db) : generateRound(db, roundSeed(round));
    colors = Array(5).fill(null);
    position = 0;
    readingHeight = 0;
    play('begin');
    go('reading');
  }

  function startGame() {
    tutorial = false;
    round = 0;
    history = [];
    startRound();
  }

  function readSettings(typedSeed = '') {
    seed = typedSeed || randomSeed();
    mode = (root.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value as Mode) ?? 'normal';
  }

  function cycle(i: number, step: 1 | -1) {
    const current = colors[i];
    colors[i] = current === null ? (step === 1 ? 0 : DYES.length - 1) : (current + step + DYES.length) % DYES.length;
    const joined = colors.some((c, j) => j !== i && c === colors[i]);
    play(joined ? 'pluck' : 'click');
    render(false);
    root.querySelector<HTMLButtonElement>(`.dye[data-poem="${i}"]`)?.focus();
  }

  function bind() {
    root.querySelector('#sound-toggle')?.addEventListener('click', () => {
      setSoundEnabled(!soundEnabled());
      const button = root.querySelector<HTMLButtonElement>('#sound-toggle')!;
      button.title = soundEnabled() ? 'Sound on' : 'Sound off';
      button.setAttribute('aria-pressed', String(soundEnabled()));
      play('click');
    });
    root.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach(input => input.addEventListener('change', () => {
      root.querySelectorAll('.mode').forEach(label => label.classList.toggle('chosen', label.contains(input) && input.checked));
    }));
    root.querySelector('#start-button')?.addEventListener('click', () => { readSettings(); startGame(); });
    root.querySelector('#tutorial-button')?.addEventListener('click', () => { readSettings(); tutorial = true; startRound(); });
    root.querySelector('#next')?.addEventListener('click', () => {
      if (leaving) return; // mid-animation: this press does not advance, so it makes no sound
      play('paper');
      leave('.stage-reading .slip', () => { if (position < 4) { position++; go('reading'); } else go('grouping'); });
    });
    root.querySelectorAll<HTMLButtonElement>('.dye').forEach(button => {
      const i = Number(button.dataset.poem);
      let longPress = false;
      let timer: number | undefined;
      button.addEventListener('click', () => { if (longPress) { longPress = false; return; } cycle(i, 1); });
      button.addEventListener('contextmenu', event => { event.preventDefault(); if (!longPress) cycle(i, -1); });
      button.addEventListener('touchstart', () => { timer = window.setTimeout(() => { longPress = true; cycle(i, -1); }, 550); }, { passive: true });
      button.addEventListener('touchend', () => clearTimeout(timer));
      button.addEventListener('keydown', event => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); cycle(i, event.key === 'ArrowUp' ? 1 : -1); }
      });
    });
    root.querySelectorAll<HTMLButtonElement>('.reread').forEach(button => button.addEventListener('click', () => {
      play('paper');
      openPopup(Number(button.dataset.poem));
    }));
    root.querySelector('#credits-button')?.addEventListener('click', () => openPopup('credits'));
    root.querySelector('#submit-answer')?.addEventListener('click', () => {
      if (!complete()) return;
      const exact = scoreRound(cards, assignments()).exact;
      if (!tutorial) history.push({ cards, assignments: assignments(), exact });
      play(exact ? 'gyoku' : 'pluck');
      go('results');
    });
    root.querySelector('#start-after-tutorial')?.addEventListener('click', startGame);
    root.querySelector('#next-round')?.addEventListener('click', () => {
      if (round < ROUNDS_PER_GAME - 1) { round++; startRound(); return; }
      play('begin');
      go('summary');
    });
    root.querySelector('#replay-game')?.addEventListener('click', startGame);
    root.querySelector('#new-game')?.addEventListener('click', () => go('intro'));
    root.querySelector('#seed-button')?.addEventListener('click', () => openPopup('seed'));
    root.querySelector('#copy-seed')?.addEventListener('click', () => {
      const copy = root.querySelector<HTMLButtonElement>('#copy-seed')!;
      void navigator.clipboard?.writeText(seed).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy failed'; });
    });
  }

  preloadSound();
  root.addEventListener('pointerdown', warmUpSound, { once: true });
  root.addEventListener('keydown', warmUpSound, { once: true });
  window.addEventListener('resize', () => { readingHeight = 0; measureReading(); });
  void document.fonts?.ready.then(() => { readingHeight = 0; measureReading(); });
  render(false);
}
