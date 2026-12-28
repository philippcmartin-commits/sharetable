import { expect, it } from 'vitest';
import { spoken, toldLeft } from '@sharetable/shared';
import { Leftovers } from '../../src/data/moving/parcel/left.ts';
import { inLanguage } from '../../src/language/inLanguage.ts';
import { sentences } from '../../src/language/said.ts';
import { openNow } from '../../src/moving/airtable/automations/names.ts';
import { translate } from '../../src/moving/airtable/formulas/translate.ts';
import { originOf } from '../../src/moving/baserow/server.ts';

it('tells in a report whatever is made of several texts in the language of the reader, and keeps names', () => {
  const left = new Leftovers();
  left.add({ where: 'Orders / Total', what: 'automation', how: 'changed', why: sentences(openNow('table|setting', 'The table isn’t there'), 'It was broken there already') });
  const [entry] = left.entries;
  expect(entry?.why).toBe('The setting “table” is open now. The table isn’t there. It was broken there already');
  expect(inLanguage('de', () => toldLeft(entry!))).toMatchObject({ where: 'Orders / Total', why: 'Die Einstellung „Tabelle“ ist jetzt offen. Die Tabelle ist nicht da. Es war dort schon kaputt' });
});
it('says in every language why a formula stays behind', () => {
  const answer = translate('MAGIC(1)', { fieldKind: () => undefined, isRollup: false });
  const why = 'refused' in answer ? answer.refused : '';
  expect([spoken(why), inLanguage('de', () => spoken(why)), inLanguage('fr', () => spoken(why))]).toEqual(['There is no function MAGIC here', 'Eine Funktion MAGIC gibt es hier nicht', 'Il n’y a pas de fonction MAGIC ici']);
});
it('keeps the message of an error in English for the log', () => {
  expect(() => inLanguage('de', () => originOf('ftp://nowhere'))).toThrow('This is not the address of a server');
});
