import { MANIFEST_FILE } from '@sharetable/shared';
import type { ExtensionFiles } from '@sharetable/shared';

// no text
const CODE = `export default function Extension() {
  return <p className="p-4">Hello from your extension</p>;
}
`;
/** What a new extension begins with, so that it can be published right away. */
export const starterFiles = ({ name, description }: { name: string; description: string }): ExtensionFiles => [
  { path: MANIFEST_FILE, text: `${JSON.stringify({ name: name.slice(0, 120), description: description.slice(0, 2000), needs: { tables: [], settings: [] } }, null, 2)}\n` }, { path: 'App.tsx', text: CODE },
];
