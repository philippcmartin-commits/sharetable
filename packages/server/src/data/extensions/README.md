# extensions

Extensions of a workspace, their versions, and their places in bases (decision 021). Pages with an extension are pages like all others and live in `../pages`; what an extension on one needs is compared here.

| File | Job |
|---|---|
| `kit.ts` | `translate` of `packages/extension-kit`, with its limits |
| `turns.ts` | `Turns`: whose code is translated next. Two at once, one at work and one waiting for each person, 20 waiting altogether |
| `extensions.ts` | For whoever writes them: drafts, publishing, versions, files, trash |
| `starter.ts` | What a new extension begins with |
| `stored.ts` | Extensions and versions as the database has them, and `usedVersion`: the one way from a base to a version |
| `usable.ts` | For whoever builds in a base: what is published, and what each version needs |
| `needs.ts` | What a version needs, next to what was chosen on a page or in a base |
| `places.ts` | Places beside the tables of a base, their trash, and the code for a page or a place |
| `uses.ts` | `placesUsing`: which places use a table or a field, and what is said before one is deleted |

- The code is never run here, only translated and handed out.
- **What was published never changes.** A trigger in the database refuses it. Going back means: the old files become the draft and are published again, or a page chooses the older version.
- `usedVersion` answers only for an extension that is there, published, and in the workspace of the base. For everything else a place is empty. The settings keep the ID, so a place works again when the extension comes back from the trash.
- **A new version gets nothing by itself.** What a page or a place hands out stands in its own settings, key by key, and a field without a key is refused when saving. What a version needs in addition is a problem that builders see; what it would only like (to create records, an optional field) is a hint.
- A newer preview takes the place of the one that waits, which answers `conflict`; one that waits to be published stays. When the line is full, the answer is `busy`.
- Publishing translates first, outside of the transaction. Afterwards the rights and the revision are checked again.
- Whoever may read a base gets the code of its places. On a page a reader gets the version that the published page shows, a builder also the one of the draft. Drafts of extensions go only to people with `extension.edit`.
- **In a base an extension has the rights of the person who looks**, as the app has. The settings of the place say what the app may pass on to it; the server can't tell a request of an extension from one of the app. A page does hold it to its settings on the server.
- Without `schema.manage` a person sees of a place only tables and fields that they can read, and one sentence if something is missing.
