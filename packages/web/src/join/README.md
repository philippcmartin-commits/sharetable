# join

The link that brings another computer here (decision 030, `packages/shared/src/api/joinLink.ts`).

- `Join.tsx` the page `/join`, for whoever opens the link in a browser: to the app, or on in the browser. Works without signing in.
- `InstallByHand.tsx` how each device installs the certificate, and a fingerprint in groups of four. Also on the page "Network".
- `CopyLink.tsx` a link with a button that copies it, for every place that shows one.

What stands behind the "#" may have the secret of an invite. It is read in the browser only: never put it in a request, a title, a message or an address that is not behind "#".
