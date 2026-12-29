# 039 The name is Toastable

Until 0.5.0 the program was called ShareTable. From 0.6.0 it is Toastable, with a logo of its own (a table, a slice of toast and a free chair) and a mascot, Toasty. They are in [`brand/`](../../brand/README.md).

**Why:** "ShareTable" says nothing that people remember, and others use it for tables that are shared. "ToastTable" was looked at and left, because a large company sells software for restaurants with a name close to it. For "Toastable" a search found no program of this kind (28 December 2026); a small library for messages in apps and a restaurant have it. That was a search and not advice from a lawyer.

**What stays readable under the old name.** Nobody loses anything, so these are still understood:

- `sharetable.db` in the folder with the data. It gets its new name at the first start.
- Backups, also encrypted ones, their key files and their folders. A folder that is there goes on being used.
- Files of extensions and parcels, and `import … from '@sharetable/extension'` in extensions.
- Tokens. New ones begin with `toastable_`, old ones go on working, and both are taken out of logs.
- What Windows protects with the account of the person (the key of the data).

**What doesn't move by itself:** the installation. The folders of the program, the task or service at the start, the entry in the start menu and the rule in the firewall have the name in them. Whoever has ShareTable makes a backup, removes it with its own setup, installs Toastable and brings the backup back. Following every one of those places on three systems would be a lot of code for one time, on the computers of the few who tried the first versions.

**Settings from the environment** begin with `TOASTABLE_` now. Other programs that spoke to ShareTable by its interface or as an MCP server find the same addresses as before; only names in answers changed.
