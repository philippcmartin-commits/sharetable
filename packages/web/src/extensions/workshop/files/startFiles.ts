import cardsApp from '@toastable/extension-kit/examples/cards/App.tsx?raw';
import cardsNeeds from '@toastable/extension-kit/examples/cards/extension.json?raw';
import clientApp from '@toastable/extension-kit/examples/client-dashboard/App.tsx?raw';
import clientNeeds from '@toastable/extension-kit/examples/client-dashboard/extension.json?raw';
import clientParts from '@toastable/extension-kit/examples/client-dashboard/parts.tsx?raw';
import clientProjects from '@toastable/extension-kit/examples/client-dashboard/Projects.tsx?raw';
import clientReviews from '@toastable/extension-kit/examples/client-dashboard/Reviews.tsx?raw';
import clientStyles from '@toastable/extension-kit/examples/client-dashboard/styles.css?raw';
import clientWishes from '@toastable/extension-kit/examples/client-dashboard/Wishes.tsx?raw';
import numbersApp from '@toastable/extension-kit/examples/numbers/App.tsx?raw';
import numbersNeeds from '@toastable/extension-kit/examples/numbers/extension.json?raw';
import dueApp from '@toastable/extension-kit/example/App.tsx?raw';
import dueNeeds from '@toastable/extension-kit/example/extension.json?raw';
import dueNew from '@toastable/extension-kit/example/NewTask.tsx?raw';
import dueStyles from '@toastable/extension-kit/example/styles.css?raw';
import dueTask from '@toastable/extension-kit/example/Task.tsx?raw';
import type { ExtensionFiles } from '@toastable/shared';

/** Whole extensions to begin with. They are part of the kit, whose tests check them. */
export const EXAMPLE_FILES: Readonly<Record<'due' | 'cards' | 'numbers' | 'client', ExtensionFiles>> = {
  due: [{ path: 'extension.json', text: dueNeeds }, { path: 'App.tsx', text: dueApp }, { path: 'Task.tsx', text: dueTask }, { path: 'NewTask.tsx', text: dueNew }, { path: 'styles.css', text: dueStyles }],
  cards: [{ path: 'extension.json', text: cardsNeeds }, { path: 'App.tsx', text: cardsApp }],
  numbers: [{ path: 'extension.json', text: numbersNeeds }, { path: 'App.tsx', text: numbersApp }],
  client: [
    { path: 'extension.json', text: clientNeeds }, { path: 'App.tsx', text: clientApp }, { path: 'Projects.tsx', text: clientProjects }, { path: 'Reviews.tsx', text: clientReviews }, { path: 'Wishes.tsx', text: clientWishes },
    { path: 'parts.tsx', text: clientParts }, { path: 'styles.css', text: clientStyles },
  ],
};
