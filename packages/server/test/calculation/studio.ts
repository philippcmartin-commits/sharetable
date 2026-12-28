import { newId } from '@sharetable/shared';
import { Base, count, formula, ids, link, lookup, number, rollup, user } from './base.ts';

/** Invented: clients have projects, projects have tasks, tasks can wait for other tasks. Computed fields reach over all three. */
export const T = { clients: newId('table'), projects: newId('table'), tasks: newId('table') };
export const option = { open: newId('option'), done: newId('option') };
export const c = ids('name', 'projects', 'hours', 'taskNames', 'label', 'openTasks');
export const p = ids('name', 'client', 'rate', 'tasks', 'hours', 'cost', 'title', 'clientLabel', 'openCount', 'allDone', 'owner', 'ownerName');
export const t = ids('name', 'project', 'hours', 'status', 'done', 'clientOf', 'clientText', 'statusText', 'waitsFor', 'blocks', 'waitHours', 'share', 'edited');
const isOpen = { match: 'all', items: [{ fieldId: t.status, operator: 'is', value: option.open }] };

export const studio = (): Base => new Base({
  [T.clients]: {
    [c.name]: ['text'], [c.projects]: link(T.projects, p.client, 'to'), [c.hours]: rollup(c.projects, p.hours, 'SUM(values)'),
    [c.taskNames]: lookup(c.projects, p.tasks), [c.label]: formula(`{${c.name}} & " (" & {${c.hours}} & "): " & {${c.taskNames}}`), [c.openTasks]: rollup(c.projects, p.openCount, 'SUM(values)'),
  },
  [T.projects]: {
    // The name of a project is a formula that shows the name of its client.
    [p.title]: formula(`{${p.name}} & " / " & {${p.client}}`), [p.name]: ['text'], [p.client]: link(T.clients, c.projects, 'from', true), [p.rate]: number,
    [p.tasks]: link(T.tasks, t.project, 'to'), [p.hours]: rollup(p.tasks, t.hours, 'SUM(values)'), [p.cost]: formula(`{${p.hours}} * {${p.rate}}`),
    [p.clientLabel]: lookup(p.client, c.name), [p.openCount]: count(p.tasks, isOpen), [p.allDone]: rollup(p.tasks, t.done, 'AND(values)'),
    [p.owner]: ['singleUser'], [p.ownerName]: formula(`UPPER({${p.owner}})`),
  },
  [T.tasks]: {
    [t.name]: ['text'], [t.project]: link(T.projects, p.tasks, 'from', true), [t.hours]: number,
    [t.status]: ['singleSelect', { options: [{ id: option.open, name: 'Open', color: 'blue' }, { id: option.done, name: 'Done', color: 'green' }] }], [t.done]: ['checkbox'],
    [t.clientOf]: lookup(t.project, p.clientLabel), [t.clientText]: formula(`{${t.project}} & " for " & {${t.clientOf}}`), [t.statusText]: formula(`IF({${t.status}} = "Open", "todo", {${t.status}})`),
    [t.waitsFor]: link(T.tasks, t.blocks, 'from'), [t.blocks]: link(T.tasks, t.waitsFor, 'to'), [t.waitHours]: rollup(t.waitsFor, t.hours, 'MAX(values)'),
    [t.share]: formula(`{${t.hours}} / {${t.waitHours}}`), [t.edited]: formula(`LAST_MODIFIED_TIME({${t.hours}}, {${t.project}})`),
  },
});
export { user };
