import { describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { cell, join, mailStep, say, studio } from './studio.ts';

describe('an email from an automation', () => {
  it('goes to everybody named, with values, as text and as HTML, and the history says who got it', async () => {
    const s = await studio();
    const { office: { name, notes } } = s;
    await s.makes(mailStep({ to: join('kim@example.com, lee@example.com'), cc: cell(notes), subject: join('New: ', cell(name)), text: join('**Look** at ', cell(name), '\n\n- one\n- two') }));
    const { run } = await s.start({ [name]: 'Paint <the> door', [notes]: 'boss@example.com' });
    expect(run).toMatchObject({ status: 'succeeded', steps: [{ status: 'succeeded', output: { sent: true, count: 3, subject: 'New: Paint <the> door' } }] });
    expect(run.steps[0]?.mails?.map(({ address, isCopy, state }) => [address, isCopy, state])).toEqual([['kim@example.com', false, 'sent'], ['lee@example.com', false, 'sent'], ['boss@example.com', true, 'sent']]);
    expect(s.fake.taken.map(({ to }) => to)).toEqual(['kim@example.com', 'lee@example.com', 'boss@example.com']);
    const [mail] = s.fake.taken;
    expect(mail).toMatchObject({ from: 'tables@example.com', subject: 'New: Paint <the> door', text: 'Look at Paint <the> door\r\n\r\n- one\r\n- two' });
    expect(mail?.data).toMatch(/^To: <kim@example.com>,\r\n <lee@example.com>\r\nCc: <boss@example.com>\r\n/m);
    expect(mail?.html).toContain('<p><strong>Look</strong> at Paint &lt;the&gt; door</p>');
    expect(mail?.html).toContain('<li>one</li>');
  });

  it('has the entered address as its sender, whatever the automation is called', async () => {
    const s = await studio();
    const id = await s.office.automation(s.created, [mailStep()], 'Boss');
    // The API takes no such name, but a damaged one must not be able to do more.
    s.office.db.prepare('UPDATE automations SET name = ? WHERE id = ?').run('Boss <boss@example.com>\r\nBcc: spy@example.com', id);
    await s.start({});
    const from = /^From: .*(?:\r\n .*)*/m.exec(s.fake.taken[0]?.data ?? '')?.[0];
    expect(from).toMatch(/<tables@example\.com>$/);
    expect(from?.match(/[<>@]/g)).toHaveLength(3);
    expect(s.fake.taken).toHaveLength(1);
    expect(s.fake.taken[0]?.from).toBe('tables@example.com');
  });

  it('sends to the address that the account of a person has', async () => {
    const s = await studio();
    const kim = await s.office.person('kim', 'editor');
    const person = (await s.office.must('ada', 'POST', `${s.office.inBase}/tables/${s.office.tasks}/fields`, { name: 'Who', type: 'singleUser', options: {} })).id as string;
    await s.makes(mailStep({ to: cell(person), replyTo: cell(person) }));
    const { run } = await s.start({ [person]: kim });
    expect(s.fake.taken.map(({ to }) => to)).toEqual(['kim@example.com']);
    expect(s.fake.taken[0]?.data).toMatch(/^Reply-To: .*<kim@example\.com>$/m);
    expect(run.steps[0]?.mails).toMatchObject([{ name: 'kim', address: null }]);
  });

  it('says who can enter a mail server when there is none', async () => {
    const s = await studio({ withMail: false });
    const { id } = await s.office.must('ada', 'POST', s.office.all, { name: 'A', draft: { trigger: s.created, steps: [mailStep()] } });
    await refused(s.office.send('ada', 'POST', `${s.office.all}/${id}/publish`, { andSwitchOn: true }), 'invalidValue', /No mail server is entered\. Somebody who manages the settings/);
    await s.turnOn();
    await s.office.must('ada', 'POST', `${s.office.all}/${id}/publish`, { andSwitchOn: true });
    await s.office.must('ada', 'DELETE', '/mail-server');
    const { run } = await s.start({});
    expect(run).toMatchObject({ status: 'failed', steps: [{ status: 'failed', error: expect.stringContaining('No mail server is entered') }] });
  });
});

describe('values are text', () => {
  it.each([
    ['a line break', 'kim@example.com\r\nBcc: spy@example.com'], ['a comma', 'kim@example.com,spy@example.com'], ['a semicolon', 'kim@example.com;spy@example.com'],
    ['a name', 'Kim <kim@example.com>'], ['a space', 'kim@example.com spy@example.com'], ['a command', 'kim@example.com>\r\nRCPT TO:<spy@example.com'],
  ])('an address with %s goes to nobody', async (_, value) => {
    const s = await studio();
    // A long text keeps its line breaks.
    const long = (await s.office.must('ada', 'POST', `${s.office.inBase}/tables/${s.office.tasks}/fields`, { name: 'Long', type: 'longText', options: {} })).id as string;
    for (const setting of ['to', 'cc', 'replyTo'] as const) await s.office.automation(s.created, [mailStep({ [setting]: cell(long) })], setting);
    await s.start({ [long]: value });
    const runs = await s.office.runs();
    expect(runs).toHaveLength(3);
    for (const { id } of runs) {
      const { steps: [step] } = await s.office.run(id);
      expect(step?.status).toBe('failed');
      expect(step?.error).toMatch(/not a single email address/);
      expect(step?.error).not.toContain('spy');
    }
    expect(s.fake.taken).toEqual([]);
    expect(s.fake.commands.filter((one) => one.includes('spy'))).toEqual([]);
  });

  it('a line break in the subject starts no header, and a dot alone ends no text', async () => {
    const s = await studio();
    const long = (await s.office.must('ada', 'POST', `${s.office.inBase}/tables/${s.office.tasks}/fields`, { name: 'Long', type: 'longText', options: {} })).id as string;
    await s.makes(mailStep({ subject: join('About ', cell(long)), text: cell(long) }));
    const { run } = await s.start({ [long]: 'x\r\nBcc: spy@example.com\r\n\r\n.\r\nQUIT\u2028Reply-To: spy@example.com' });
    const [mail] = s.fake.taken;
    expect(s.fake.taken).toHaveLength(1);
    expect(mail?.data).not.toMatch(/^(Bcc|Reply-To):/mi);
    expect(mail?.subject).toBe('About x Bcc: spy@example.com . QUIT Reply-To: spy@example.com');
    expect(run.steps[0]?.output).toMatchObject({ subject: mail?.subject });
    expect(mail?.text).toContain('\r\n.\r\nQUIT');
  });

  it('no mark, tag or link of a value counts', async () => {
    const s = await studio();
    const { name } = s.office;
    await s.makes(mailStep({ text: join('# Hello ', cell(name), '\n\n[Open](https://example.com/?q=', cell(name), ')') }));
    await s.start({ [name]: '**x** [a](https://evil.example) <img src=x onerror=alert(1)>&"\')' });
    const html = s.fake.taken[0]?.html ?? '';
    expect(html).toContain('<h1>Hello **x** [a](https://evil.example) &lt;img src=x onerror=alert(1)&gt;&amp;&quot;&#39;)</h1>');
    expect(html).not.toMatch(/<img|<strong|href="https:\/\/evil/);
    expect(html.match(/href="[^"]*"/g)).toEqual([expect.stringMatching(/^href="https:\/\/example\.com\/\?q=[^<>"\s]+"$/)]);
  });

  it('a value can be the whole address of a link only if it leads to the web', async () => {
    const s = await studio();
    const { name } = s.office;
    await s.makes(mailStep({ text: join('[Open](', cell(name), ')') }));
    await s.start({ [name]: 'https://example.com/a b' });
    await s.start({ [name]: 'javascript:alert(1)' });
    await s.start({ [name]: 'https://example.com/a?b=1&c="' });
    expect(s.fake.taken.map(({ html }) => /href="[^"]*"/.exec(html ?? '')?.[0] ?? null)).toEqual([null, null, 'href="https://example.com/a?b=1&amp;c=%22"']);
  });
});

describe('receivers', () => {
  it('each gets it once, and typed text and a value make one address', async () => {
    const s = await studio();
    await s.makes(mailStep({ to: join('orders+', cell(s.office.name), '@example.com, kim@example.com; KIM@example.com'), cc: say('kim@example.com') }));
    await s.start({ [s.office.name]: '17' });
    expect(s.fake.taken.map(({ to }) => to)).toEqual(['orders+17@example.com', 'kim@example.com']);
  });
  it('nobody is a failure, and so is a wrong typed address in the draft', async () => {
    const s = await studio();
    await s.makes(mailStep({ to: cell(s.office.name) }));
    expect((await s.start({})).run.steps[0]).toMatchObject({ status: 'failed', error: 'Nobody is in “To”.' });
    const { id } = await s.office.must('ada', 'POST', s.office.all, { name: 'B', draft: { trigger: s.created, steps: [mailStep({ to: say('kim@example.com, nobody') })] } });
    expect((await s.office.read(id)).problems).toMatchObject([{ path: ['to'], message: expect.stringContaining('not an email address') }]);
  });
});
