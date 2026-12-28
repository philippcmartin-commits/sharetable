import { describe, expect, it } from 'vitest';
import { writeOffer } from '../../../src/automations/script/code/writing.ts';
import { CLIENT_FIELDS, PROJECT_FIELDS, WRITABLE, offer, offered } from './world.ts';

const TABLE = 'const projects = base.getTable(\'Projects\');\n';
const QUERY = `${TABLE}const query = await projects.selectRecordsAsync({ fields: ['Title'] });\n`;
const EVERY_FIELD = [...PROJECT_FIELDS, ...CLIENT_FIELDS];

describe('names of tables, fields and views', () => {
  it.each([
    ['base.getTable(\'|\')', ['Projects', 'Clients']],
    ['base.getTable("Pro|")', ['Projects', 'Clients']],
    ['base.getTable(`|`)', ['Projects', 'Clients']],
    ['const t = base.getTable(\'|', ['Projects', 'Clients']],
    [`${TABLE}projects.getField('|')`, PROJECT_FIELDS],
    [`${TABLE}projects.getView('|')`, ['Open ones', 'Everything']],
    [`${TABLE}projects.selectRecordsAsync({ fields: ['Title', '|'] })`, PROJECT_FIELDS],
    [`${TABLE}projects.selectRecordsAsync({ fields: ['|`, PROJECT_FIELDS],
    [`${TABLE}projects.selectRecordsAsync({ sorts: [{ field: '|' }] })`, PROJECT_FIELDS],
    [`${TABLE}projects.selectRecordAsync(id, { fields: ['|'] })`, PROJECT_FIELDS],
    [`${TABLE}projects.getView('Open ones').selectRecordsAsync({ fields: ['|'] })`, PROJECT_FIELDS],
    ['base.getTable(\'tblClients\').getField(\'|\')', CLIENT_FIELDS],
    ['const NAME = \'Clients\'; base.getTable(NAME).getField(\'|\')', CLIENT_FIELDS],
    ['const PLACES = { who: \'Clients\' }; base.getTable(PLACES.who).getField(\'|\')', CLIENT_FIELDS],
  ])('%s', (code, names) => { expect(offered(code)).toEqual(names); });
  it('of every table where it isn\'t clear which one, with the name of the table beside each', () => {
    expect(offered('base.getTable(somewhere).getField(\'|\')')).toEqual(EVERY_FIELD);
    expect(offer('base.getTable(somewhere).getField(\'|\')', 'City').detail).toBe('Clients');
    expect(offer('base.getTable(\'Clients\').getField(\'|\')', 'City').detail).toBe('Text');
  });
  it('without quotes too, and then the quotes come along', () => {
    expect(offered('base.getTable(|)', true)?.slice(0, 2)).toEqual(['Projects', 'Clients']);
    expect(offered('base.getTable(Pr|)')?.slice(0, 2)).toEqual(['Projects', 'Clients']);
    expect(offered(`${TABLE}projects.selectRecordsAsync({ fields: [|] })`, true)?.slice(0, 8)).toEqual(PROJECT_FIELDS);
    expect(offered('base.getTable(|)')).toBeNull();
  });
  it('not in any other text', () => {
    expect(offered('console.log(\'|\')')).toBeNull();
    expect(offered('const a = \'|\'')).toBeNull();
    expect(offered('other.getTable(\'|\')')).toBeNull();
    expect(offered('base.getTable(\'Projects\'|)')).toBeNull();
    expect(offered('// base.getTable(\'|\')')).toBeNull();
  });
});

describe('the table of a record is found', () => {
  it.each([
    ['in a loop over a query', `${QUERY}for (const one of query.records) { one.getCellValue('|') }`],
    ['in a loop over the list itself', `${TABLE}const { records } = await projects.selectRecordsAsync();\nfor (const one of records) one.getCellValueAsString('|')`],
    ['in a function for each entry', `${QUERY}query.records.map((one) => one.getCellValue('|'))`],
    ['after a filter', `${QUERY}const late = query.records.filter((r) => r.name).slice(0, 5); late.forEach(r => { r.getCellValue('|') })`],
    ['at a number', `${QUERY}query.records[0].getCellValue('|')`],
    ['by its ID', `${QUERY}query.getRecord(x).getCellValue('|')`],
    ['alone', `${TABLE}const one = await projects.selectRecordAsync(x); one?.getCellValue('|')`],
    ['when two tables are read at once', `const [p, c] = await Promise.all([base.getTable('Projects').selectRecordsAsync(), base.getTable('Clients').selectRecordsAsync()]); p.records[0].getCellValue('|')`],
    ['with then', `${TABLE}projects.selectRecordsAsync().then((q) => { q.records[0].getCellValue('|') })`],
    ['in a variable that is filled later', 'let t; t = base.getTable(\'Projects\'); const r = await t.selectRecordAsync(x); r.getCellValue(\'|\')'],
    ['through an own function', 'const load = async () => base.getTable(\'Projects\').selectRecordsAsync(); const q = await load(); q.records[0].getCellValue(\'|\')'],
    ['while the line is half-written', `${QUERY}for (const one of query.records) {\n  const x = one.getCellValue('|\n}`],
  ])('%s', (_, code) => { expect(offered(code)).toEqual(PROJECT_FIELDS); });
  it('and the inner one counts when two have the same name', () => {
    const code = `${TABLE}const t = projects; { const t = base.getTable('Clients'); t.getField('|') }`;
    expect(offered(code)).toEqual(CLIENT_FIELDS);
    expect(offered(code.replace('|', '').replace(/\}$/, '} t.getField(\'|\')'))).toEqual(PROJECT_FIELDS);
  });
  it('and nothing is guessed when a variable can be one of two', () => {
    expect(offered('let t = base.getTable(\'Projects\'); if (x) t = base.getTable(\'Clients\'); t.getField(\'|\')')).toEqual(EVERY_FIELD);
    expect(offered('const t = x ? base.getTable(\'Projects\') : base.getTable(\'Clients\'); t.getField(\'|\')')).toEqual(EVERY_FIELD);
  });
});

describe('keys of what is written', () => {
  it.each([
    [`${TABLE}projects.createRecordAsync({ | })`],
    [`${TABLE}projects.createRecordAsync({ '|' })`],
    [`${TABLE}projects.updateRecordAsync(x, { Ti| })`],
    [`${TABLE}projects.updateRecordAsync(x, {|`],
    [`${TABLE}projects.createRecordsAsync([{ fields: { '|': 1 } }])`],
    [`${TABLE}projects.updateRecordsAsync(list.map((r) => ({ id: r.id, fields: { '|' } })))`],
    [`${TABLE}projects.updateRecordsAsync(list.map((r) => { return { id: r.id, fields: { | } }; }))`],
    [`${TABLE}const updates = [];\nupdates.push({ id: x, fields: { '|': 1 } });\nwhile (updates.length > 0) await projects.updateRecordsAsync(updates.splice(0, 50));`],
    [`${TABLE}const fields = { '|': 1 }; await projects.updateRecordAsync(x, fields);`],
    [`${TABLE}const all = []; const fields = { '|': 1 }; all.push({ id: x, fields }); projects.updateRecordsAsync(all);`],
  ])('%s', (code) => { expect(offered(code)).toEqual(WRITABLE); });
  it('without those that are there already', () => {
    expect(offered(`${TABLE}projects.createRecordAsync({ Title: 'A', | })`)).toEqual(WRITABLE.slice(1));
    expect(offered(`${TABLE}projects.createRecordAsync({ fldTitle: 'A', '|' })`)).toEqual(WRITABLE.slice(1));
  });
  it('nothing after the colon, and the names of the options where options stand', () => {
    expect(offered(`${TABLE}projects.createRecordAsync({ Title: | })`)).toBeNull();
    expect(offered(`${TABLE}projects.selectRecordsAsync({ | })`)).toEqual(['fields', 'sorts', 'recordIds']);
    expect(offered(`${TABLE}projects.selectRecordsAsync({ fields: ['Title'], s| })`)).toEqual(['sorts', 'recordIds']);
    expect(offered(`${TABLE}projects.selectRecordsAsync({ sorts: [{ | }] })`)).toEqual(['field', 'direction']);
    expect(offered('fetch(\'https://example.com\', { m| })')).toEqual(['method', 'headers', 'body', 'redirect', 'signal']);
  });
  it('of all tables in an object called "fields" that goes nowhere yet', () => {
    expect(offered('const one = { id: x, fields: { \'|\': 1 } };')).toEqual([...WRITABLE, 'Name', 'City', 'Projects']);
  });
});

describe('what a step gives and takes', () => {
  it.each([
    ['input.config().|', ['recordId', 'note']], ['const config = input.config(); config.|', ['recordId', 'note']], ['const config = input.config(); config[\'|\']', ['recordId', 'note']],
    ['const { | } = input.config();', ['recordId', 'note']], ['const { note, r| } = input.config();', ['recordId']], ['const config = input.config(); const { | } = config;', ['recordId', 'note']],
    ['input.secret(\'|\')', ['MAIL_KEY']], ['output.set(\'|\', 5)', ['total']], ['output.set(\'tot|', ['total']],
  ])('%s', (code, names) => { expect(offered(code)).toEqual(names); });
});

describe('what something can do', () => {
  it('stands behind the dot, with a line about it', () => {
    expect(offered('base.|')).toEqual(['id', 'name', 'tables', 'activeCollaborators', 'getTable', 'getCollaborator']);
    expect(offered('base.getTable(\'Projects\').sel|')).toContain('selectRecordsAsync');
    expect(offered(`${QUERY}query.|`)).toEqual(['records', 'recordIds', 'getRecord']);
    expect(offered(`${QUERY}query.records.|`)).toContain('map');
    expect(offered(`${QUERY}query.records[0].|`)).toEqual(['id', 'name', 'getCellValue', 'getCellValueAsString']);
    expect(offered('const answer = await fetch(x); answer.|')).toContain('json');
    expect(offered('new URL(x).searchParams.|')).toContain('getAll');
    expect(offered('URL.|')).toEqual(['canParse']);
    expect(offer('base.|', 'getTable')).toMatchObject({ detail: '(idOrName) → Table', info: 'A table by its name or ID. An error if there is none.' });
  });
  it('also when the next line is there already', () => {
    expect(offered('base.|\nconst a = 1;')).toContain('getTable');
    expect(offered(`${QUERY}if (x) { query.| }`)).toContain('records');
  });
  it('nothing behind the dot of something unknown', () => {
    expect(offered('somebody.|')).toBeNull();
    expect(offered('const base = 5; base.|')).toBeNull();
    expect(offered('5.|')).toBeNull();
  });
  it('the globals stand everywhere else, and not where a new name is written', () => {
    expect(offered('ba|')).toEqual(expect.arrayContaining(['base', 'input', 'output', 'console', 'fetch']));
    expect(offered('|', true)).toContain('base');
    expect(offered('const ba|')).toBeNull();
    expect(offered('|')).toBeNull();
  });
  it('the names inside of an own object', () => { expect(offered('const PLACES = { who: \'Clients\', \'two words\': 1 }; PLACES.|')).toEqual(['who']); });
});

describe('a chosen name goes into the code', () => {
  const write = (marked: string, label: string, withIds = false): string => {
    const at = marked.indexOf('|');
    const code = marked.replace('|', '');
    const { from, to, insert, cursor } = writeOffer(code, offer(marked, label).from, at, offer(marked, label), withIds);
    const after = code.slice(0, from) + insert + code.slice(to);
    return `${after.slice(0, cursor)}|${after.slice(cursor)}`;
  };
  it.each([
    ['base.getTable(\'|\')', 'Projects', 'base.getTable(\'Projects|\')', 'base.getTable(\'tblProjects\' /* Projects */|)'],
    ['base.getTable("Cl|ien")', 'Projects', 'base.getTable("Projects|")', 'base.getTable("tblProjects" /* Projects */|)'],
    ['base.getTable(|)', 'Projects', 'base.getTable(\'Projects\'|)', 'base.getTable(\'tblProjects\' /* Projects */|)'],
    ['base.getTable(\'Pr|', 'Projects', 'base.getTable(\'Projects|', 'base.getTable(\'tblProjects\' /* Projects */|'],
    ['base.getTable(\'Pr|);', 'Projects', 'base.getTable(\'Projects|);', 'base.getTable(\'tblProjects\' /* Projects */|);'],
    ['base.getTable(\'Projects\').createRecordAsync({ Ti|: 1 })', 'Title', 'base.getTable(\'Projects\').createRecordAsync({ Title|: 1 })',
      'base.getTable(\'Projects\').createRecordAsync({ fldTitle /* Title */|: 1 })'],
    ['base.getTable(\'tblClients\' /* Clients */).getField(\'fldName|\' /* Name */)', 'City', 'base.getTable(\'tblClients\' /* Clients */).getField(\'City|\' /* Name */)',
      'base.getTable(\'tblClients\' /* Clients */).getField(\'fldTown\' /* City */|)'],
    ['base.getT|', 'getTable', 'base.getTable|', 'base.getTable|'],
  ])('%s with %s', (code, label, byName, byId) => { expect(write(code, label)).toBe(byName); expect(write(code, label, true)).toBe(byId); });
  it('with quotes where the name needs them, and signs that would end the text written out', () => {
    const one = { label: 'It\'s */ `new`', detail: '', info: '', kind: 'field', writes: 'text', id: 'fldOne' } as const;
    expect(writeOffer('f(\'\')', 3, 3, one, false).insert).toBe('It\\\'s */ `new`');
    expect(writeOffer('f(``)', 3, 3, one, false).insert).toBe('It\'s */ \\`new\\`');
    expect(writeOffer('f(``)', 3, 3, one, true).insert).toBe('fldOne` /* It\'s * / `new` */');
    expect(writeOffer('f({ })', 4, 4, { ...one, writes: 'key' }, false).insert).toBe('\'It\\\'s */ `new`\'');
    expect(writeOffer('f({ })', 4, 4, { ...one, label: 'Größe', writes: 'key' }, false).insert).toBe('Größe');
  });
});
it('a text with something to fill in is no name, so nothing is offered that would replace it', () => {
  expect(offered('base.getTable(`${prefix}Pro|`)')).toBeNull();
});
it('the one name that JavaScript takes for something else goes into brackets', () => {
  const code = 't.createRecordAsync({ ';
  const { insert } = writeOffer(code, code.length, code.length, { label: '__proto__', detail: '', info: '', kind: 'field', writes: 'key' }, false);
  expect(Object.keys(new Function(`return { ${insert}: 1 }`)() as object)).toEqual(['__proto__']);
});
