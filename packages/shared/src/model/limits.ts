import { phrase } from '../language/speech.ts';
/**
 * The most in one base. Whatever changes its structure works out the plan of all its fields again, and nobody else gets an answer meanwhile.
 * `computed`: fields that are worked out, which take most of that time.
 */
export const BASE_LIMITS = { fields: 20_000, computed: 5000 } as const;
export const TOO_MANY_FIELDS = phrase('A base takes 20,000 fields, of them 5,000 that are worked out, such as formulas and lookups');
