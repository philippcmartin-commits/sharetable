import { cutShort } from '../model/cutShort.ts';

export function tableNameFromFile(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '');
  const dot = base.lastIndexOf('.');
  const withoutExt = dot > 0 ? base.slice(0, dot) : base;
  const name = withoutExt.trim();
  // The app knows both names again, on the server and in the browser, so they are the same in every language: no text
  return name === '' ? 'Import' : cutShort(name, 255);
}

/** Column names from the header row, with unique sensible names where one is empty or repeated. */
export function uniqueColumnNames(header: readonly string[] | null, width: number): string[] {
  const used = new Set<string>();
  const names: string[] = [];
  for (let index = 0; index < width; index += 1) {
    const raw = (header?.[index] ?? '').trim();
    // no text
    const wanted = raw === '' ? `Column ${index + 1}` : cutShort(raw, 255);
    let name = wanted;
    let next = 2;
    while (used.has(name.toLowerCase())) {
      name = `${cutShort(wanted, 244)} (${next})`;
      next += 1;
    }
    used.add(name.toLowerCase());
    names.push(name);
  }
  return names;
}
