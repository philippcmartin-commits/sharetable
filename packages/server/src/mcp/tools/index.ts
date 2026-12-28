import type { Tool } from '../tool.ts';
import { AUTOMATION_TOOLS } from './automations.ts';
import { BASE_TOOLS } from './bases.ts';
import { GUIDE_TOOLS } from './guide.ts';
import { PAGE_TOOLS } from './pages.ts';
import { READING_TOOLS } from './reading.ts';
import { RECORD_TOOLS } from './records.ts';
import { STRUCTURE_TOOLS } from './structure.ts';

/** Every tool there is, in the order of the list. */
export const TOOLS: readonly Tool[] = [...BASE_TOOLS, ...READING_TOOLS, ...GUIDE_TOOLS, ...RECORD_TOOLS, ...STRUCTURE_TOOLS, ...PAGE_TOOLS, ...AUTOMATION_TOOLS];
export const toolCalled = (name: string): Tool | undefined => TOOLS.find((tool) => tool.name === name);
