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
main { flex: 1; width: 100%; max-width: 44rem; margin: 0 auto; padding: 1rem 1.5rem 2rem; }
h1 { margin: 0 0 .75rem; font-size: 1.625rem; line-height: 1.25; text-wrap: balance; }
h2 { margin: 2rem 0 .5rem; font-size: 1.125rem; line-height: 1.3; }
p { margin: 0 0 .75rem; }
.steps { margin: 0; padding-left: 1.5rem; }
.steps > li::marker { font-weight: 600; }
.steps > li > h2 { margin-top: 1.25rem; }
.soft { color: var(--ink-soft); }
a { color: var(--accent); text-underline-offset: .15em; }
button, .button { display: inline-block; min-height: 2.5rem; padding: .5rem 1rem; border: 1px solid var(--line-control); border-radius: 6px; background: var(--surface); color: inherit; font: inherit; text-decoration: none;
  cursor: pointer; }
button:hover, .button:hover { background: var(--hover); }
.main { border-color: var(--accent); background: var(--accent); color: var(--on-accent); font-weight: 600; }
.main:hover { border-color: var(--accent-hover); background: var(--accent-hover); }
[aria-disabled=true] { opacity: .6; cursor: progress; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
form { margin: 0; }
form + .card, form + .soft { margin-top: 1rem; }
.card form + .soft { margin-top: .25rem; }
.buttons + .soft { margin-top: 1rem; }
.buttons { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; margin-top: 1.5rem; }
.choice { display: block; width: 100%; margin: 0 0 .75rem; padding: 1rem 1.25rem; border: 1px solid var(--line-control); border-radius: 10px; background: var(--surface); color: inherit;
  text-align: left; text-decoration: none; cursor: pointer; }
.choice:hover { background: var(--hover); }
.state { display: flex; align-items: center; gap: .625rem; margin: 0 0 1rem; font-size: 1.125rem; }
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
fieldset { margin: 0; padding: 0; border: 0; }
label.choice { display: grid; grid-template-columns: auto 1fr; column-gap: .75rem; }
label.choice input { width: 1.125rem; height: 1.125rem; margin: .2rem 0 0; accent-color: var(--accent); }
label.choice:has(:checked) { border-color: var(--accent); background: var(--accent-soft); }
label.choice:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.field { display: block; margin: 0 0 .25rem; font-weight: 600; }
input[type=text], textarea { width: 100%; padding: .5rem .75rem; border: 1px solid var(--line-control); border-radius: 6px; background: var(--surface); color: inherit; font: inherit; }
textarea { min-height: 6rem; resize: vertical; overflow-wrap: anywhere; }
code, .code { font-family: 'Cascadia Mono', Consolas, ui-monospace, Menlo, monospace; font-size: .875rem; overflow-wrap: anywhere; }
ul { margin: 0 0 1rem; padding-left: 1.25rem; }
li { margin: 0 0 .5rem; overflow-wrap: anywhere; }
.note { margin: 0 0 1rem; padding: .75rem 1rem; border-radius: 8px; background: var(--accent-soft); }
.problem { background: var(--danger-soft); }
.warning { background: var(--warn-soft); }
pre { white-space: pre-wrap; }
.note > :last-child { margin-bottom: 0; }
.card { margin: 0 0 .75rem; padding: 1rem 1.25rem; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.card h2, .card h3 { margin: 0; font-size: 1rem; overflow-wrap: anywhere; }
.card h2 + p, .card h3 + dl, .card h3 + ul, .card h3 + p { margin-top: .5rem; }
.card > :last-child { margin-bottom: 0; }
.card .buttons { margin-top: .75rem; }
dl { display: grid; grid-template-columns: auto 1fr; gap: .25rem 1rem; margin: 0 0 1rem; }
dt { color: var(--ink-soft); }
dd { margin: 0; overflow-wrap: anywhere; }
details { margin: 0 0 1rem; }
summary { cursor: pointer; }
.bar { height: .375rem; margin: 1.5rem 0; overflow: hidden; border-radius: 1rem; background: var(--line); }
.bar::before { content: ''; display: block; width: 35%; height: 100%; border-radius: 1rem; background: var(--accent); animation: along 1.6s ease-in-out infinite; }
@keyframes along { from { transform: translateX(-100%); } to { transform: translateX(290%); } }
@media (prefers-reduced-motion: reduce) { .bar::before { width: 100%; opacity: .5; animation: none; } }
@media (max-width: 30rem) { dl { grid-template-columns: 1fr; } dt { margin-top: .5rem; } }
.unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
[hidden] { display: none !important; }
`;
