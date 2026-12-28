/** What a formula can ask about its record. `compile.ts` works them out itself, because they need more than values. */
export const RECORD_FUNCTIONS = [
  { name: 'RECORD_ID', usage: 'RECORD_ID()', help: 'The ID of this record.' },
  { name: 'CREATED_TIME', usage: 'CREATED_TIME()', help: 'When this record was created.' },
  { name: 'LAST_MODIFIED_TIME', usage: 'LAST_MODIFIED_TIME({field}, ...)', help: 'When someone last edited this record, or one of these fields.' },
] as const;
