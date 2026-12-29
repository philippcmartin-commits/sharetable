import { LANGUAGES } from '../../../shared/src/language/languages.ts';
import type { Language } from '../../../shared/src/language/languages.ts';
import { t } from '../../../shared/src/language/speech.ts';
import { Html, h } from '../window/html.ts';
import type { Page } from './context.ts';

/** `packages/web/src/look/mark.svg`, and `mark-small.svg` for the tab of the browser. */
const MARK = new Html('<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#17634b"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">'
  + '<path d="M5.2 16.4H20.6M7.6 17.4 6.6 26.4M18.2 17.4 19.2 26.4" stroke="#fbf6ea" stroke-width="2.1"/>'
  + '<path d="M27.4 12 26.5 20.4H22.8M23.2 20.9 22.6 26.4M26.5 20.4 27.3 26.4" stroke="#f2b84b" stroke-width="1.9"/></g><path d="M8 13.4H17.8Q17 15.2 15.2 15.2H10.6Q8.8 15.2 8 13.4Z" fill="#a9d3c1"/>'
  + '<path d="M9.8 13V9.1C7.6 8.6 7.9 4.6 11 4.6H14.8C17.9 4.6 18.2 8.6 16 9.1V13Z" fill="#f6d9a4" stroke="#c9853f" stroke-width="1.3" stroke-linejoin="round"/></svg>');
const SMALL = new Html('<svg viewBox="0 0 32 32">'
  + '<rect width="32" height="32" rx="7" fill="#17634b"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 18H20.5M7 18V27M18 18V27" stroke="#fbf6ea" stroke-width="3"/>'
  + '<path d="M28 12V27M28 20.5H24V27" stroke="#f2b84b" stroke-width="2.6"/></g>'
  + '<path d="M8.6 16V10.4C5.9 9.7 6.3 4.4 10 4.4H15C18.7 4.4 19.1 9.7 16.4 10.4V16Z" fill="#f6d9a4" stroke="#c9853f" stroke-width="1.8" stroke-linejoin="round"/></svg>');
const ICON = `data:image/svg+xml,${encodeURIComponent(SMALL.text.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}`;

/** The whole page around it. `path` is its address without the "/" in front. */
export function framed({ title, body, hears = 'other', isLast = false, isClosed = false }: Page, path: string, language: Language): string {
  return `<!doctype html>${h('html', { lang: language },
    h('head', {},
      h('meta', { charset: 'utf-8' }), h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
      h('title', {}, title === 'Toastable' ? title : `${title} · Toastable`), h('link', { rel: 'icon', href: ICON }), h('link', { rel: 'stylesheet', href: 'style.css' })),
    h('body', { 'data-page': isLast ? 'last' : isClosed ? 'closed' : hears },
      h('header', {}, MARK, 'Toastable'),
      h('main', {},
        h('div', { id: 'lost', class: 'note problem', role: 'alert', hidden: true }, h('p', {}, t('This window has lost its program. Close it and start Toastable again.'))),
        h('h1', {}, title), body),
      h('footer', {}, Object.entries(LANGUAGES).map(([code, name]) => h('a', { href: `${path === '' ? './' : path}?language=${code}`, lang: code, 'aria-current': code === language ? 'true' : null }, name))),
      h('script', { src: 'script.js' }))).text}`;
}
