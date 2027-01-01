# arriving

Puts a downloaded version in place while Toastable runs ([decision 040](../../../../docs/decisions/040-updates-by-a-click.md)). The server downloads (`packages/server/src/updates/installing.ts`) and asks for it with a message; `../run.ts` carries it out.

| File | Job |
|---|---|
| `arrive.ts` | Checks the signature and the pack once more, unpacks it beside the other versions, and tries whether it runs. Changes nothing of what runs |
| `pack.ts` | The format of a pack: making one and unpacking it |
| `keepNext.ts` | The keeper of the old version stays above that of the new one, and sets the trial back if that one gives no sign of life |

Rules

- Nothing that the server says is believed. The keys come from the version that runs.
- What is unpacked is what was checked, out of memory. A file is never read twice.
- Until the server is stopped, every failure leaves everything as it was. After that, `../trial.ts` decides.
- One keeper below another, and no more: the one below ends with `NEXT` when another version has to go on.
