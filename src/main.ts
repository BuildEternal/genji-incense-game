import rawBuckets from '../data/genji_buckets.json';
import rawGlosses from '../data/genji_glosses.json';
import poemsJsonl from '../data/genji_poems_v2.jsonl?raw';
import { parseDatabase } from './buckets';
import { mountGame } from './app';

// The full 795-poem collection: English glosses with the Japanese originals.
const root = document.querySelector<HTMLDivElement>('#app')!;
try {
  mountGame(root, parseDatabase(poemsJsonl, rawBuckets, rawGlosses));
} catch (error) {
  console.error(error);
  root.innerHTML = '<main><h1>Unable to load the poetry collection</h1><p>The collection failed validation. Please report this error before continuing.</p></main>';
}
