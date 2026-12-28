import { beforeAll, describe, expect, it } from 'vitest';
import type { Step } from '@sharetable/shared';
import { create, from, text } from '../automations/running.ts';
import { ask, house } from './house.ts';
import type { House, Kind } from './house.ts';

/** What a sent form sets off, and what the history says about it. Through a whole server. */
let h: House;
beforeAll(async () => { h = await house(); await h.person('ed', 'editor'); }, 60_000);
const log = (words: string): Step => create(h.log, { [h.entry]: text(`${words} `, from('trigger', 'cells', h.name)) });

describe.each<Kind>(['view', 'page'])('a sent %s', (kind) => {
  it('starts "form submitted" of this form and "record created", by link and by people', async () => {
    const [form, other] = [await h.form(kind, [ask(h.name)]), await h.form(kind, [ask(h.name)])];
    const all = [
      await h.automation({ type: 'formSubmitted', tableId: h.tasks, formId: form }, [log('form')], `${kind} form`), await h.automation({ type: 'formSubmitted', tableId: h.tasks, formId: other }, [log('other')], `${kind} other`),
      await h.automation({ type: 'recordCreated', tableId: h.tasks }, [log('created')], `${kind} created`),
    ];
    const { secret } = await h.publish(form);
    expect((await h.fill(secret, { [h.name]: `${kind} by link` })).status).toBe(200);
    expect((await h.submit('ed', form, { [h.name]: `${kind} by ed` })).status).toBe(200);
    // Not saved, so nothing starts.
    expect((await h.fill(secret, { [h.name]: `${kind} by robot` }, { trap: 'x' })).status).toBe(200);
    // Neither form.
    await h.add(h.tasks, { [h.name]: `${kind} by hand` });
    await h.settled();
    const entries = (await h.column(h.log, h.entry)).filter((entry) => String(entry).includes(kind)).sort();
    expect(entries).toEqual([`created ${kind} by ed`, `created ${kind} by hand`, `created ${kind} by link`, `form ${kind} by ed`, `form ${kind} by link`]);
    for (const id of all) await h.must('ada', 'DELETE', `${h.all}/${id}`);
  });
  it('says in the history which link it came through, to those who may see the links', async () => {
    const form = await h.form(kind, [ask(h.name)]);
    const { id, secret } = await h.publish(form, { name: 'Summer fair' });
    await h.fill(secret, { [h.name]: 'Traced' });
    const record = String(h.db.prepare('SELECT id FROM records WHERE table_id = ? ORDER BY number DESC LIMIT 1').get(h.tasks)?.['id']);
    const entry = async (who: string) => (await h.must(who, 'GET', `${h.table}/records/${record}/history`)).entries[0];
    expect(await entry('ada')).toMatchObject({ kind: 'recordCreated', via: 'form', by: null, formLink: { id, name: 'Summer fair' } });
    const seen = await entry('ed');
    expect(seen).toMatchObject({ via: 'form', by: null });
    expect(seen).not.toHaveProperty('formLink');
    await h.must('ada', 'DELETE', `${h.formOf(form)}/links/${id}`);
    expect(await entry('ada')).not.toHaveProperty('formLink');
    expect((await h.must('ed', 'POST', `${h.table}/records/query`, {})).records.at(-1).createdBy ?? null).toBeNull();
  });
});
