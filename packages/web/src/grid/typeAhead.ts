interface Key { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }

/** A new record takes a moment to arrive. Until then the cell chosen before still has the focus, and what is typed for the new one must not land in it. */
export class TypeAhead {
  #text: string | null = null;
  get isWaiting(): boolean { return this.#text !== null; }
  wait(): void { this.#text ??= ''; }
  /** The waiting is over. null: nothing was typed. */
  take(): string | null { const text = this.#text; this.#text = null; return text || null; }
  add(text: string): void { if (this.#text !== null) this.#text += text; }
  /** false: this key does what it always does. */
  onKey({ key, ctrlKey, metaKey, altKey, shiftKey }: Key): boolean {
    if (this.#text === null) return false;
    // Keys of the browser stay, and so do those for the clipboard, which says itself what it wants. The others would change cells or take the new record back.
    if (ctrlKey || metaKey) return 'adyz'.includes(key.toLowerCase());
    if (key === 'Enter' && shiftKey) return false;
    if (key === 'Escape') this.#text = null; else if (key === 'Backspace') this.#text = this.#text.slice(0, -1); else if (key.length === 1 && !altKey) this.#text += key;
    return true;
  }
}
