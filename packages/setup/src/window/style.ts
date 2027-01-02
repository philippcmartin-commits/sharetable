/** The colours are those of the app (`packages/web/src/look/tokens.css`). */
export const STYLE = `
:root {
  color-scheme: light dark;
  --ground: light-dark(#f3f5f2, #121714); --surface: light-dark(#ffffff, #1a201d); --hover: light-dark(#e6ebe5, #2a322d);
  --line: light-dark(#dde3dc, #2d3530); --line-control: light-dark(#7d897f, #75837a);
  --ink: light-dark(#18201b, #e8eee9); --ink-soft: light-dark(#536058, #a3b0a7);
  --accent: light-dark(#17614a, #7fcfae); --accent-hover: light-dark(#0f4e3a, #98dcc0); --on-accent: light-dark(#ffffff, #0d211a); --accent-soft: light-dark(#dcece4, #21382f);
  --danger: light-dark(#b1271b, #f19a8f); --danger-soft: light-dark(#fbe7e4, #3d211e); --warn: light-dark(#7c4f00, #e6bd6a); --warn-soft: light-dark(#fbf0d6, #372c14);
}
*, *::before, *::after { box-sizing: border-box; }
html { height: 100%; }
body { min-height: 100%; margin: 0; display: flex; flex-direction: column; background: var(--ground); color: var(--ink); font: 400 1rem/1.5 'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', sans-serif; }
header, footer { display: flex; align-items: center; gap: .75rem; padding: 1rem 1.5rem; }
header { font-weight: 600; }
header svg { width: 1.75rem; height: 1.75rem; }
footer { color: var(--ink-soft); font-size: .875rem; flex-wrap: wrap; }
footer a[aria-current] { color: var(--ink); text-decoration: none; }
/* One rule for the room between things: nothing has any of its own, and what comes after something keeps a distance. ':where' counts nothing, so each line below it can say otherwise. */
:where(h1, h2, h3, p, ul, ol, dl, dd, pre, form, fieldset) { margin: 0; }
:where(main, form, fieldset, details, .card, .note, .steps > li) > :where(* + *) { margin-top: 1rem; }
:where(.choice, .card) + :where(.choice, .card) { margin-top: .75rem; }
:where(p + p, h2 + *, summary + *) { margin-top: .75rem; }
:where(h3 + *, .card > h2 + *, .field + *, input + .soft, textarea + .soft, li + li) { margin-top: .5rem; }
:where(* + .field) { margin-top: 1.25rem; }
:where(* + h2, .steps > li + li) { margin-top: 2rem; }
:where(* + .buttons, .buttons + *, form:has(> .buttons) + *, .bar, .bar + *) { margin-top: 1.5rem; }
:where(.card, .note) > :where(* + .buttons, .buttons + *, form:has(> .buttons) + *) { margin-top: 1rem; }
/* Nobody sees what stands in front of these. */
:where([hidden], .unseen, [type=hidden]) + * { margin-top: 0; }
main { flex: 1; width: 100%; max-width: 44rem; margin: 0 auto; padding: 1rem 1.5rem 2rem; }
h1 { font-size: 1.625rem; line-height: 1.25; text-wrap: balance; }
h2 { font-size: 1.125rem; line-height: 1.3; }
.steps { padding-left: 1.5rem; }
.steps > li::marker { font-weight: 600; }
.soft { color: var(--ink-soft); }
a { color: var(--accent); text-underline-offset: .15em; }
button, .button { display: inline-block; min-height: 2.5rem; padding: .5rem 1rem; border: 1px solid var(--line-control); border-radius: 6px; background: var(--surface); color: inherit; font: inherit; text-decoration: none;
  cursor: pointer; }
button:hover, .button:hover { background: var(--hover); }
.main { border-color: var(--accent); background: var(--accent); color: var(--on-accent); font-weight: 600; }
.main:hover { border-color: var(--accent-hover); background: var(--accent-hover); }
[aria-disabled=true] { opacity: .6; cursor: progress; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.card form + .soft { margin-top: .25rem; }
.buttons { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
.choice { display: block; width: 100%; padding: 1rem 1.25rem; border: 1px solid var(--line-control); border-radius: 10px; background: var(--surface); color: inherit;
  text-align: left; text-decoration: none; cursor: pointer; }
.choice:hover { background: var(--hover); }
.state { display: flex; align-items: center; gap: .625rem; font-size: 1.125rem; }
.state::before { content: ''; flex: none; width: .75rem; height: .75rem; border: 2px solid var(--ink-soft); border-radius: 50%; }
.state.on::before { border-color: var(--accent); background: var(--accent); }
.mark { display: inline-block; margin-left: .5rem; padding: 0 .5rem; border-radius: 4px; background: var(--warn-soft); color: var(--warn); }
.switch { display: flex; align-items: center; justify-content: space-between; gap: 1rem; width: 100%; min-height: 2.75rem; padding: .25rem 0; border: 0; background: none; font-weight: 600; text-align: left; }
.choice > span > strong { color: var(--ink); }
.card > form:has(> .switch) { margin-top: -.5rem; }
.switch:hover { background: none; text-decoration: underline; text-underline-offset: .15em; }
.track { flex: none; position: relative; width: 2.75rem; height: 1.5rem; border: 1px solid var(--line-control); border-radius: 1rem; background: var(--ground); }
.track::before { content: ''; position: absolute; top: .1875rem; left: .1875rem; width: 1rem; height: 1rem; border-radius: 50%; background: var(--line-control); }
.switch[aria-checked=true] .track { border-color: var(--accent); background: var(--accent); }
.switch[aria-checked=true] .track::before { left: auto; right: .1875rem; background: var(--on-accent); }
.choice strong, .choice span { display: block; }
.choice span { color: var(--ink-soft); }
fieldset { padding: 0; border: 0; }
label.choice { display: grid; grid-template-columns: auto 1fr; column-gap: .75rem; }
label.choice input { width: 1.125rem; height: 1.125rem; margin: .2rem 0 0; accent-color: var(--accent); }
label.choice:has(:checked) { border-color: var(--accent); background: var(--accent-soft); }
label.choice:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.field { display: block; font-weight: 600; }
input[type=text], textarea { display: block; width: 100%; padding: .5rem .75rem; border: 1px solid var(--line-control); border-radius: 6px; background: var(--surface); color: inherit; font: inherit; }
textarea { min-height: 6rem; resize: vertical; overflow-wrap: anywhere; }
code, .code { font-family: 'Cascadia Mono', Consolas, ui-monospace, Menlo, monospace; font-size: .875rem; overflow-wrap: anywhere; }
ul { padding-left: 1.25rem; }
li { overflow-wrap: anywhere; }
.note { padding: .75rem 1rem; border-radius: 8px; background: var(--accent-soft); }
.problem { background: var(--danger-soft); }
.warning { background: var(--warn-soft); }
pre { white-space: pre-wrap; }
.card { padding: 1rem 1.25rem; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.card h2, .card h3 { font-size: 1rem; overflow-wrap: anywhere; }
dl { display: grid; grid-template-columns: auto 1fr; gap: .25rem 1rem; }
dt { color: var(--ink-soft); }
dd { overflow-wrap: anywhere; }
summary { cursor: pointer; }
.bar { height: .375rem; overflow: hidden; border-radius: 1rem; background: var(--line); }
.bar::before { content: ''; display: block; width: 35%; height: 100%; border-radius: 1rem; background: var(--accent); animation: along 1.6s ease-in-out infinite; }
@keyframes along { from { transform: translateX(-100%); } to { transform: translateX(290%); } }
@media (prefers-reduced-motion: reduce) { .bar::before { width: 100%; opacity: .5; animation: none; } }
@media (max-width: 30rem) { dl { grid-template-columns: 1fr; } dt { margin-top: .5rem; } }
.unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
[hidden] { display: none !important; }
`;
