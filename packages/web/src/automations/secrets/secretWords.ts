import { SECRET_LENGTH, SECRET_NAME, t, tCount } from '@sharetable/shared';
import type { SecretSummary, SecretUse } from '@sharetable/shared';
import { quotedList } from '../../parts/quoted.ts';

/** Why a new secret can't have this name. null: it can. */
export function secretNameProblem(name: string, taken: readonly string[]): string | null {
  if (name === '') return t('Give it a name.');
  if (!SECRET_NAME.test(name)) return t('A name has only letters from A to Z, digits and _, and no digit at the beginning.');
  if (name.length > SECRET_LENGTH.name) return t('A name has at most {number} characters.', { number: SECRET_LENGTH.name });
  const same = taken.find((one) => one.toLowerCase() === name.toLowerCase());
  return same === undefined ? null : t('There is already a secret "{name}". Capital letters make no difference here.', { name: same });
}
/** Never says anything about the value but its length. */
export function secretValueProblem(value: string): string | null {
  if (value === '') return t('Enter the value.');
  const { shortest, longest } = SECRET_LENGTH;
  if (value.length < shortest) return t('A secret has at least {number} characters. A shorter one could not be hidden in the console.', { number: shortest });
  return value.length > longest ? t('A secret has at most {number} characters.', { number: longest }) : null;
}
/** A line break at the end is only there from copying. */
export const hasSeveralLines = (text: string): boolean => /[\r\n]/.test(text.trim());

/** The names are there if this person may know them. */
type Used = Pick<SecretSummary, 'uses' | 'usedBy'>;
const namesOf = (uses: readonly Pick<SecretUse, 'name'>[]): string => quotedList(uses.map(({ name }) => name));
export function usedText({ uses, usedBy }: Used): string {
  if (uses === 0) return t('Not used by any automation');
  return usedBy.length > 0 ? t('Used by {names}', { names: namesOf(usedBy) }) : tCount(uses, 'Used by one automation', 'Used by {count} automations');
}
export function deleteText({ uses, usedBy }: Used): string {
  const names = namesOf(usedBy);
  const what = uses === 0 ? t('No automation uses it.')
    : names === '' ? tCount(uses, 'It is used by one automation. The script there stops working.', 'It is used by {count} automations. The scripts there stop working.')
      : uses === 1 ? t('It is used by {names}. The script there stops working.', { names }) : t('It is used by {names}. The scripts there stop working.', { names });
  return `${what} ${t('The value is gone for good, and nobody can bring it back.')}`;
}
export function allowText(uses: readonly Pick<SecretUse, 'name'>[]): string {
  const names = namesOf(uses);
  return uses.length === 1 ? t('The script in {names} can use it then, and could send it somewhere. Look at the code first if somebody else wrote it.', { names })
    : t('The scripts in {names} can use it then, and could send it somewhere. Look at the code first if somebody else wrote it.', { names });
}
export const stopText = ({ name }: Pick<SecretUse, 'name'>): string =>
  t('The script in "{name}" doesn\'t get it any more and fails, also in the version that runs. Somebody who may use the secret can allow it again.', { name });
