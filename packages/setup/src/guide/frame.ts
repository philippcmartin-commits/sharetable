import { LANGUAGES } from '../../../shared/src/language/languages.ts';
import type { Language } from '../../../shared/src/language/languages.ts';
import { t } from '../../../shared/src/language/speech.ts';
import { Html, h } from '../window/html.ts';
import type { Page } from './context.ts';

/** `packages/web/src/look/mark.svg` */
const MARK = new Html('<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="7" fill="#17614a"/>'
  + '<path d="M8 10h9M8 16h16M15 22h9" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M21.5 10h2.5M8 22h2.5" stroke="#8fd3b6" stroke-width="3.4" stroke-linecap="round"/></svg>');
const ICON = `data:image/svg+xml,${encodeURIComponent(MARK.text.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}`;

/** The whole page around it. `path` is its address without the "/" in front. */
export function framed({ title, body, hears = 'other', isLast = false, isClosed = false }: Page, path: string, language: Language): string {
  return `<!doctype html>${h('html', { lang: language },
    h('head', {},
      h('meta', { charset: 'utf-8' }), h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
      h('title', {}, title === 'ShareTable' ? title : `${title} · ShareTable`), h('link', { rel: 'icon', href: ICON }), h('link', { rel: 'stylesheet', href: 'style.css' })),
    h('body', { 'data-page': isLast ? 'last' : isClosed ? 'closed' : hears },
      h('header', {}, MARK, 'ShareTable'),
      h('main', {},
        h('div', { id: 'lost', class: 'note problem', role: 'alert', hidden: true }, h('p', {}, t('This window has lost its program. Close it and start ShareTable again.'))),
        h('h1', {}, title), body),
      h('footer', {}, Object.entries(LANGUAGES).map(([code, name]) => h('a', { href: `${path === '' ? './' : path}?language=${code}`, lang: code, 'aria-current': code === language ? 'true' : null }, name))),
      h('script', { src: 'script.js' }))).text}`;
}
