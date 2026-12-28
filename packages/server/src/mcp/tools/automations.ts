import type { AutomationSummary, AutomationView, RunSummary } from '@sharetable/shared';
import { shortTexts, withoutEmpty } from '../saying.ts';
import { tool } from '../tool.ts';
import type { Said, Tool } from '../tool.ts';
import { withStepIds } from './automationDrafts.ts';
import { withOptionIds } from './optionNames.ts';
import { AUTOMATION, BASE, DESCRIPTION, NAME, REVISION, at, sent } from './shapes.ts';

const DRAFT = { type: 'object', description: '{"trigger":{"type":"recordCreated","tableId":"tbl…"},"steps":[…]}. All triggers and steps with examples: read_guide "automations"' } as const;
const COUNT = { ...REVISION, type: 'integer' } as const;
const headOf = ({ id, name, description, section, state, stateReason, trigger, tables, steps, liveVersion, hasChanges, liveProblems, lastRun, nextAt }: AutomationSummary): object =>
  ({ id, name, description, section, state, stateReason, trigger, tables, steps, liveVersion, hasChanges, ...(liveProblems > 0 ? { liveProblems } : {}), lastRun, nextAt });
const runFrom = ({ id, automationId, automationName, status, isTest, record, error, queuedAt, finishedAt }: RunSummary): object =>
  ({ id, automation: { id: automationId, name: automationName }, status, ...(isTest ? { isTest } : {}), record, error, queuedAt, finishedAt });

function saved(word: string, { id, revision, state, liveVersion, hasChanges, problems }: AutomationView, stepIds: Record<string, string> = {}): Said {
  const now = problems.length > 0 ? 'Some settings are still missing; the problems say which.' : hasChanges ? 'It can be published. Until then nothing of this change runs.' : '';
  return { note: `${word} ${now}`.trim(), data: withoutEmpty({ id, revision, state, liveVersion, problems, stepIds }) };
}

export const AUTOMATION_TOOLS: readonly Tool[] = [
  tool('list_automations', {
    group: 'automations', reads: true, needs: ['base_id'], long: true, takes: BASE,
    description: 'The automations of a base: what starts them, whether they are on, how the last run ended.',
    async run(ask, args) { return { data: withoutEmpty((await ask('listAutomations', { params: at(args) })).automations.map(headOf)) }; },
  }),
  tool('read_automation', {
    group: 'automations', reads: true, needs: ['base_id', 'automation_id'], long: true, takes: AUTOMATION,
    description: 'An automation with all settings of its draft, what is missing in it, and the published version if that is another one.',
    async run(ask, args) {
      const { revision, draft, live, problems, ...rest } = await ask('readAutomation', { params: at(args) });
      return { data: { ...withoutEmpty(headOf({ ...rest })) as object, revision, problems, draft, ...(rest.hasChanges && live ? { live } : {}) } };
    },
  }),
  tool('create_automation', {
    group: 'automations', needs: ['base_id', 'name'], takes: { ...BASE, name: NAME, description: DESCRIPTION, draft: DRAFT },
    description: 'Creates an automation. It is switched off and is only a draft. IDs of steps can be any short names; "stepIds" in the answer says which real ones they got.',
    async run(ask, args) {
      const { draft, stepIds } = withStepIds(await withOptionIds(ask, args, args['draft']));
      return saved('Created, switched off.', await ask('createAutomation', { params: at(args), body: sent({ name: args['name'], description: args['description'], draft }) }), stepIds);
    },
  }),
  tool('update_automation', {
    group: 'automations', needs: ['base_id', 'automation_id', 'revision'], takes: { ...AUTOMATION, name: NAME, description: DESCRIPTION, draft: { type: 'object', description: 'The whole draft, not only what changes' }, revision: COUNT },
    description: 'Changes the draft of an automation. Call read_automation before. What runs stays as it is until somebody publishes.',
    async run(ask, args) {
      const { draft, stepIds } = withStepIds(await withOptionIds(ask, args, args['draft']));
      return saved('Saved.', await ask('updateAutomation', { params: at(args), body: sent({ name: args['name'], description: args['description'], draft, ifRevision: args['revision'] }) }), stepIds);
    },
  }),
  tool('read_runs', {
    group: 'automations', reads: true, needs: ['base_id'], long: true,
    takes: {
      ...BASE, automation_id: AUTOMATION.automation_id, status: { type: 'string', enum: ['all', 'failed', 'running'] }, before: { type: 'string', description: 'The "next" of the last answer' },
      run_id: { type: 'string', description: 'run…: everything about this one, with what each step read and gave' },
    },
    description: 'What automations did, newest first. With run_id one run in full, for example to see why it failed.',
    async run(ask, args) {
      const params = at(args);
      if (args['run_id'] === undefined) {
        const { runs, next } = await ask('listRuns', { params, query: sent({ automationId: args['automation_id'], status: args['status'], before: args['before'] }) });
        return { data: withoutEmpty(shortTexts({ next, runs: runs.map(runFrom) })) };
      }
      const { definition: _, trigger, steps, ...run } = await ask('readRun', { params });
      return { data: withoutEmpty({ ...runFrom(run), trigger, steps }) };
    },
  }),
  tool('publish_automation', {
    group: 'publishing', needs: ['base_id', 'automation_id', 'revision'], takes: { ...AUTOMATION, revision: COUNT },
    description: 'Makes the draft the version that runs. If the automation is on, that begins at once. Tell your user before what it will do.',
    async run(ask, args) { return saved('Published.', await ask('publishAutomation', { params: at(args), body: { ifRevision: args['revision'] } })); },
  }),
  tool('switch_automation', {
    group: 'publishing', needs: ['base_id', 'automation_id', 'on'], takes: { ...AUTOMATION, on: { type: 'boolean' } },
    description: 'Switches a published automation on or off. On: it starts working by itself, so ask your user before.',
    async run(ask, args) { return saved(args['on'] === true ? 'It is on.' : 'It is off.', await ask('switchAutomation', { params: at(args), body: { on: args['on'] } })); },
  }),
];
