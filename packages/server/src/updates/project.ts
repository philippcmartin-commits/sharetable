import { textAt } from '../moving/airtable/loose.ts';

/** Where the project lies on GitHub. */
export interface Project { owner: string; name: string }

/**
 * From `repository` of a `package.json`, in the ways npm knows: "owner/name", "github:owner/name", an address, or an object with `url`. null: missing, not on GitHub, or anything unexpected.
 * Only the two names are taken, and every address is made from them here.
 */
export function projectIn(manifest: unknown): Project | null {
  const text = textAt(manifest, 'repository') ?? textAt(manifest, 'repository', 'url') ?? '';
  const [, owner, name] = /^(?:github:|(?:git\+)?https:\/\/github\.com\/)?([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(text) ?? [];
  return owner && name && !/^\.+$/.test(name) ? { owner, name } : null;
}
export const pageOf = ({ owner, name }: Project): string => `https://github.com/${owner}/${name}`;
