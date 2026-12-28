import { aboutFile, aboutFolder, aboutName, aboutWords } from './find/answers.ts';
import { readAll } from './find/project.ts';

const HELP = `Where something is, without reading files. It looks at the code as it is now.

  node tools/find.ts password reset      files about these words, best first, with what they give
  node tools/find.ts settleApprovals     one function or type: where, what it says, who uses it, its tests
  node tools/find.ts packages/web/src/state/session.ts     one file: what it gives, takes, and who uses it
  node tools/find.ts packages/server/src/access            one folder: a line for each file`;

const given = process.argv.slice(2).map((one) => one.replaceAll('\\', '/').replace(/^\.\/|\/$/g, ''));
const [first] = given;
if (first === undefined || first === '--help') console.log(HELP);
else {
  const project = readAll();
  const one = given.length === 1 ? first : '';
  const ways = [() => aboutFile(project, one), () => (one.includes('/') || ['packages', 'tools'].includes(one) ? aboutFolder(project, one) : []), () => aboutName(project, one), () => aboutWords(project, given)];
  let answer: string[] = [];
  for (const way of ways) if (answer.length === 0) answer = way();
  console.log(answer.join('\n').trimEnd() || 'Nothing. Try other words, or one word less.');
}
