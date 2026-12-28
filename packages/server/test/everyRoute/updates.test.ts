import { everyRoute, installation, own } from './matrix.ts';

everyRoute({
  // Whoever has only interfaces learns nothing about the installation, and it looks as if there were no such page.
  readNews: { expected: { ...own({ reads: true }), outsider: 'notFound', shutOut: 'notFound', pageOnly: 'notFound' }, request: () => ['/whats-new'] },
  readUpdates: { expected: installation('settings'), request: () => ['/updates'] },
  // Nobody is asked: this copy names no project.
  lookForUpdates: { alone: true, through: 'conflict', expected: installation('settings'), request: () => ['/updates/look', {}] },
});
