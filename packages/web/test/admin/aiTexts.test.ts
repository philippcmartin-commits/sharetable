import { expect, it } from 'vitest';
import { AI_GROUPS, AI_PATH, DEFAULT_AI_SETTINGS, baseInstructionsSchema } from '@sharetable/shared';
import { AI_GROUP_TEXTS, INSTRUCTIONS_MOST, callsText, claudeCodeCommand, countText, doorAddress, isOnlyThisComputer, programText } from '../../src/admin/aiTexts.ts';

it('has a sentence for every group, and a reason for those that are off at first', () => {
  expect(Object.keys(AI_GROUP_TEXTS)).toEqual([...AI_GROUPS]);
  for (const group of AI_GROUPS) expect(AI_GROUP_TEXTS[group].text.includes('Off at first, because'), group).toBe(!DEFAULT_AI_SETTINGS.groups[group]);
});
it('has the same limit and the same path as the server', () => {
  const fits = (length: number): boolean => baseInstructionsSchema.safeParse({ text: 'x'.repeat(length) }).success;
  expect([fits(INSTRUCTIONS_MOST), fits(INSTRUCTIONS_MOST + 1)]).toEqual([true, false]);
  expect(doorAddress('https://tables.example.com')).toBe(`https://tables.example.com${AI_PATH}`);
});
it('gives a command with a place for the token', () => {
  expect(claudeCodeCommand('http://localhost:4300/mcp')).toBe('claude mcp add --transport http sharetable http://localhost:4300/mcp --header "Authorization: Bearer YOUR_TOKEN"');
});
it('knows which addresses end at this computer', () => {
  expect(['localhost', 'a.localhost', '127.0.0.1', '[::1]', 'studio-pc', '192.168.7.7', 'localhost.example.com', '127.example.com'].map(isOnlyThisComputer)).toEqual([true, true, true, true, false, false, false, false]);
});
it('counts, and never vouches for the name of a program', () => {
  expect(countText(1234)).toBe('1,234 of 10,000 characters');
  expect([0, 1, 1200].map(callsText)).toEqual(['No calls yet', '1 call in 30 days', '1,200 calls in 30 days']);
  expect(['Small Helper 1.0', null, '', ' '].map(programText)).toEqual(['Calls itself “Small Helper 1.0”', ...Array<string>(3).fill('Didn’t say its name')]);
});
