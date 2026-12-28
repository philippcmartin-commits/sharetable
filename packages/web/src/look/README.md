# look

How the app looks. No styles from anywhere else, and nothing taken from another product.

- `tokens.css` every colour, size and space, for light and dark. A new colour goes here or nowhere.
- `base.css` what counts for plain elements, the visible focus, less movement for those who ask for it.
- `names.ts` joins class names.
- `hues.ts` the names of the colours that people choose from.
- `mark.svg` the sign of ShareTable.

A component has its own `Name.module.css` next to it. `data-hue="blue"` gives an element the colours that people choose for options and bases: `--hue-soft`, `--hue-ink`, `--hue`.
Styles in the page are refused by the Content-Security-Policy. `style={{…}}` in React is fine, because it sets properties and writes no text into the page.
