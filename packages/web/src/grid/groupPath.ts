import type { ListGroup } from '@sharetable/shared';

/** The group with all groups around it, the outermost first. */
export function groupPath(groups: readonly ListGroup[], group: ListGroup): ListGroup[] {
  const path = [group];
  for (let at = groups.indexOf(group) - 1; at >= 0 && (path[0]?.level ?? 0) > 0; at -= 1) {
    const one = groups[at];
    if (one && one.level < (path[0]?.level ?? 0)) path.unshift(one);
  }
  return path;
}
