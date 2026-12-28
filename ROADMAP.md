# Roadmap

What may come, without dates and without a promise. What each version brought is in [CHANGELOG.md](CHANGELOG.md), what doesn't work today in [docs/known-limits.md](docs/known-limits.md).

## Next

- Tried on Linux, Mac and in Docker by more people, and in Firefox and Safari.
- Signing in with a real provider tried by somebody who has one ([the steps](docs/developers/sso.md)).
- SAML, taking over groups from the provider, and removing people automatically (SCIM, back-channel logout).
- Webhooks: automations that start from outside, and that call other programs.
- An API token for a service instead of a person.
- OAuth for the MCP server, so that a program with an AI is connected by signing in instead of with a token.
- Reading Excel files, without saving each sheet as CSV first.
- Linked records as a list on the page of a record.
- An order of records made by hand.
- Choosing in the setup how people from the internet get in, by a tunnel or a rented server, with a second factor for admins first (`docs/decisions/031-sharing-interfaces.md`).
- Adding files through an extension.
- Searching in all bases at once.
- Moving a base to another workspace.
- A timeline as a page of an interface.

## Being thought about

- More languages. What a new one needs is in decision 025.
- Steps in automations that use an AI of your own choice.
- Several servers for one installation.
