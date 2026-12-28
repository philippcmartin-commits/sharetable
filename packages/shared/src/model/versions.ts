/** The three numbers at the beginning, so that "0.3.1-ours.2" counts as 0.3.1. null: this is no version. */
function versionNumbers(version: string): [number, number, number] | null {
  const found = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:-[A-Za-z0-9.-]+)?$/.exec(version);
  return found ? [Number(found[1]), Number(found[2]), Number(found[3])] : null;
}
/** Above 0: the first one is newer. What is no version is older than all others. */
export function compareVersions(one: string, other: string): number {
  const [major, minor, repair] = versionNumbers(one) ?? [-1, 0, 0];
  const [otherMajor, otherMinor, otherRepair] = versionNumbers(other) ?? [-1, 0, 0];
  return major - otherMajor || minor - otherMinor || repair - otherRepair;
}
/** "0.3.1" only repairs "0.3.0" (decision 023). */
export function isSameLine(one: string, other: string): boolean {
  const [first, second] = [versionNumbers(one), versionNumbers(other)];
  return first !== null && second !== null && first[0] === second[0] && first[1] === second[1];
}
