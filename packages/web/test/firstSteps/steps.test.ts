import { describe, expect, it } from 'vitest';
import type { BackupFolder } from '@sharetable/shared';
import { stateOf, stepAfter, stepAt, stepBefore, stepsFor } from '../../src/firstSteps/steps.ts';
import type { Facts } from '../../src/firstSteps/steps.ts';

const folder: BackupFolder = { path: 'E:\\Backups', lastGood: null, copies: 0, damagedCopies: 0, filesMissing: 0, problem: null, freeBytes: null, openElsewhere: false };
const good: BackupFolder = { ...folder, lastGood: { at: '2026-01-01T00:00:00.000Z', bytes: 1, encrypted: false } };
const failed: BackupFolder = { ...good, problem: { reason: 'noSpace', since: '2026-01-02T00:00:00.000Z', lastTry: '2026-01-02T00:00:00.000Z' } };
const NEW: Facts = {
  network: { network: { kind: 'off' }, addresses: [], problem: null, authority: null, joinLink: null }, awake: 'off', workspaces: 0,
  backups: { folders: [], keep: 7, hour: 2, hasPassword: false, leftOut: null, running: null, warnings: [], restored: null },
};
const network = (more: Partial<Facts['network']>): Facts => ({ ...NEW, network: { ...NEW.network, network: { kind: 'certificate', port: 4343 }, ...more } });
const withFolders = (...folders: BackupFolder[]): Facts => ({ ...NEW, backups: { ...NEW.backups, folders } });

describe('the first steps', () => {
  it('are those that fit the computer and the rights', () => {
    expect(stepsFor('me', true)).toEqual(['account', 'backups', 'workspace']);
    expect(stepsFor('others', true)).toEqual(['account', 'others', 'backups', 'workspace']);
    expect(stepsFor('always', true)).toEqual(['account', 'others', 'awake', 'backups', 'workspace']);
    expect(stepsFor('others', false)).toEqual(['account', 'others', 'backups']);
  });
  it('on a new server only the account is done', () => {
    expect(stepsFor('always', true).map((step) => stateOf(step, NEW))).toEqual(['done', 'open', 'open', 'open', 'open']);
    expect(stateOf('workspace', { ...NEW, workspaces: null })).toBe('open');
  });
  it('the network is done only when the door is open and there is a link', () => {
    expect(stateOf('others', network({}))).toBe('begun');
    expect(stateOf('others', network({ problem: 'portUsed' }))).toBe('begun');
    expect(stateOf('others', network({ addresses: ['https://pc:4400'], joinLink: 'https://pc:4400/join#1...' }))).toBe('begun');
    expect(stateOf('others', network({ addresses: ['https://pc:4343'], joinLink: 'https://pc:4343/join#1...' }))).toBe('done');
  });
  it('a folder is no backup, and one that failed last isn’t either', () => {
    expect([withFolders(folder), withFolders(failed), withFolders(good), withFolders(folder, good)].map((facts) => stateOf('backups', facts))).toEqual(['begun', 'begun', 'done', 'done']);
  });
  it('staying awake is done only when the system has agreed', () => {
    expect((['off', 'asked', 'notPossible', 'on'] as const).map((awake) => stateOf('awake', { ...NEW, awake }))).toEqual(['open', 'begun', 'begun', 'done']);
  });
  it('one follows the other, and an unknown one in the address leads to the first', () => {
    const steps = stepsFor('me', true);
    expect([null, 'nothing', 'others', 'account'].map((wanted) => stepAt(steps, wanted))).toEqual(['backups', 'backups', 'backups', 'backups']);
    expect([stepAt(steps, 'workspace'), stepAt(steps, 'end')]).toEqual(['workspace', 'end']);
    expect([stepAfter(steps, 'backups'), stepAfter(steps, 'workspace')]).toEqual(['workspace', 'end']);
    expect([stepBefore(steps, 'backups'), stepBefore(steps, 'workspace'), stepBefore(steps, 'end')]).toEqual([null, 'backups', 'workspace']);
  });
});
