import { posix } from 'node:path';
import { parseSync } from 'oxc-parser';
import { isCode, projectFiles, readProject, report } from './files.ts';

/** Server folders from top to bottom. A folder may import from itself and from those after it. */
const SERVER_ORDER = ['app', 'handlers', 'mcp', 'http', 'live', 'updates', 'moving', 'automation', 'syncs', 'mail', 'backup', 'network', 'sso', 'accounts', 'access', 'data', 'formula', 'language', 'outgoing', 'time', 'db'];
const DB = 'packages/server/src/db/';
const MAY_USE_DATABASE = [DB, 'packages/server/src/data/', 'packages/server/test/'];
const FORBIDDEN_NAMES = /(^|\/)(utils?|helpers?|misc|common)\.(ts|tsx)$/;
const SCRIPT = /\.[cm]?[jt]sx?$/;
/** Ways to load a module that the parser does not list as imports. */
const HIDDEN_LOADING = new Set(['createRequire', 'getBuiltinModule', 'binding', '_linkedBinding', 'dlopen']);
/** Opens the database at the start and hands it to `src/data`. */
const ROOT_FILE = 'packages/server/src/app/dataFolder.ts';
/** Only a lock on a file. The setup program needs the same one, so that it never touches the data of a running server. */
const LOCK = `${DB}lock.ts`;
/** Only looks, without writing, whether a file has the tables of a ShareTable. The setup has to know that before a server may start. Its tests make such files. */
const LOOKS_AT_TABLES = ['packages/setup/src/tables.ts', 'packages/setup/test/'];

export function bordersBroken(path: string, source: string): string[] {
  const problems: string[] = [];
  const say = (text: string) => problems.push(`${path}: ${text}`);
  if (FORBIDDEN_NAMES.test(path)) say('the name does not say the topic');
  if (!SCRIPT.test(path) || !path.startsWith('packages/')) return problems;

  const { program, module, errors } = parseSync(path, source);
  if (errors.length > 0) say(`cannot be read: ${errors[0]?.message ?? ''}`);
  const database = (target: string) => target === 'sqlite' || (/sqlite/i.test(target) && !target.startsWith('packages/')) || target.startsWith(DB);
  const resolve = (target: string) => (target.startsWith('.') ? posix.normalize(posix.join(posix.dirname(path), target)) : target);

  const reexports = module.staticExports.flatMap((statement) => statement.entries.flatMap((entry) => (entry.moduleRequest ? [entry.moduleRequest.value] : [])));
  const imports = module.staticImports.map((statement) => statement.moduleRequest.value);
  for (const { moduleRequest } of module.dynamicImports) {
    const text = source.slice(moduleRequest.start, moduleRequest.end);
    const plain = /^(['"`])([^'"`$]*)\1$/.exec(text)?.[2];
    if (plain === undefined) say(`import(${text}) must be a plain text, so this check can read it`);
    else imports.push(plain);
  }
  const product = /^packages\/(server|shared|web)\/src\//.test(path);
  // Names that came from the database code. They may be used in src/data, but not handed on.
  const fromDatabase = new Set(module.staticImports.filter((statement) => database(resolve(statement.moduleRequest.value)))
    .flatMap((statement) => statement.entries.filter((entry) => !entry.isType).map((entry) => entry.localName.value)));
  visit(program, (node) => {
    const called = node.type === 'CallExpression' ? node['callee'] as Node : null;
    if (product && ((called?.type === 'Identifier' && called['name'] === 'require') || (node.type === 'Identifier' && HIDDEN_LOADING.has(String(node['name']))))) {
      say('loads a module in a way this check cannot follow. Use import.');
    }
    if (path.startsWith(DB) || path === ROOT_FILE || fromDatabase.size === 0) return;
    const handedOn = node.type === 'ExportDefaultDeclaration' ? [node['declaration'] as Node]
      : node.type === 'ExportSpecifier' ? [node['local'] as Node]
        : node.type === 'ExportNamedDeclaration' && (node['declaration'] as Node | null)?.type === 'VariableDeclaration'
          ? ((node['declaration'] as Node)['declarations'] as Node[]).map((declaration) => declaration['init'] as Node) : [];
    for (const value of handedOn) if (value?.type === 'Identifier' && fromDatabase.has(String(value['name']))) say(`passes the database on (${String(value['name'])})`);
  });

  for (const target of reexports) {
    if (database(resolve(target)) && !path.startsWith(DB) && path !== ROOT_FILE) say(`passes the database on (${target})`);
  }
  const from = serverFolder(path);
  if (from.name && from.rank < 0) say(`unknown server folder "${from.name}". Give it a place in SERVER_ORDER.`);
  for (const target of [...imports, ...reexports]) {
    const resolved = resolve(target);
    if (database(resolved) && path !== ROOT_FILE && !(resolved === LOCK && path.startsWith('packages/setup/')) && !(target === 'node:sqlite' && LOOKS_AT_TABLES.some((one) => path.startsWith(one))) && !MAY_USE_DATABASE.some((folder) => path.startsWith(folder))) {
      say(`uses the database directly (${target}). Go through src/data with an Actor.`);
    }
    const leavesPackage = resolved.startsWith('packages/') && !resolved.startsWith('packages/shared/');
    if (path.startsWith('packages/shared/src/') && (target.startsWith('node:') || target.startsWith('@sharetable/') || leavesPackage)) {
      say(`shared must not depend on Node or another package (${target})`);
    }
    if (path.startsWith('packages/web/') && (resolved.startsWith('packages/server') || target.startsWith('@sharetable/server'))) say(`the browser app imports server code (${target})`);
    // The reference is plain data. Everything else of the runner belongs to the server.
    if (path.startsWith('packages/web/') && /^(packages|@sharetable)\/script-runner(?!\/reference$)/.test(resolved)) say(`the browser app imports the script runner (${target})`);
    if (path.startsWith('packages/script-runner/') && (resolved.startsWith('packages/server') || target.startsWith('@sharetable/server'))) say(`the script runner imports server code (${target})`);
    const to = serverFolder(resolved);
    if (from.rank >= 0 && to.rank >= 0 && to.rank < from.rank) say(`${from.name} must not import from ${to.name}`);
  }
  return problems;
}
interface Node { type: string; [key: string]: unknown }
function visit(value: unknown, look: (node: Node) => void): void {
  if (Array.isArray(value)) { for (const item of value) visit(item, look); return; }
  if (typeof value !== 'object' || value === null) return;
  if ('type' in value && typeof value.type === 'string') look(value as Node);
  for (const child of Object.values(value)) visit(child, look);
}
function serverFolder(path: string): { name: string; rank: number } {
  const name = /^packages\/server\/src\/([^/]+)\//.exec(path)?.[1] ?? '';
  return { name, rank: SERVER_ORDER.indexOf(name) };
}

if (import.meta.main) {
  const files = projectFiles().filter((path) => isCode(path));
  report('borders', files.flatMap((path) => bordersBroken(path, readProject(path))), `${files.length} files`);
}
