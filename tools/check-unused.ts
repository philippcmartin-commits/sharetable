import { posix } from 'node:path';
import { parseSync } from 'oxc-parser';
import { projectFiles, readProject, report } from './files.ts';
import { KNOWN_UNUSED } from './knownUnused.ts';

/** Folders and files of phases that are not built yet. Their files are not checked, so unfinished work is not reported. */
const SKIP_FOLDERS: readonly string[] = [];
/** The files this check looks at: everything under a package's src, and the tools. */
const CHECKED = /^(?:packages\/[^/]+\/src|tools)\//;
const SCRIPT = /\.[cm]?[jt]sx?$/;
const IS_TEST = /\/test\//;
/** A path with a file ending, as it stands in a config file, a command, or the text of a script. */
const MENTIONED = /(?:packages|tools)\/[\w./-]+\.\w+/g;

interface Taken { file: string; target: string; name: string; local: string }
interface Reexport { file: string; target: string; kind: 'name' | 'space' | 'all'; imported: string; exported: string }

const files = projectFiles();
const known = new Set(files);
const problems: string[] = [];

/** What a package offers under its name and under paths below it: the files its own package.json points to. */
const mains = new Map<string, string>();
for (const path of files.filter((p) => /^packages\/[^/]+\/package\.json$/.test(p))) {
  const pkg = JSON.parse(readProject(path)) as { name?: string; exports?: Record<string, string> };
  for (const [below, file] of Object.entries(pkg.exports ?? {})) if (pkg.name !== undefined) mains.set(`${pkg.name}${below.slice(1)}`, posix.join(posix.dirname(path), file));
}

/** Where an import goes. Null when it leaves the project. */
function resolve(from: string, asked: string): string | null {
  const plain = asked.split('?')[0] ?? '';
  if (plain.startsWith('.')) {
    const joined = posix.normalize(posix.join(posix.dirname(from), plain));
    if (known.has(joined)) return joined;
    return ['.ts', '.tsx', '/index.ts'].map((end) => joined + end).find((p) => known.has(p)) ?? null;
  }
  if (plain.startsWith('@sharetable/')) {
    const main = mains.get(plain);
    if (main !== undefined) return main;
    const rest = plain.slice(12);
    return known.has(`packages/${rest}`) ? `packages/${rest}` : null;
  }
  return null;
}

/** The files a Vite `import.meta.glob` pattern stands for. Only `*` is read as a wildcard. */
function globTargets(from: string, pattern: string): string[] {
  const joined = posix.normalize(posix.join(posix.dirname(from), pattern));
  if (!pattern.includes('*')) return known.has(joined) ? [joined] : [];
  const regex = new RegExp(`^${joined.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*')}$`);
  return [...known].filter((p) => regex.test(p));
}

interface Parsed { source: string; result: ReturnType<typeof parseSync> }
const parsed = new Map<string, Parsed>();
/** For every file: its export names, and the local name each one is made from. */
const offered = new Map<string, Map<string, string | null>>();
const loads: { file: string; target: string }[] = [];
const taken: Taken[] = [];
const spaces: { file: string; local: string; target: string }[] = [];
const reexports: Reexport[] = [];
const globbed: { file: string; target: string }[] = [];

for (const path of files.filter((p) => SCRIPT.test(p))) {
  const source = readProject(path);
  const result = parseSync(path, source);
  if (result.errors.length > 0) {
    problems.push(`${path}: cannot be read: ${result.errors[0]?.message ?? ''}`);
    continue;
  }
  parsed.set(path, { source, result });
  const importsHere = new Map<string, { target: string; name: string }>();
  for (const statement of result.module.staticImports) {
    const target = resolve(path, statement.moduleRequest.value);
    if (target === null) continue;
    loads.push({ file: path, target });
    for (const entry of statement.entries) {
      if (entry.importName.kind === 'NamespaceObject') spaces.push({ file: path, local: entry.localName.value, target });
      else {
        const name = entry.importName.kind === 'Default' ? 'default' : entry.importName.name ?? '';
        if (name === '') continue;
        taken.push({ file: path, target, name, local: entry.localName.value });
        importsHere.set(entry.localName.value, { target, name });
      }
    }
  }
  for (const one of result.module.dynamicImports) {
    // The border check refuses dynamic imports it cannot read, so every one of them is plain text here.
    const plain = /^(['"])(.*)\1$/.exec(source.slice(one.moduleRequest.start, one.moduleRequest.end))?.[2] ?? '';
    const target = plain === '' ? null : resolve(path, plain);
    if (target !== null) { loads.push({ file: path, target }); taken.push({ file: path, target, name: 'default', local: '' }); }
  }
  // Vite loads files through `import.meta.glob` that no import names. What it reads from them is not written
  // down, so every export of such a file counts as used.
  for (const found of source.matchAll(/import\.meta\.glob[^(]*\(\s*(['"])([^'"]+)\1/g)) {
    for (const target of globTargets(path, found[2] ?? '')) globbed.push({ file: path, target });
  }

  const mine: Map<string, string | null> = new Map();
  offered.set(path, mine);
  for (const statement of result.module.staticExports) {
    for (const entry of statement.entries) {
      const exported = entry.exportName.kind === 'Default' ? 'default' : entry.exportName.name;
      const target = entry.moduleRequest === null ? null : resolve(path, entry.moduleRequest.value);
      if (target !== null) loads.push({ file: path, target });
      if (entry.importName.kind === 'AllButDefault') { reexports.push({ file: path, target: target ?? '', kind: 'space', imported: '', exported: '' }); continue; }
      if (entry.importName.kind === 'All') { reexports.push({ file: path, target: target ?? '', kind: 'all', imported: '', exported: exported ?? '' }); continue; }
      if (exported === null) continue;
      const local = entry.localName.kind === 'Name' ? entry.localName.name : null;
      mine.set(exported, local);
      const imported = entry.importName.name ?? '';
      if (target !== null && imported !== '') reexports.push({ file: path, target, kind: 'name', imported, exported });
      else if (local !== null && importsHere.has(local)) {
        // `import { a } from '...'; export { a };` hands an import on, so the import is the real source.
        const origin = importsHere.get(local) ?? { target: '', name: '' };
        reexports.push({ file: path, target: origin.target, kind: 'name', imported: origin.name, exported });
      }
    }
  }
}

const tierOf = (file: string): 'product' | 'test' => (IS_TEST.test(file) ? 'test' : 'product');
/** "file|name" -> who uses it. Test is weaker than product: it never hides from the findings below. */
const used = new Map<string, 'product' | 'test'>();
const mark = (file: string, name: string, tier: 'product' | 'test'): boolean => {
  const key = `${file}|${name}`;
  const old = used.get(key);
  if (old === 'product' || (old === 'test' && tier === 'test')) return false;
  used.set(key, tier);
  return true;
};

for (const one of taken) if (one.file !== one.target) mark(one.target, one.name, tierOf(one.file));
for (const { file, target } of globbed) {
  loads.push({ file, target });
  const names = offered.get(target);
  if (names !== undefined) for (const name of names.keys()) mark(target, name, tierOf(file));
}
for (const one of spaces) {
  // A namespace is read as `ns.name`, as `ns['name']`, or handed on as a whole. Only the first says which names are read.
  const source = parsed.get(one.file)?.source ?? '';
  const names = offered.get(one.target);
  if (names === undefined) continue;
  const tier = tierOf(one.file);
  const local = one.local.replace(/\$/g, '\\$');
  const dotted = [...source.matchAll(new RegExp(`(?<![\\w$])${local}\\.([A-Za-z_$][\\w$]*)`, 'g'))].map((found) => found[1] ?? '');
  const brackets = [...source.matchAll(new RegExp(`(?<![\\w$])${local}\\[`, 'g'))].length;
  if (dotted.length === 0 && brackets === 0) { for (const name of names.keys()) mark(one.target, name, tier); continue; }
  for (const name of dotted) mark(one.target, name, tier);
  if (brackets > 0) for (const name of names.keys()) mark(one.target, name, tier);
}

// A re-export does not use a name by itself, it only passes a use on. Names of `packages/shared/src/index.ts`
// therefore count as used only when somebody imports them from '@sharetable/shared' or from the file itself.
for (let changed = true; changed;) {
  changed = false;
  for (const edge of reexports) {
    const names = offered.get(edge.target);
    if (names === undefined) continue;
    if (edge.kind === 'name') {
      const tier = used.get(`${edge.file}|${edge.exported}`);
      if (tier !== undefined && mark(edge.target, edge.imported, tier)) changed = true;
    } else if (edge.kind === 'space') {
      for (const name of names.keys()) {
        const tier = used.get(`${edge.file}|${name}`);
        if (name !== 'default' && tier !== undefined && mark(edge.target, name, tier)) changed = true;
      }
    } else {
      const tier = used.get(`${edge.file}|${edge.exported}`);
      if (tier !== undefined) for (const name of names.keys()) if (mark(edge.target, name, tier)) changed = true;
    }
  }
}

/** Files that run on their own: what the package.json files name, the package index files, the page of the web app. */
const entries = new Set<string>();
for (const path of files.filter((p) => p === 'package.json' || /^packages\/[^/]+\/package\.json$/.test(p))) {
  for (const found of readProject(path).match(MENTIONED) ?? []) if (known.has(found)) entries.add(found);
}
for (const main of mains.values()) if (known.has(main)) entries.add(main);
for (const found of readProject('packages/web/index.html').matchAll(/(?:src|href)="\/?(src\/[\w./-]+)"/g)) {
  const path = `packages/web/${found[1] ?? ''}`;
  if (known.has(path)) entries.add(path);
}
// A file that runs on its own names the files it starts, like the tools that check-all runs.
for (let growing = true; growing;) {
  growing = false;
  for (const path of [...entries]) {
    for (const found of (parsed.get(path)?.source ?? readProject(path)).match(MENTIONED) ?? []) {
      if (known.has(found) && SCRIPT.test(found) && !entries.has(found)) { entries.add(found); growing = true; }
    }
  }
}

const loadsBy = new Map<string, string[]>();
for (const { file, target } of loads) loadsBy.set(file, [...(loadsBy.get(file) ?? []), target]);
const reached = new Set(entries);
const queue = [...entries];
while (queue.length > 0) for (const next of loadsBy.get(queue.pop() ?? '') ?? []) if (!reached.has(next)) { reached.add(next); queue.push(next); }

const codeOnly = new Map<string, string>();
/** The source with imports, exports, comments, texts and words behind a dot taken out, so only real uses of a name stay. */
function wordsOf(path: string): string {
  const kept = codeOnly.get(path);
  if (kept !== undefined) return kept;
  const entry = parsed.get(path);
  if (entry === undefined) return '';
  const spans: [number, number][] = [];
  const { module } = entry.result;
  for (const statement of module.staticImports) spans.push([statement.start, statement.end]);
  for (const statement of module.staticExports) {
    // A declaration export is blanked only up to its keyword: the body can use other names of the file.
    const isList = /^export\s*[{*]/.test(entry.source.slice(statement.start, statement.end));
    spans.push(isList ? [statement.start, statement.end] : [statement.start, statement.start + 'export'.length]);
  }
  for (const one of module.dynamicImports) spans.push([one.moduleRequest.start, one.moduleRequest.end]);
  for (const note of entry.result.comments) spans.push([note.start, note.end]);
  visit(entry.result.program, (node) => {
    // Texts are not uses of a name; the `${...}` parts of a template are, so only its text pieces go out.
    if (node.type === 'StringLiteral' || node.type === 'TemplateElement' || node.type === 'JSXText') spans.push([Number(node.start), Number(node.end)]);
    // `thing.name` is a use of `thing`, not of a name `name`.
    if (node.type === 'MemberExpression' && node['computed'] === false) {
      const property = node['property'] as Node;
      if (typeof property.start === 'number' && typeof property.end === 'number') spans.push([property.start, property.end]);
    }
  });
  // `split('')` gives the same single units as the positions of the parser.
  const letters = entry.source.split('');
  for (const [start, end] of spans) for (let at = start; at < end; at += 1) letters[at] = ' ';
  const text = letters.join('');
  codeOnly.set(path, text);
  return text;
}

function usedInOwnFile(path: string, name: string): boolean {
  const local = offered.get(path)?.get(name);
  if (local === undefined || local === null) return false;
  const count = [...wordsOf(path).matchAll(new RegExp(`(?<![\\w$])${local.replace(/\$/g, '\\$')}(?![\\w$])`, 'g'))].length;
  // One appearance is only the making of the name, a second one is a real use in the file.
  return count >= 2;
}

// Files with only types for the compiler (`.d.ts`) are found by it and imported by nobody.
const checkedFiles = files.filter((p) => CHECKED.test(p) && SCRIPT.test(p) && !p.endsWith('.d.ts') && !SKIP_FOLDERS.some((folder) => p.startsWith(folder)));
for (const path of checkedFiles) {
  if (!reached.has(path)) problems.push(`${path}: nothing that runs reaches this file`);
  const names = offered.get(path);
  if (names === undefined) continue;
  for (const name of names.keys()) {
    const tier = used.get(`${path}|${name}`);
    if (KNOWN_UNUSED.has(`${path}|${name}`)) {
      if (tier === 'product') problems.push(`${path}: "${name}" is used now, take it out of KNOWN_UNUSED`);
      continue;
    }
    if (tier === 'product') continue;
    const shown = name === 'default' ? 'the default export' : `"${name}"`;
    if (tier === 'test') {
      // Tests are allowed to be the only users, as long as the file itself uses the name too.
      if (!usedInOwnFile(path, name)) problems.push(`${path}: only tests use ${shown}`);
    } else if (usedInOwnFile(path, name)) problems.push(`${path}: ${shown} is used only in its own file, it should lose "export"`);
    else problems.push(`${path}: nothing uses ${shown}`);
  }
}

let modules = 0;
for (const path of files.filter((p) => p.endsWith('.module.css'))) {
  modules += 1;
  // Comments, :global(...) and url(...) cannot hold a class of this module.
  const text = readProject(path).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/:global\([^)]*\)/g, ' ').replace(/\burl\([^)]*\)/g, ' ');
  const classes = new Set([...text.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((found) => found[1] ?? ''));
  const asked = new Map<string, string>();
  let built = false;
  for (const one of taken) {
    if (one.target !== path || one.name !== 'default') continue;
    const source = parsed.get(one.file)?.source ?? '';
    const local = one.local.replace(/\$/g, '\\$');
    for (const found of source.matchAll(new RegExp(`(?<![\\w$])${local}\\[([^\\]]*)\\]`, 'g'))) {
      const plain = /^(['"])([\w-]+)\1$/.exec((found[1] ?? '').trim());
      // A name put together at run time can be any class of the module, so then all of them count as used.
      if (plain === null) built = true;
      else asked.set(plain[2] ?? '', one.file);
    }
    for (const found of source.matchAll(new RegExp(`(?<![\\w$])${local}\\.([A-Za-z_][\\w-]*)`, 'g'))) asked.set(found[1] ?? '', one.file);
  }
  if (!built) for (const name of classes) if (!asked.has(name)) problems.push(`${path}: the class "${name}" is used by no file`);
  for (const [name, file] of asked) if (!classes.has(name)) problems.push(`${file}: uses the class "${name}", which ${path} does not have`);
}

report('unused', problems, `${checkedFiles.length} checked files, ${modules} style modules`);

interface Node { type: string; [key: string]: unknown }
function visit(value: unknown, look: (node: Node) => void): void {
  if (Array.isArray(value)) { for (const item of value) visit(item, look); return; }
  if (typeof value !== 'object' || value === null) return;
  if ('type' in value && typeof value.type === 'string') look(value as Node);
  for (const child of Object.values(value)) visit(child, look);
}
