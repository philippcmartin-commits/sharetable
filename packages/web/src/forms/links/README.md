# forms/links

Links with which anybody can fill in a form. Start at `LinksDialog.tsx`.

- `LinksDialog.tsx` all links of a form: whether they are open and why not, how many answers came, switching off, publishing again, deleting. The same for a view and for a page: `<LinksDialog baseId formId shown whyNot onClose />`.
- `LinkForms.tsx` a new link, its limits, and its address, which is shown once.
- `linkTexts.ts` what is said about a link, and the warnings before names of records can be read by strangers.
- `Links.module.css` the look of all of them.

Rule: whoever makes a link reads first what strangers get to see, with the names of the fields. `byLink` in `../build/questions.ts` works that out.
