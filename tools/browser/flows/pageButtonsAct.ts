import assert from 'node:assert/strict';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { group, isSaved, publish } from './interfaceBuild.ts';

export const pageButtonsAct: Flow = {
  name: 'buttons of a page change the record, ask first, are there only for some records, copy its link and delete it', records: 6,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId, url } = site;
    const demo = await addDemoInterface(ada, new Client(url), site);
    const at = `/i/${baseId}/${demo.interfaceId}/${demo.pages.projects}`;
    const page = await stage.signIn('ada', `${at}?build=1`);
    const buttons = await group(page, 'Buttons');
    const add = async (index: number, text: string, does: string) => {
      await buttons.getByRole('button', { name: 'Add a button' }).click();
      const one = buttons.getByRole('region', { name: `Button ${index}` });
      await one.getByLabel('Text on the button').fill(text);
      await one.getByLabel('A click').selectOption({ label: does });
      return one;
    };
    const approve = await add(1, 'Approve', 'changes the record');
    await approve.getByLabel('Field', { exact: true }).selectOption({ label: 'Approved' });
    await approve.getByLabel('Approved becomes').selectOption({ label: 'ticked' });
    await approve.getByLabel('Asks first').check();
    await approve.getByLabel('Question').fill('Approve this project?');
    // Only while nobody has approved it.
    await approve.getByRole('button', { name: 'Show Approve only under conditions' }).click();
    const only = approve.getByRole('region', { name: 'Show Approve only if' });
    await only.getByRole('button', { name: 'Condition' }).click();
    await only.getByLabel('Field', { exact: true }).selectOption({ label: 'Approved' });
    await only.getByRole('combobox', { name: 'Value' }).selectOption({ label: 'not checked' });
    await add(2, 'Link', 'copies the link of the record');
    const drop = await add(3, 'Drop', 'deletes the record');
    assert(await drop.getByLabel('Asks first, always').isDisabled(), 'Deleting always asks');
    await isSaved(page);
    const said = await publish(page);
    for (const line of ['They can press “Approve”. It writes what is set here into Approved', 'They can delete the record with “Drop”']) assert(said.includes(line), `Publishing says "${line}", not only: ${said}`);

    const reader = await stage.signIn('cem', at);
    const approving = reader.getByRole('button', { name: 'Approve' });
    await approving.first().waitFor();
    /** What is stored, because a button says "Done" for a moment after each click and has another name then. */
    const approved = async () => {
      const { records } = await ada.send<{ records: { fields: Record<string, unknown> }[] }>('POST', `/bases/${baseId}/tables/${site.tables.projects.id}/records/query`, {});
      return records.filter(({ fields }) => fields[stage.fieldId('Approved')] === true).length;
    };
    const [before, stored] = [await approving.count(), await approved()];
    await approving.first().click();
    const question = reader.getByRole('dialog', { name: 'Approve this project?' });
    await question.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual([await approving.count(), await approved()], [before, stored], 'Without a yes nothing happens');
    await approving.first().click();
    await question.getByRole('button', { name: 'Yes, go on' }).click();
    await until(approved, (now) => now === stored + 1, 'The project is approved');
    await reader.reload();
    await cell(reader, 0, 0).click();
    await reader.keyboard.press('End');
    await reader.getByRole('button', { name: 'Drop' }).first().waitFor();
    assert.equal(await approving.count(), before - 1, 'The button is gone from the approved project, and only there');

    const title = await cell(reader, 0, 0).innerText();
    await reader.getByRole('button', { name: 'Drop' }).first().click();
    await reader.getByRole('dialog', { name: 'Are you sure?' }).getByRole('button', { name: 'Delete' }).click();
    await until(() => cell(reader, 0, 0).innerText(), (now) => now !== title, 'The project is gone from the list');
    await reader.getByRole('button', { name: 'Link' }).first().click();
    await reader.getByText(/The link is copied|\/i\/app/).first().waitFor();
  },
};
