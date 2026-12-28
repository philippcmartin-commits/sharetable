# help

The page at `/help` and `/help/<topic>`: short texts that answer what people ask, for everybody who is signed in.

- `Help.tsx` the page: the list of topics with a search field on the left, the text on the right. Under 700 px the list stands above the text.
- Below the list a link to the page "What's new", for people who may read it.
- `topics.ts` the list of topics in its fixed order (id, title, for whom), the loading of the texts in one language, and what the search finds. The place is in `../state/place.ts`, the address in `packages/shared/src/api/appPaths.ts`.
- `Help.module.css` the look of the page.
- `topics/` one Markdown file per topic in English, and in `de` and `fr` the same files in German and French. The first line `# Title` is its heading, the rest is drawn by `RichText` from `../parts/RichText.tsx`.
- `texts/` one file per language that takes all its topics together, so that the browser loads only one language.

Rules

- The renderer of `RichText` makes no tables, no pictures and no HTML, and it draws a link only with `https:`, in a new tab. So a text never links to another topic: it says "see *Name of the topic*".
- Everybody can read everything, also what is for builders and admins. Nothing secret stands here.
- Every sentence about a button or a limit is found in the code. What is missing or planned is not described.
- A translation has the same headings, paragraphs and lists in the same order, and calls buttons what the app calls them in that language. Whoever changes an English text looks at the others too: `check-texts` says which, and `packages/words/README.md` how to go on.
- The tests in `packages/web/test/help` compare the files in `topics/` with the list and check titles, lengths, words and links.
