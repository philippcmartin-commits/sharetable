import { phrase } from '../../../shared/src/language/speech.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { Routes } from './context.ts';
import { openHere } from './local.ts';
import { button, buttons, form } from './parts.ts';

const PAGES: Readonly<Record<string, string>> = { backups: '/admin/backups', users: '/admin/users', network: '/admin/network' };
const isBase = (text: string): boolean => /^app[A-Za-z0-9]{14}$/.test(text);

/** A button that opens one of these pages, or the snapshots of a base by its ID. What is done there needs somebody who signs in. */
export const toPage = (page: keyof typeof PAGES, words: string, isMain = false): Html =>
  form('open-page', h('input', { type: 'hidden', name: 'page', value: page }), buttons(button(words, { isMain })));
export const pageRoutes: Routes = { '/open-page': { post: (context, { form: given }) => {
  const page = given.get('page') ?? '';
  const path = isBase(page) ? `/${page}/snapshots` : Object.hasOwn(PAGES, page) ? PAGES[page] : undefined;
  if (!context.place.isInstalled || path === undefined) return { to: '/home' };
  context.work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), () => openHere(context, false, path));
  return { to: '/working' };
} } };
