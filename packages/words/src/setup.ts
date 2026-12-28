// Written by `node tools/build/words.ts`.
import type { Words } from '@sharetable/shared';
import de_setupGuide from '../de/setup/guide.json' with { type: 'json' };
import fr_setupGuide from '../fr/setup/guide.json' with { type: 'json' };

const de: Words = {
  ...de_setupGuide,
};
const fr: Words = {
  ...fr_setupGuide,
};
export const WORDS = { de, fr };
