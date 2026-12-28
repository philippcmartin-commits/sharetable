import { describe, expect, it } from 'vitest';
import { begin, record, redo, undo } from '../../src/drafts/history.ts';

describe('undo and redo', () => {
  it('goes back and forth, and names what it takes back', () => {
    let history = record(record(begin('one'), 'two', { label: 'first', at: 0 }), 'three', { label: 'second', at: 1 });
    expect(history.past.at(-1)?.label).toBe('second');
    history = undo(history);
    expect(history.now).toBe('two');
    expect(history.future.at(-1)?.label).toBe('second');
    history = undo(undo(history));
    expect(history.now).toBe('one');
    history = redo(redo(redo(history)));
    expect(history.now).toBe('three');
  });
  it('takes letters of one field together, until there is a pause or another field', () => {
    let history = record(begin(''), 'a', { label: 'text', topic: 'title', at: 1000 });
    history = record(history, 'ab', { label: 'text', topic: 'title', at: 2000 });
    history = record(history, 'abc', { label: 'text', topic: 'title', at: 3000 });
    expect(undo(history).now).toBe('');
    history = record(history, 'abc!', { label: 'text', topic: 'title', at: 9000 });
    expect(undo(history).now).toBe('abc');
    history = record(history, 'other', { label: 'text', topic: 'notes', at: 9001 });
    expect(undo(history).now).toBe('abc!');
  });
  it('forgets what was undone as soon as something else is changed', () => {
    const history = record(undo(record(begin('one'), 'two', { label: 'a', topic: 't', at: 0 })), 'three', { label: 'b', topic: 't', at: 1 });
    expect(redo(history).now).toBe('three');
    expect(undo(history).now).toBe('one');
  });
  it('is no change if nothing is different', () => { expect(record(begin('one'), 'one', { label: 'a', at: 0 }).past).toEqual([]); });
});
