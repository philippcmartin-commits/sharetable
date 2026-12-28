# whatsNew

The page at `/whats-new`: what each version brought, out of `CHANGELOG.md`, and the dot that says once that there is something to read.

- `WhatsNew.tsx` the page. Whoever manages the settings also sees the steps of the database, and a line when a newer version is out. That one itself is in `../admin/NewerVersions.tsx`.
- `seen.ts` which version somebody saw last. This browser remembers it, for each person apart, so in another browser the dot shows once more.

Somebody with nothing but interfaces is told nothing about the installation: `installed` in the session is null, there is no entry in the menu, and the address leads to the first page like any that doesn't exist. The server refuses them too.
