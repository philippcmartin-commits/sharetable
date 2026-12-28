import { hiddenSources, isCode, projectFiles, readProject, report } from './files.ts';
import { MAX_CODE_LINES, MAX_LINE_LENGTH, MAX_MARKDOWN_LINES, MAX_SOURCE_LINE_LENGTH, SIZE_EXEMPT } from './limits.ts';

const problems: string[] = hiddenSources().map((path) => `${path} is hidden by .gitignore`);
const sizes: { path: string; lines: number }[] = [];
for (const path of projectFiles()) {
  if (SIZE_EXEMPT.some((exempt) => path === exempt || (exempt.endsWith('/') && path.startsWith(exempt)))) continue;
  const markdown = path.endsWith('.md');
  if (!isCode(path) && !markdown) continue;
  const lines = readProject(path).trimEnd().split('\n');
  const max = markdown ? MAX_MARKDOWN_LINES : MAX_CODE_LINES;
  if (lines.length > max) problems.push(`${path} has ${lines.length} lines, the limit is ${max}. Split it by topic.`);
  if (!markdown) {
    sizes.push({ path, lines: lines.length });
    const width = /^packages\/[^/]+\/src\//.test(path) ? MAX_SOURCE_LINE_LENGTH : MAX_LINE_LENGTH;
    const long = lines.findIndex((line) => line.length > width);
    if (long >= 0) problems.push(`${path}:${long + 1} is ${lines[long]?.length} characters wide, the limit is ${width}.`);
  }
}
sizes.sort((a, b) => b.lines - a.lines);
report('size', problems, `${sizes.length} code files, largest: ${sizes.slice(0, 3).map((s) => `${s.path} (${s.lines})`).join(', ')}`);
