# Linked buckets: how the full poem database decides groups

`genji_buckets.json` groups all 795 waka in `genji_poems_v2.jsonl` into 428
buckets. It was migrated once from the earlier v2 `exchanges` file and is now
the source of truth: edit it directly.

## The three ideas

- **Bucket:** poems that must never be shown as *different* groups in one
  round, because a skilled player could fairly put them together.
- **Link:** a pair of poems in a bucket that may be shown *together* as a group.
- **Hook:** the shared wording that justifies a link, in the original Japanese
  (for example `竹河・ふし`). It is also the reveal's one-line explanation, and the
  generator can use it to reject rounds where another poem repeats it.

Two poems in the same bucket without a link are never shown in the same round.
Either can still appear alone. A test for any pair: *can I point to a word they
share?* If yes, it is a link. If not, leave it unlinked.

## Round rules (for the generator)

For any two poems shown in one round:

1. Linked: they may be shown as one group.
2. Same bucket, not linked: never in the same round.
3. Echo check: if a poem repeats a hook word of a group shown in the round, it is never shown alongside that group. This is checked in Japanese (`hook`) and in English (`hook_en`).
4. Same chapter: never in the same round unless they are a linked group. This applies in every game mode. (A former Hard mode dropped it; it was removed on 2026-11-29 because only about 10% of its rounds differed from Normal, and players cannot see chapters during play. `generateRound` keeps a `sameChapterRule: false` option.)
5. Otherwise: free.

Rule 3 applies to every hook of every group actually shown, including common words such as 月 in a moon-viewing chorus. A pair that is not linked is never shown, so it never triggers the check.

`src/round.ts` implements these rules. Each round's shape comes from the real
Genji-kō draw (`src/genjiko.ts`): any of the 52 patterns, with its real odds. A group of
3–5 poems must be connected through its links (for 3 poems: at least two of three pairs).
The echo check matches hook words against normalized kana. It errs on the strict
side: a short hook such as なみ also matches inside なみた, so some fair rounds
are rejected, but no unfair round gets through on that account.

## Fields

| Field | Meaning |
| --- | --- |
| `bucket_id` | Stable ID from v2 (`CH13-06b` is new, from a split) |
| `kind` | `single`, `exchange` (sent/answered), `chorus` (several voices, one occasion), `solo` (one person's private poems) |
| `poem_ids` | Poems in the bucket, in narrative order |
| `context` | One line on what happens in the story |
| `links` | `{poems: [a, b], hook, hook_gloss, hook_en, marks}` pairs that may be shown together; `hook_gloss` is the hook in English for the reveal; `hook_en` is the shared English wording for the echo check; `marks` are the hook's words in each poem, marked at the reveal |
| `split_from` / `merged_from` | Membership changes from the v2 buckets |

## Changes from v2 (2026-11-28 review)

- Split CH13-06 into CH13-06 [224, 225] and CH13-06b [226, 227]: distinct hooks.
- Merged CH46-10 into CH46-07: snow and the absent father recur across both pairs.
- Merged CH32-03 into CH32-02, adding link 431–435 (色も香もうつる / 花の香をうつし).

## Review status

Links and hooks were drafted pair by pair from the Japanese text on 2026-11-28 and
agreed with the owner. Pairs judged weak or without a hook were left unlinked; to
promote one later, add a link with its hook here. A link is only fair in English if
the gloss renders the hook with the same word in both poems (see `hook_en` below).

## English glosses (`genji_glosses.json`)

- One provisional English gloss per poem (795), keyed by `poem_id`, with an optional
  `note` explaining a pun or allusion English cannot carry. Notes are shown only
  after the answer, so they never act as hints.
- Glosses for 30 poems were carried over verbatim from the earlier 15-exchange pilot.
- Where two linked poems share a hook, both glosses try to use the same English
  word for it, so an English reader can hear the echo. A word-overlap check over
  all links was run on 2026-11-28; the 30 carried-over glosses were left as written.
- **English echo check:** each link also has `hook_en`, the content words both
  linked glosses share (filled by `scripts/derive_hook_en.py`, using
  `scripts/english_stopwords.txt` and a light plural strip; three links were set by
  hand). When glosses are loaded, rule 3 also checks that no poem outside a group
  uses one of that group's `hook_en` words in its English. Re-running the script
  only fills links that have no `hook_en` yet, so hand edits are kept. If you edit
  a gloss, delete that link's `hook_en` and re-run.
- **Hook glosses:** each link also has `hook_gloss`, a short provisional English
  rendering of its Japanese `hook`, shown beside it in the reveal so players who read
  no Japanese can see what links the poems. It keeps the hook's structure (`・` becomes
  `·`, alternatives stay `/`) and notes a pun in parentheses, e.g. `松/待つ・しるし・宿`
  → `pine / to wait · sign · house`. A hook that recurs across links is rendered the
  same way each time (a test checks this). Written by hand on 2026-11-29 from the
  Japanese and both linked glosses; unlike `hook_en` it is display text only and plays
  no part in round generation.
- **Hook marks:** each link also has `marks`, keyed by poem id, with the words of
  the hook as each poem actually has them: `ja` as written in the Japanese (every
  occurrence is marked, so a mark must be specific enough to occur only where it is
  meant), and `en` as whole words or phrases of the poem's gloss. The reveal marks
  these words, combining the marks of every link shown in a group. A hook is a label
  for the pair, not text both poems contain, so a poem's marks may use other words:
  `住吉` can be `すみのえ`, `塩焼く煙` can be `たくも`, and one side of an A/B hook
  appears in only one poem. English is marked only where the gloss renders something
  present in that poem's Japanese. Drafted by a matcher and then reviewed by hand,
  link by link, on 2026-11-29. Tests check that every mark is found in its poem,
  that every linked poem has at least one Japanese mark, and that a mark found more
  than once in its poem is on a short list of repeats checked by hand (おやのおや). Display only: the echo
  check does not use them.
- Not reviewed by a specialist. Corrections are welcome and need only an edit to
  this file.
