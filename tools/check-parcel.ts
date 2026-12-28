import { existsSync } from 'node:fs';
import { checkParcel } from '../packages/server/src/app/checkParcel.ts';

/** For whoever writes a parcel, a person or an AI: `node tools/check-parcel.ts <folder or zip>`. See docs/writing-a-parcel.md. */
const [path] = process.argv.slice(2);
if (path === undefined || !existsSync(path)) {
  console.error(path === undefined ? 'Say which one: node tools/check-parcel.ts <folder or zip>' : `There is no ${path}`);
  process.exit(2);
}
const { isGood, lines } = await checkParcel(path);
console.log(lines.join('\n'));
process.exit(isGood ? 0 : 1);
