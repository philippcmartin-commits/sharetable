import assert from 'node:assert/strict';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const interfaceForm: Flow = {
  name: 'a form as a page of an interface: what is missing is said, what was begun is still there, and it arrives once', records: 5,
  async run(stage) {
    const { site } = stage;
    const { interfaceId, pages, change } = await addDemoInterface(site.ada, new Client(site.url), site);
    const page = await stage.signIn('cem', `/i/${site.baseId}/${interfaceId}/${pages.request}`);
    await page.getByRole('heading', { name: 'Tell us about a new project' }).waitFor();
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, 'One title');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByText('This question needs an answer').waitFor();
    await page.getByLabel('Budget').fill('1200');
    // Another page and back. Nothing of it is lost, also not when the form is published anew meanwhile.
    await page.getByRole('link', { name: 'Projects', exact: true }).click();
    await page.getByRole('heading', { name: 'Projects', level: 1 }).waitFor();
    await page.getByRole('link', { name: 'New project' }).click();
    await until(() => page.getByLabel('Budget').inputValue(), (now) => now.replace(/\D/g, '').startsWith('12'), 'What was written is still there');
    await page.getByLabel(/^Title/).fill('Film about boats');
    await change(pages.request, { title: 'Tell us about your project' });
    await page.getByText('This page was changed meanwhile.').waitFor();
    assert.equal(await page.getByLabel(/^Title/).inputValue(), 'Film about boats');
    await page.getByRole('button', { name: 'Show the new version' }).click();
    await page.getByRole('heading', { name: 'Tell us about your project' }).waitFor();
    assert.equal(await page.getByLabel(/^Title/).inputValue(), 'Film about boats', 'The answers go into the new version');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByText('Thank you. You will hear from us.').waitFor();
    const { records } = await site.ada.send<{ records: { fields: Record<string, unknown> }[] }>('POST', `${stage.projectsApi}/records/query`, {});
    const sent = records.filter(({ fields }) => fields[stage.fieldId('Title')] === 'Film about boats');
    assert.deepEqual(sent.map(({ fields }) => fields[stage.fieldId('Budget')]), [1200]);
  },
};
