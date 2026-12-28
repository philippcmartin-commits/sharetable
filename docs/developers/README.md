# For developers

For everybody who sets ShareTable up from its source, changes it, or builds on top of it; people and AIs alike.

| You want to | Read |
|---|---|
| Only use it, without knowing about servers | [Start here](../../START-HERE.md) |
| Set it up to work on it | [Getting started](getting-started.md) |
| Let an AI install it, set it up or update it | [Setting up, for an AI](setup-for-ai.md) |
| Use tables from another program | [API](api.md), and the page "API" of a base, with examples for its own tables |
| Connect an AI to the tables | [Connecting an AI](../connecting-an-ai.md) |
| Let people sign in with Microsoft, Google, Okta, Keycloak or Authentik | [Signing in with a provider](sso.md) |
| Bring data from another program | [Writing a parcel](../writing-a-parcel.md) |
| Add a field type, route, trigger, screen | [Recipes](recipes.md) |
| Know what to test, and how | [Tests and checks](testing.md) |
| Understand what lies where in the data folder | [Data](data.md) |
| Keep changes of your own through updates | [Your own version](your-own-version.md) |
| Send a change, or report a fault | [Contributing](../../CONTRIBUTING.md) |
| Make a release | [Releasing](releasing.md) |
| Look something up | [Routes](reference/routes.md), [permissions and errors](reference/permissions.md), [database](reference/database.md), [commands](reference/commands.md) |

First read [ARCHITECTURE.md](../../ARCHITECTURE.md): it follows a change from the browser to the disk. [CLAUDE.md](../../CLAUDE.md) is the map of the folders. `docs/decisions` says why.

## How this stays true

- `docs/developers/reference` is written by `node tools/build/reference.ts` out of the code. `node tools/check-docs.ts` fails while it differs.
- The same check fails if a page here names a file that doesn't exist, links to nothing, or leaves out a variable that the program reads.
- A change that makes a sentence here wrong corrects it in the same commit. A change that people notice gets a line in [CHANGELOG.md](../../CHANGELOG.md).
- `setup-for-ai.md` is tried before each release: an AI that knows nothing else follows it on an empty folder.
