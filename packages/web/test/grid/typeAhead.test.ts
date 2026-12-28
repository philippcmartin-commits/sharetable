import { describe, expect, it } from 'vitest';
import { TypeAhead } from '../../src/grid/typeAhead.ts';

const press = (ahead: TypeAhead, key: string, held: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}): boolean => ahead.onKey({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held });

describe('what is typed while a new record is on its way', () => {
  it('leaves all keys alone while nothing is awaited', () => {
    const ahead = new TypeAhead();
    expect([press(ahead, 'a'), press(ahead, 'Delete'), press(ahead, 'z', { ctrlKey: true })]).toEqual([false, false, false]);
    ahead.add('pasted');
    expect(ahead.take()).toBeNull();
  });
  it('keeps text, also pasted, and hands it over once', () => {
    const ahead = new TypeAhead();
    ahead.wait();
    for (const key of ['O', 'n', 'x', 'Backspace', 'e', ' ']) expect(press(ahead, key)).toBe(true);
    ahead.add('two');
    ahead.wait();
    expect(ahead.take()).toBe('One two');
    expect([ahead.isWaiting, ahead.take()]).toEqual([false, null]);
  });
  it('lets no key change or leave the cell chosen before', () => {
    const ahead = new TypeAhead();
    ahead.wait();
    for (const key of ['Enter', 'F2', 'Tab', 'Delete', 'Backspace', 'ArrowDown', 'Home']) expect(press(ahead, key), key).toBe(true);
    for (const key of ['d', 'z', 'y', 'a']) expect(press(ahead, key, { ctrlKey: true }), key).toBe(true);
    expect(ahead.take()).toBeNull();
  });
  it('lets the browser, the clipboard and another new record have their keys', () => {
    const ahead = new TypeAhead();
    ahead.wait();
    for (const key of ['r', 'c', 'v', 'x']) expect(press(ahead, key, { ctrlKey: true }), key).toBe(false);
    expect(press(ahead, 'Enter', { shiftKey: true })).toBe(false);
  });
  it('stops waiting with Escape', () => {
    const ahead = new TypeAhead();
    ahead.wait();
    press(ahead, 'a');
    expect(press(ahead, 'Escape')).toBe(true);
    expect([ahead.isWaiting, press(ahead, 'b')]).toEqual([false, false]);
  });
});
