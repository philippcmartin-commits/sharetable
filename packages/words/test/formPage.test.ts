import { expect, it } from 'vitest';
import { formLists } from '../../../tools/texts/formPage.ts';

it('finds the words that the page of a form needs, and none of what is only loaded later', () => {
  const files: Record<string, string> = {
    'packages/web/src/main.tsx': "import { t } from '@sharetable/shared';\nimport { startLanguage } from './state/language.ts';\nconst app = () => import('./shell/App.tsx');",
    'packages/web/src/state/language.ts': '',
    'packages/web/src/shell/App.tsx': '',
    'packages/web/src/forms/open/OpenPage.tsx': "import type { Store } from '../../view/View.ts';\nimport {\n  Loading,\n} from '../../parts/Loading.tsx';",
    'packages/web/src/parts/Loading.tsx': "import { Icon } from './Icon.tsx';", 'packages/web/src/parts/Icon.tsx': '', 'packages/web/src/view/View.ts': '',
  };
  const lists = ['server/mail', 'shared/model', 'web/forms', 'web/main', 'web/parts', 'web/shell', 'web/state', 'web/view'];
  expect(formLists(lists, (path) => files[path] ?? '', Object.keys(files))).toEqual(['shared/model', 'web/forms', 'web/main', 'web/parts', 'web/state']);
});
