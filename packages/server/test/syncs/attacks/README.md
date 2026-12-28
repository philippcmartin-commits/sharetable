# Attacks on links between synced bases

Written by a tester who didn't build syncs (2026-12-27, brief: links in syncs, names that follow). They found eight holes, which are closed since. A test that fails here shows that one is open again.

| File | Tries to |
|---|---|
| `anotherShape.test.ts` | Get values into a copy that its keeper, or whoever changes the sync, may not see in full, by changing how a field goes along |
| `circles.test.ts` | Let two syncs feed each other without an end |
| `waiting.test.ts` | Make everybody wait with one saved record |
| `namesAround.test.ts` | Learn from a link that follows names, break it with odd names, and lose links or records without a word |
| `random.test.ts` | Change syncs, links and records in an odd order, until something never comes to rest |
| `secondLook.test.ts` | Get past the fixes: lose the mark of a stranger on the way into the copy, and get names once a sync beside rests or ends |
| `again.test.ts` | Let the count of a circle begin again, by an automation that is part of it and by a person who keeps typing |
