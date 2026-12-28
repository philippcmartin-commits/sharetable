import { describe, expect, it } from 'vitest';
import { INSTALLATION_PERMISSIONS, SCOPED_PERMISSIONS } from '@sharetable/shared';
import { PERMISSION_TEXTS } from '../../src/admin/permissionTexts.ts';

describe('permission texts', () => {
  it('has a label and a sentence for every permission, and nothing else', () => {
    const all = [...SCOPED_PERMISSIONS, ...INSTALLATION_PERMISSIONS];
    expect(Object.keys(PERMISSION_TEXTS).sort()).toEqual([...all].sort());
    for (const permission of all) {
      expect(PERMISSION_TEXTS[permission].label).not.toBe('');
      expect(PERMISSION_TEXTS[permission].text).not.toBe('');
    }
  });
});
