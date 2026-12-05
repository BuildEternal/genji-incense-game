# Linked buckets: how the full poem database decides groups

`genji_buckets.json` groups all 795 waka in `genji_poems.json` into 428
buckets. It was migrated once from the earlier v2 `exchanges` file and is now
the source of truth: edit it directly.

## The ideas

- **Bucket:** poems that must never be shown as *different* groups in one
  round, because a skilled player could fairly put them together.
- **Shared word:** wording that poems of a bucket share, listed once per bucket
  with a Japanese label and one English rendering (for example `霧` = `mist`).
- **Edge:** an earlier poem whose wording a later poem takes up, with the shared
  words they have in common. Edges always point forward in story order.
- **Group:** a run of poems in story order, each joined to the next by an edge:
  one thread of the conversation. In CH39-01, 526 → 530 → 531 is a group (mist,
  then dew), but 194, 196 and 197 are not, because 196 and 197 each answer 194
  without sharing wording with each other.
- **Highlights:** each poem on an edge has its Japanese and its English gloss
  stored once more with every shared word marked in place.

Two poems in the same bucket with no run of edges between them are never shown
as one group. Either can still appear alone, and a poem with no edge at all can
only appear alone. A test for any edge: *can I point to a word both poems use?*
If yes, it is an edge. If not, leave the poems unjoined.

## Round rules (for the generator)

For any two poems shown in one round:

1. Joined by a run of edges: they may be shown as one group.
2. Same bucket, not in one group: never in the same round.
3. Echo check: if a poem repeats a shared word on the edges of a group shown in the round, it is never shown alongside that group. This is checked in Japanese and in English (see below).
4. Same chapter: never in the same round unless they are in one group. This applies in every game mode. (A former Hard mode dropped it; it was removed on 2026-11-29 because only about 10% of its rounds differed from Normal, and players cannot see chapters during play. `generateRound` keeps a `sameChapterRule: false` option.)
5. Stock imagery: two poems from different groups never share two or more stock images (flowers, spring, dew, sleeves and so on, read from the English glosses; `stockImages` in `src/normalize.ts`). One shared image is allowed: these images are everywhere in the Tale, and the round's real groups are protected by rule 3.
6. Otherwise: free.

Across a game, each round leaves out the buckets of the game's earlier rounds
(`generateGameRound`), so no poem or scene comes up twice. The only exception is
a group size that no unused bucket can supply, such as a run of five: every run
of five comes from CH44-04.

Rule 3 applies to every shared word on an edge among a shown group's poems,
including common words such as 月 in a moon-viewing chorus, and including an
edge that the run skips over (556 → 558 when 556, 557 and 558 are shown).

`src/round.ts` implements these rules. Each round's shape comes from the real
Genji-kō draw (`src/genjiko.ts`): any of the 52 patterns, with its real odds.
With the current data there are 360 pairs, 78 runs of three, 24 of four and 6 of
five (20 of the threes, 15 of the fours and all the fives come from the CH44-04
cherry-blossom contest). The generator draws a bucket first and then one of its
runs, so a bucket with many runs is not drawn more often than one with a single
run.

**The echo check** looks for each edge's shared words in the other poems of the
round:

- **Japanese:** each word's label (`hookTokens` in `src/normalize.ts`) and the
  forms both poems mark, as normalized kana. Label tokens shorter than 2
  characters and marked forms shorter than 3 are dropped. It errs on the strict
  side: a short word such as なみ also matches inside なみた, so some fair rounds
  are rejected, but no unfair round gets through on that account.
- **English:** the content words (no stopwords, nothing under 3 letters, plurals
  stripped) that both poems' marked English shares, or all of them when the two
  renderings share none (for example `jeweled seaweed` and `driftweed`).

## Fields

| Field | Meaning |
| --- | --- |
| `bucket_id` | Stable ID from v2 (`CH13-06b` is new, from a split) |
| `kind` | `single`, `exchange` (sent/answered), `chorus` (several voices, one occasion), `solo` (one person's private poems) |
| `poem_ids` | Poems in the bucket, in story order |
| `context` | One line on what happens in the story |
| `words` | `{ja, en}`: each shared word once, its Japanese label and its one English rendering, shown at the reveal |
| `edges` | `{from, to, words}`: `from` comes before `to` in `poem_ids`; `words` are labels from `words` |
| `highlights` | `{poem_id: {ja, en}}` for exactly the poems on an edge: the poem's Japanese and its English gloss with each shared word marked |
| `split_from` / `merged_from` | Membership changes from the v2 buckets |

## Highlights

A highlight is `[text]{word}`, where `word` is a label from the bucket's `words`:

```
"526": {
  "ja": "[山]{山}さとの/あはれをそふる/ゆふ[きり]{霧}に/[たち]{たつ}いてん[空]{空}も/なき心ちして",
  "en": "In the evening [mist]{霧} that deepens the sadness of this [mountain]{山} village, I feel I have no [sky]{空} to [set out]{たつ} into."
}
```

- Removing the markup gives back the poem's Japanese and its gloss exactly.
- Every word of a poem's edges is marked in both its Japanese and its English,
  and nothing else is marked.
- A Japanese highlight never crosses a `/` verse break.
- Only the characters that carry the shared word are marked, not the rest of a
  compound: `[山]{山}さと`, `ゆふ[きり]{霧}`, `jeweled [seaweed]{藻}`. Two words in
  one compound are marked separately: `[山]{山}[さくら]{桜}`.
- Three kinds stay marked whole: an alternate name or pun
  (`[とこなつ]{なでしこ/とこなつ}`, `[あふさか]{あふ}`); a compound that both poems
  share; and English that cannot be split (`[snowbound]{雪}`, `[driftweed]{藻}`).
- Auxiliaries stay outside the mark: `[かはら]ぬ`, `[はれ]ぬ`.
- An iteration mark is marked when it stands for the word: `秋の[ゝ]{野}の`.
- Characters that carry two words list both:
  `[ぬれ]{ぬる|ぬれ衣}[きぬ]{ぬれ衣}`.

In play, a group's poems come up in story order (an earlier poem never follows
the poem that answers it). At the reveal, one line lists every word on an edge among them, and each poem marks
the words it shares with another poem of the group. A poem shown alone marks
nothing. `src/buckets.ts` checks all of the
above when the data loads, so a broken highlight stops the game from starting.

## What counts as shared wording

Agreed with the owner for the 2026-12-04 review, and applied to every bucket:

- **Shared:** the same word, including inflections and compounds; forms of one
  root (あらたむ/あたらし, うつす/うつる, かふ/かはる, くたす/くつ, ちる/ちらす,
  ふる as 経る/古る); alternate names for one thing (なでしこ/とこなつ,
  住吉/住の江, しでのたをさ/ほととぎす); a deliberate pun (いる/いるさ, あふ/あふさか,
  わくらば/わくら, 青葉/青羽, まつ, かり, しか, こと); a shared element of two place
  names or compounds, labelled and marked by that element alone (河, 浦, 崎,
  橋, 藻, 垣).
- **Not shared:** different words with similar meanings (むかし/いにしへ,
  露/涙), a general term and a specific one, the same kana as a different word
  (しほ as tide and as brine), and a setting alone (two poems that both mention
  Ise). Generic verbs such as みる or おもふ do not make an edge unless the
  wording is clearly parallel.
- **One basic word is not enough for a new edge.** Two poems are not joined by a
  single common word such as 世, 心, 花, 露 or 秋 alone, even when the reply plays
  on it: a player could not fairly be expected to pair them on it, and every
  such word makes the echo check reject more rounds. When in doubt, leave two
  poems unjoined: poems in one bucket with no edge between them never share a
  round. A common word may still be added to an edge that other words already
  justify; that only makes the echo check stricter, at some cost in variety.
  The older single-word edges were checked against this rule the same day.
  Most keep a word both poems are built on (smoke, geese, cuckoo, the cherry
  contest's flowers); four whose word was only incidental were removed
  (49–50 and 786–787 山, 294–295 里, 767–793 涙).
- **Labels:** a label with two forms joined by `/` names both spellings of one
  word. The English rendering notes a pun in parentheses, e.g. `pine (also
  "first")`. One bucket renders a word one way; another bucket may render the
  same label differently when the poems use it differently (`あま` as fisher or
  nun).

## Changes from v2 (2026-11-28 review)

- Split CH13-06 into CH13-06 [224, 225] and CH13-06b [226, 227]: distinct hooks.
- Merged CH46-10 into CH46-07: snow and the absent father recur across both pairs.
- Merged CH32-03 into CH32-02, adding link 431–435 (色も香もうつる / 花の香をうつし).

## Review status

Links and hooks were drafted pair by pair from the Japanese text on 2026-11-28 and
agreed with the owner. On 2026-12-04 they were replaced by shared words, edges and
highlights (version 4.0.0): every bucket was reviewed again under the rules
above, weak links were dropped (for example 195 with 197, which shared only a
setting and a same-kana word), and three pairs lost their only edge (CH13-09,
CH34-12, CH48-04), so those poems now appear only alone. A second pass the same
day read every bucket and gloss again by hand. It added 23 shared words that existing edges had missed (140 and 141 are both wet by the 浪
of the eighty shallows), corrected marks, and revised 33 glosses, two of which
said the opposite of the Japanese (403 数ならば, 563 秋果てぬ). 心 was added to
206 → 207 afterwards, and the practice round moved to 644 and 645 so that 26
(心あてに) never sits beside it. That pass also added edges that rested on one
basic word; under the rule above they were removed again (28–29, 52–53, 358–361,
441–442, 442–443 花; 47–48 露; 463–464 世; 562–563, 668–670, 670–672 秋;
644–650, 645–650 雪; 737–738 涙), leaving 178–179 (かなし, 世). Thirteen
borderline cases were reviewed with the owner: 上 was added to 556 → 558, whose
草葉の上 answers 萩の上露; 148–149, 316–317, 759–760, 763–765, 592–593, 283–284,
475–477, 433–434 and 126–127 stay unjoined; and 336–337 (まつ), 152–153 (かく) and
26–27 (花) keep their current words, because those words would cost the echo
check too many rounds. To join two poems later, add the shared words, an edge, and both poems' highlights.

## English glosses (`genji_glosses.json`)

- One provisional English gloss per poem (795), keyed by `poem_id`, with an optional
  `note` explaining a pun or allusion English cannot carry. Notes are shown only
  after the answer, so they never act as hints.
- Glosses for 30 poems were carried over verbatim from the earlier 15-exchange pilot.
- Where two poems share a word, both glosses try to render it the same way, so an
  English reader can hear the echo, but never at the cost of accuracy. The
  2026-12-04 review corrected glosses that had stretched to make an echo (for
  example 195's "brine-wet beach", now "low-tide flats") and glosses that left out
  a word the Japanese has. Each English highlight must stay inside the gloss as
  written: editing a gloss means editing that poem's `en` highlight to match, and
  the game will not start until they agree.
- Not reviewed by a specialist. Corrections are welcome and need only an edit to
  this file.
