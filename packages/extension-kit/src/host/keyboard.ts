/** As much of the page as is needed here, so that the tests of the host need no browser. */
interface Heard { target: unknown; key?: string }
type Heeds<Type extends string> = (type: Type, heard: (event: Heard) => void, capture?: boolean) => void;
interface Listens<Type extends string> { addEventListener: Heeds<Type>; removeEventListener: Heeds<Type> }
export interface PageElement {
  readonly isConnected: boolean; readonly style: Record<'position' | 'inset' | 'display', string>;
  focus(options?: { preventScroll: boolean }): void; matches(names: string): boolean; closest(names: string): unknown;
}
export interface Cover extends PageElement, Listens<'click'> { remove(): void; setAttribute(name: string, value: string): void }
export interface PageDocument extends Listens<'focusin' | 'focusout' | 'keydown'> { readonly activeElement: unknown; readonly defaultView: Listens<'blur' | 'focus'> & { focus(): void } | null; hasFocus(): boolean }

/** Where keys belong to the app: whatever one writes into, and what is worked with keys. */
const NOT_WRITTEN_INTO = ['button', 'submit', 'reset', 'image', 'checkbox', 'radio', 'file', 'color', 'range'].map((type) => `[type=${type}]`).join();
const TAKES_KEYS = `input:not(${NOT_WRITTEN_INTO}), textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], [role=combobox]`;
const WORKED_WITH_KEYS = 'dialog, [role=dialog], [role=alertdialog], [role=menu], [role=listbox], [role=grid]';
/** An extension that puts its cursor somewhere at the wrong moment isn't hostile. One that does it again and again is. */
const MOST = 3;
const WITHIN_MS = 10_000;
/** After the focus has left a field for nowhere. It may be on its way to the frame. */
const REST_MS = 300;
/** Between Tab and the frame that it leads to. */
const TAB_MS = 100;
/** By then the field has to have it back. */
const BACK_MS = 60;

/**
 * After one click into a frame, the browser lets its code take the keyboard whenever it likes, also out of a password field in a modal window, and also if the frame
 * is inert or hidden. The page only hears of it afterwards. So while keys belong to the app, a cover lies over the frame: whoever wants to go there clicks on the
 * cover or presses Tab, and any other way is the doing of the code. Then the field gets the keyboard back at once.
 */
export function guardKeyboard({ page, frame, cover, onTaken }: { page: PageDocument; frame: PageElement; cover: Cover; /** It goes on taking it, or the field can't get it back. */ onTaken: () => void }): () => void {
  const view = page.defaultView;
  if (!view) return () => {};
  let field: PageElement | null = null;
  let look: ReturnType<typeof setInterval> | undefined;
  let [rest, tab, back]: (ReturnType<typeof setTimeout> | undefined)[] = [];
  // Of the page itself, without its frames. `activeElement` can still name the field while the keys go to the frame.
  let isMine = page.hasFocus() && page.activeElement !== frame;
  let taken: number[] = [];

  const letGo = (): void => { field = null; clearInterval(look); clearTimeout(back); cover.style.display = 'none'; };
  const hold = (element: PageElement): void => {
    field = element;
    cover.style.display = 'block';
    clearInterval(look);
    // While another window is in front, the browser says nothing when the focus moves.
    look = setInterval(check, 200);
  };
  const isTaken = (): boolean => page.activeElement === frame || (page.activeElement === field && !isMine && page.hasFocus());
  const check = (): void => {
    if (!field || !isTaken()) return;
    // The field is gone, so nobody writes in it any more. Tab leads here too.
    if (!field.isConnected || tab !== undefined) { letGo(); return; }
    const now = Date.now();
    taken = [...taken.filter((at) => now - at < WITHIN_MS), now];
    if (taken.length >= MOST) { stop(); return; }
    // Not at once: while the browser still tells of the change, it takes no other one.
    clearTimeout(back);
    back = setTimeout(() => { giveBack(); back = setTimeout(() => { if (field && isTaken()) stop(); }, BACK_MS); }, 0);
  };
  const giveBack = (to = field): void => { view.focus(); to?.focus({ preventScroll: true }); };
  const stop = (): void => {
    const mine = field;
    letGo();
    onTaken();
    setTimeout(() => { giveBack(mine); }, 0);
  };
  const onFocus = ({ target }: Heard): void => {
    clearTimeout(rest);
    clearTimeout(tab);
    tab = undefined;
    const element = target as PageElement;
    if (element.matches(TAKES_KEYS) || element.closest(WORKED_WITH_KEYS)) hold(element); else letGo();
  };
  const onLeave = (): void => { clearTimeout(rest); rest = setTimeout(() => { if (page.activeElement !== frame && page.activeElement !== field) letGo(); }, REST_MS); };
  const onKey = ({ key }: Heard): void => { if (key !== 'Tab') return; clearTimeout(tab); tab = setTimeout(() => { tab = undefined; }, TAB_MS); };
  const onFront = (): void => { isMine = true; };
  const onBlur = (): void => { isMine = false; check(); };
  const onClick = (): void => { letGo(); frame.focus(); };

  Object.assign(cover.style, { position: 'absolute', inset: '0', display: 'none' });
  page.addEventListener('focusin', onFocus);
  page.addEventListener('focusout', onLeave);
  page.addEventListener('keydown', onKey, true);
  view.addEventListener('focus', onFront);
  view.addEventListener('blur', onBlur);
  cover.addEventListener('click', onClick);
  const now = page.activeElement as PageElement | null;
  if (now && now !== frame) onFocus({ target: now });
  return () => {
    clearTimeout(rest);
    clearTimeout(tab);
    letGo();
    page.removeEventListener('focusin', onFocus);
    page.removeEventListener('focusout', onLeave);
    page.removeEventListener('keydown', onKey, true);
    view.removeEventListener('focus', onFront);
    view.removeEventListener('blur', onBlur);
    cover.remove();
  };
}
