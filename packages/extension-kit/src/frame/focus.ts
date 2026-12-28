/*
 * After one click into a frame, the browser lets its code take the keyboard out of any field of the app. Here code can only move the focus while the frame has the
 * keyboard already. That is meant for honest extensions, which put their cursor somewhere at the wrong moment. There are other ways to the focus, such as opening
 * a dialog, so against hostile code the app guards itself (`../host/keyboard.ts`).
 */
const { apply } = Reflect;
const { hasFocus } = Document.prototype;
for (const { prototype } of [HTMLElement, SVGElement, MathMLElement]) {
  const { focus } = prototype;
  Object.defineProperty(prototype, 'focus', { writable: false, configurable: false, value(this: HTMLElement, options?: FocusOptions) { if (apply(hasFocus, document, [])) apply(focus, this, [options]); } });
}
Object.defineProperty(window, 'focus', { writable: false, configurable: false, value: () => {} });
export {};
