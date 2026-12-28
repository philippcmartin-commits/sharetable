import { GUIDE_TOPICS, guideText } from '../guide/index.ts';
import { tool } from '../tool.ts';
import type { Tool } from '../tool.ts';
import { TABLE, at, sent } from './shapes.ts';

export const GUIDE_TOOLS: readonly Tool[] = [
  tool('read_guide', {
    group: 'read', reads: true, needs: ['topic'], takes: { topic: { type: 'string', enum: GUIDE_TOPICS } },
    description: 'How this server wants things written, with examples. Read the topic before your first filter, formula, field, view, form, page, automation or script.',
    run: (_ask, args) => ({ note: guideText(String(args['topic'])) }),
  }),
  tool('check_formula', {
    group: 'read', reads: true, needs: ['base_id', 'table_id', 'formula'], takes: { ...TABLE, formula: { type: 'string', description: 'For example IF({Hours} > 8, "Long", "Short")' } },
    description: 'Says whether a formula works in this table and what kind of value it gives. Saves nothing. Functions: read_guide "formulas".',
    async run(ask, args) {
      const { result, problem } = await ask('checkFormula', { params: at(args), body: sent({ formula: args['formula'] }) });
      if (!problem) return { note: `This works and gives: ${result ?? 'nothing'}.` };
      return { note: `This does not work.${problem.at === null ? '' : ` The first wrong character is number ${problem.at}, counted from 0.`}`, data: { problem: problem.message } };
    },
  }),
];
