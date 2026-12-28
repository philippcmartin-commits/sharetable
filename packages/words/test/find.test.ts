import { describe, expect, it } from 'vitest';
import { textsIn } from '../../../tools/texts/find.ts';

const look = (source: string, isLate = false) => textsIn('a.tsx', source, { isLate, keepsMessages: true });
const texts = (source: string): string[] => look(source).found.map(({ text, one }) => (one === null ? text : `${one} / ${text}`));
const problems = (source: string, isLate = false): string[] => look(source, isLate).problems.map(({ line, what }) => `${line} ${what.split(/[,.:] /)[0]}`);

describe('a text that goes through t', () => {
  it('is found with everything it can be', () => {
    expect(texts("t('Save'); t(isNew ? 'Make it' : 'Change it'); phrase('Of {name}', { name }); t(`In a template`);")).toEqual(['Save', 'Make it', 'Change it', 'Of {name}', 'In a template']);
    expect(texts("tCount(n, '{count} record', '{count} records'); phraseCount(n, 'One of {name}', '{count} of {name}', { name });")).toEqual(['{count} record / {count} records', 'One of {name} / {count} of {name}']);
    expect(texts('<Say text="Ask {who} or <help>read</help>" who={<b>x</b>} help={(words) => <a>{words}</a>} />')).toEqual(['Ask {who} or <help>read</help>']);
    expect(texts("new AppError('conflict', 'It is gone'); new AppError('tooLarge', phrase('At most {max}', { max })); new AppError('conflict', found ?? 'Not valid'); z.string({ message: 'Write a name' });")).toEqual(['It is gone', 'At most {max}', 'Not valid', 'Write a name']);
  });
  it('has to stand there itself', () => {
    expect(problems('t(name); t(`Of ${name}`); <Say text={name} />;')).toHaveLength(3);
    expect(problems("new AppError('conflict', `At most ${max} files`);")).toHaveLength(1);
    expect(problems("new AppError('conflict', message); spoken(LABELS[one]);")).toEqual([]);
  });
  it('can have words in it that something is made of', () => { expect(problems('<Say text="Of <b>{name}</b>" name={name} b={(words) => <b>{words}</b>} />')).toEqual([]); });
  it('is also found in an error', () => { expect(texts("throw new Error(t('This is no table.'));")).toEqual(['This is no table.']); });
  it('gets each value that it has a place for, and no other', () => {
    expect(problems("t('Of {name}', { nme });")).toEqual(['1 “Of {name}” has no value for name', '1 “Of {name}” has no place for nme']);
    expect(problems("t('Of {name}', values); t('Write {Name}'); t('Of {a}', { ...all }); tCount(n, 'One', '{count} of {a}', { a });")).toEqual([]);
    expect(problems('<Say text="Ask {who}" whom={1} />')).toEqual(['1 “Ask {who}” has no value for who', '1 “Ask {who}” has no place for whom']);
  });
  it('is no use at the top of a file that is loaded before anybody has a language', () => {
    expect([problems("const A = t('Save');", true).length, problems("const A = () => t('Save');", true).length, problems("const A = phrase('Save', {});", true).length, problems("const A = t('Save');").length]).toEqual([1, 0, 0, 0]);
  });
});

describe('a text that does not', () => {
  it.each([
    '<p>Save</p>', '<p>Of {name}</p>', "<p>{isNew ? 'new' : 'old'}</p>", '<Field label="name" />', '<Field label={isNew ? "one" : "two"} />', '<Field note="Not a number" />', "const A = { a: 'Save changes' };", "show('Save');",
    'const a = `${count} records`;', 'const a = `${one} and ${two}`;', "const a = 'it is gone for good';", "const a = 'A form';", "const a = 'the order';", "const a = { label: 'Delete' };", "throw new ApiError('offline', 'The server is gone');",
  ])('is found: %s', (source) => { expect(problems(source)).not.toEqual([]); });
  it.each([
    '<p className="old">{name}</p>', '<code>Save this</code>', "if (event.key === 'Enter') go();", "const a = 'ArrowDown';", "import a from './Save.tsx';", "throw new Error('Nobody reads this one');", "type A = 'Save' | 'Go';",
    "sql.all('SELECT name FROM tables WHERE id = ?');", 'const a = `${base}/${id}`;', "'Temporal' in globalThis;", "switch (a) { case 'Save': go(); }", "const a = 'Berlin'; // no text", "// A name: no text\nconst a = 'Berlin';", '<p>·</p>', "const a = 'readOnly';", "const a = 'App.tsx';", "const a = 'IF(condition, then, else)';", "const a = { key: 'Delete' };",
  ])('is left alone: %s', (source) => { expect(problems(source)).toEqual([]); });
  it('says where it stands', () => { expect(problems("const a = 1;\n\n<p>\n  Save it\n</p>;")).toEqual(['4 “Save it” is not translated']); });
});
