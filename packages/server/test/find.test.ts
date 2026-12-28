import { describe, expect, it } from 'vitest';
import { aboutFile, aboutFolder, aboutName, aboutWords } from '../../../tools/find/answers.ts';
import { exportsOf, takesOf } from '../../../tools/find/project.ts';
import type { Project } from '../../../tools/find/project.ts';

const files: Record<string, string> = {
  'packages/server/src/doors/open.ts': '/** Opens a door once. */\nexport function openDoor(key: string): boolean {\n  return key !== \'\';\n}\n',
  'packages/server/src/doors/close.ts': 'import { openDoor } from \'./open.ts\';\nexport const closeDoor = () => !openDoor(\'a\');\n',
  'packages/web/src/hall/Hall.tsx': 'import type { Key } from \'@sharetable/shared\';\nimport { closeDoor } from \'@sharetable/server\';\nexport default function Hall() { return closeDoor(); }\n',
  'packages/server/test/doors.test.ts': 'import { openDoor } from \'../src/doors/open.ts\';\n',
};
const project: Project = {
  code: Object.entries(files).map(([path, text]) => ({ path, text, exports: exportsOf(text), takes: takesOf(path, text), guide: path.endsWith('open.ts') ? 'lets people in' : '' })),
  pages: [{ path: 'packages/server/src/doors/README.md', text: '# doors\n' }],
};

describe('the lookup of tools/find.ts', () => {
  it('finds one function with what it says, who uses it and its tests', () => {
    const lines = aboutName(project, 'openDoor');
    expect(lines[0]).toBe('packages/server/src/doors/open.ts:2  function openDoor(key: string): boolean');
    expect(lines.join('\n')).toContain('Opens a door once.');
    expect(lines).toContain('  used in 1:');
    expect(lines).toContain('    packages/server/src/doors/close.ts');
    expect(lines).toContain('    packages/server/test/doors.test.ts');
  });
  it('names what uses it in the same file, because no import shows that', () => {
    const path = 'packages/server/src/doors/both.ts';
    const text = 'export const lock = () => 1;\nexport function lockAll() {\n  return lock();\n}\n/** Not\n * `lock` itself. */\nexport const none = 1; // as lock does\nexport const other = () => unlock.lock;\n';
    const lines = aboutName({ code: [{ path, text, exports: exportsOf(text), takes: takesOf(path, text), guide: '' }], pages: [] }, 'lock');
    expect(lines).toContain('  used in this file by lockAll:2');
  });
  it('knows users that come by the index of a package', () => { expect(aboutName(project, 'closeDoor')).toContain('    packages/web/src/hall/Hall.tsx'); });
  it('tells what a file gives and takes', () => {
    const lines = aboutFile(project, 'packages/server/src/doors/close.ts');
    expect(lines).toContain('    packages/server/src/doors/open.ts');
    expect(lines).toContain('    packages/web/src/hall/Hall.tsx');
  });
  it('gives a folder in one line per file, and names its guide first', () => {
    const lines = aboutFolder(project, 'packages/server/src/doors');
    expect(lines[0]).toContain('README.md');
    expect(lines).toContain('open.ts  lets people in');
    expect(lines).toContain('close.ts  closeDoor');
  });
  it('finds by words in any form, the best first, and needs all of them', () => {
    expect(aboutWords(project, ['opening', 'doors'])[0]).toContain('doors/open.ts');
    expect(aboutWords(project, ['doors', 'elephant'])).toEqual([]);
  });
  it('reads names from imports over several lines, renamed ones and types', () => {
    const takes = takesOf('packages/a/src/b.ts', 'import type {\n  One,\n  Two as Three,\n} from \'./c.ts\';\nexport { Four } from \'../d.ts\';\n');
    expect([...takes]).toEqual([['One', 'packages/a/src/c.ts'], ['Two', 'packages/a/src/c.ts'], ['Four', 'packages/a/d.ts']]);
  });
});
