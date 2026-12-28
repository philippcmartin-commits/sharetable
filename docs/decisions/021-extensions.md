# 021 Extensions

An extension is a program part that people of the organisation write themselves: React components in TypeScript or JavaScript, with Tailwind. It lives in a workspace, so every base of it can use it.

**What isn't trusted.** The code. Whoever writes it may be careless, may have copied it from an AI, or may mean harm. So it runs where it can do nothing by itself, and everything it wants goes through the app, with the rights of the person who looks at it and never more than whoever placed it has allowed.

## The box

- An `iframe` with `sandbox="allow-scripts"` and **without** `allow-same-origin`: it has an origin of its own, so no cookies, no storage, no access to the page around it.
- Its page has its own policy: no connections, no forms, no pictures or fonts but those in the code (`data:`, `blob:`), scripts only the runtime and the code we hand in. The app's policy allows frames only from this server, so the frame can't lead itself to another address. The policy of the app itself gets no weaker otherwise.
- **Being refused isn't enough there** (tried in Chrome 159): before Chrome refuses such an address it looks up its name and connects to it, 20 names in one go, and a name can carry a message. The header `connection-allowlist: ()` on the page of the frame stops that, and WebRTC too; Chrome and Edge know it from 152 on. With it the test finds no name, no connection and no packet, for about 70 ways out.
- **WebRTC gets past every page policy** (tried in Chrome 159: packets went out, also with `webrtc 'block'`). So the runtime removes every name with RTC or WebTransport from the window before it takes any code. A frame inside the frame can only run our runtime, which does the same; workers have no such connection. A browser test with a hostile extension (`tools/browser/flows/extensionFrame.ts`) watches both ways separately, next to a control in which everything arrives.
- App and frame speak over one `MessageChannel`. The app hands in code, styles, settings and what the person may see. Every message is checked against a schema with limits for size and number; an unknown one ends the frame.
- The frame says above it which extension it is. It can't look like a part of the app that asks for a password without that line.
- Left openly: browsers without `connection-allowlist` (older ones, and as far as we know Firefox and Safari) may look up and connect to a name that the extension makes up, so a hostile one could get a few hundred signs out at a time, and a way out that nobody knows yet can't be ruled out in any browser. That is one more reason why only trusted people write extensions.
- **Pictures of files** go into the frame as pixels, never as a file, an address or an ID that opens something. The frame names a record, a field and a file that it was told of; the app looks whether it has just handed out exactly that, fetches the file with the rights of the person and the door of the page, draws it on a canvas of at most 640 pixels, and hands in what the canvas gives. So nothing gets in that stands beside the pixels, such as the place of a photo, and no SVG or HTML. The policy of the frame stays as it is: the bytes come over the channel and are shown as `blob:`.
- **Why the code may have them:** it has the values of the record, too, and can keep both to itself no better or worse. What it must not have is an address, which would work outside the frame as long as the person is signed in, and the original, which can hold more than anybody sees. Opening and downloading happens in the window of the app, and the code doesn't learn of it.
- Pictures have limits of their own, because each costs a request and time to draw: 20 open questions, 3 drawn at once, 60 files and 80 MB in ten seconds, 25 MB and 60 million pixels for one. Files can't be added by code: that would need a way for bytes out of the frame, and the app has a window for it.
- An endless loop stops only the frame where the browser gives it a process of its own, as Chrome on a computer does; the app hears that it hangs. Extensions can share that process, and then one that hangs stops the others too. Left openly: a browser that keeps frame and app in one process is frozen as a whole. The app then offers to open the page without the extension.

## Where it stands and what it reaches

Two places, one way of connecting:
- **A page of an interface** (`type: 'extension'`). Each table it uses is a source like those of a dashboard: table, conditions, fields, what may be changed. The door of decision 017 holds it to exactly that, on the server. Publishing needs the same rights as for every page.
- **In a base**, beside its tables, for people of the base. It reaches the tables and fields chosen when it was added, with the rights of the person who looks. The app keeps it to that choice; the server knows only the person, who could do the same by hand.

The author names in `extension.json` what is needed, because the server never runs the code to find out ("a table of tasks", "its date field", "a colour"); whoever adds it chooses which table and field that is. So one extension works in many bases. The code never sees IDs or names of anything that wasn't chosen.

## Who may do what

- **Writing:** `extension.edit`, a separate permission like `script.edit`, off for everyone but Owners, on the workspace. The code acts with the rights of whoever opens it, an Owner too, so this is for trusted people. The help says so.
- **Adding to a page or base:** whoever may build there (`interface.edit`, or `schema.manage` for a base), from the extensions of this workspace.
- **Drafts and versions.** Publishing makes a version that never changes. A place stays with its version until somebody who may build there takes the new one, or has switched on "take new versions by itself", which hands the author that much trust. An older version can be chosen again.
- API tokens can't write extensions at all. A token is made for certain bases, and an extension runs in every base of the workspace, so a switch as for scripts would hand out more than the token says. A token that builds interfaces can place a published one on a page.
- A new version that needs more than was chosen says so to builders and gets nothing more until they choose. A field that stands for nothing the extension asks for can't be saved.
- Copies, snapshots and ZIP files of a base keep the places. In another workspace they stay empty until an extension is chosen. An extension can be saved as a file and added elsewhere; it arrives as a draft that somebody has to read and publish.

## From code to page

Files (`.tsx .ts .jsx .js .css .json .svg`, 100 files, 2 MB together) are translated on the server, in a worker with limits for time and memory, never run there. Two at once for the whole server; each person has one at work and one that waits, so nobody keeps the others waiting with code that takes long. `sucrase` turns TypeScript and JSX into JavaScript, `tailwindcss` makes the styles from the classes in the code, with the author's own `@theme`, `@utility` and `@layer`. Plugins of Tailwind that are programs are refused. Imports reach the own files, `react`, and `@sharetable/extension`. Another library can be put in as a file that is bundled already.

`@sharetable/extension` is our own set of hooks and parts: records of a source (live, in pages, filtered and sorted), creating, changing and deleting, settings, the person, light and dark, opening a record in the app, small pictures of files and opening one in the app. Its types are the guide for people and AIs, and there is a page to hand to an AI.

**Not in it:** network of any kind, secrets, code that runs without an open page (that is what scripts are for), a public marketplace.
