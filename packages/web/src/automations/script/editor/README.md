# editor

CodeMirror with our completion, our marks and our look. It is only loaded with the window.

- `CodeEditor.tsx` the place in the page. `openEditor.ts` everything that is switched on, and what the window can ask for.
- `completion.ts` and `marks.ts` bring `code/offers.ts` and `code/problems.ts` into the editor.
- `understanding.ts` keeps what was understood of the code, so that both don't do it twice.
- `look.ts` all colours, from `look/tokens.css`.

Rules
- The editor stands in a shadow root. There its styles are style sheets made by the script, which the Content-Security-Policy allows; `<style>` in the page is refused.
- The first Escape closes what is open in the code or lets Tab leave it for a moment. The second one closes the window.
