import { describe, expect, it } from 'vitest';
import { AI_GROUPS, DEFAULT_AI_SETTINGS } from '@sharetable/shared';
import type { AiSettings } from '@sharetable/shared';
import { groupNote, othersChanged, shownSwitches, switchChanges } from '../../src/admin/aiForm.ts';

const saved = (groups: Partial<AiSettings['groups']> = {}, isOn = false): AiSettings => ({ ...DEFAULT_AI_SETTINGS, isOn, groups: { ...DEFAULT_AI_SETTINGS.groups, ...groups } });

describe('the switches for AI', () => {
  it('sends only what was moved, so what others changed stays', () => {
    expect(switchChanges(saved(), {})).toBeNull();
    expect(switchChanges(saved(), { isOn: false, read: true })).toBeNull();
    expect(switchChanges(saved(), { isOn: true })).toEqual({ isOn: true });
    expect(switchChanges(saved(), { records: false, publishing: true })).toEqual({ groups: { records: false, publishing: true } });
    // Every one of them can be saved.
    for (const group of AI_GROUPS) expect(switchChanges(saved(), { [group]: !saved().groups[group] })).toEqual({ groups: { [group]: !saved().groups[group] } });
  });
  it('takes scripts away together with automations, and gives them back as long as nothing is saved', () => {
    const both = saved({ scripts: true });
    expect(shownSwitches(both, { automations: false })).toMatchObject({ automations: false, scripts: false });
    expect(switchChanges(both, { automations: false })).toEqual({ groups: { automations: false, scripts: false } });
    expect(shownSwitches(both, { automations: true }).scripts).toBe(true);
    expect(switchChanges(saved({ automations: false }), { scripts: true, automations: true })).toEqual({ groups: { automations: true, scripts: true } });
  });
  it('never shows scripts as on while they can\'t be used, and doesn\'t call that a change', () => {
    const odd = saved({ automations: false, scripts: true });
    expect(shownSwitches(odd, {}).scripts).toBe(false);
    expect(switchChanges(odd, {})).toBeNull();
  });
  it('notices what somebody else changed, and only that', () => {
    const seen = saved({ scripts: true });
    expect(othersChanged(seen, { isOn: true }, saved({ scripts: true }, true))).toBe(false);
    expect(othersChanged(seen, { automations: false }, saved({ automations: false }))).toBe(false);
    expect(othersChanged(seen, { isOn: true }, saved({ scripts: true, publishing: true }, true))).toBe(true);
    expect(othersChanged(seen, {}, saved({ scripts: true }, true))).toBe(true);
  });
  it('says what a group is worth without another one', () => {
    const note = (group: (typeof AI_GROUPS)[number], groups: Partial<AiSettings['groups']>) => groupNote(group, shownSwitches(saved(groups), {}));
    for (const group of AI_GROUPS) expect(note(group, {})).toBeNull();
    expect(note('read', { read: false })).toMatch(/can’t find anything/);
    expect(note('publishing', { publishing: true, automations: false })).toMatch(/pages only/);
    expect(note('publishing', { automations: false })).toBeNull();
    expect(note('scripts', { automations: false })).toMatch(/together with “Automations”/);
  });
});
