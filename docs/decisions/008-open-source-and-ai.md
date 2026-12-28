# 008 Open source, and a place to plug in an AI

Decided on 2026-12-25: ShareTable becomes open source, people can plug their own AI into it and build on top of it, and an organisation's admin can keep its MCP server up to date.

## Open source

- **Licence: MIT.** Everything we depend on allows it, and it asks the least of people who build on top. Confirmed on 27 December 2026. `LICENSE` lies in the repository and in every installed program.
- **Nothing is published before he says so.** Before that: licence file and texts of the packages, `CONTRIBUTING.md`, how to report a security hole (`SECURITY.md`), and a search for personal things. All of it is there since 27 December 2026. This repository's history has notes about his PC and his Airtable bases, so the public one starts from a clean copy without the history.
- New text and comments are written for strangers: no names of people or clients, no paths of one PC.

## Three ways for an AI

| Who | How | Needs |
|---|---|---|
| Someone's assistant works with data and builds tables, views, automations, forms and pages | The MCP server inside ShareTable | A token of that person |
| A program or script | REST API and the OpenAPI file | The same token |
| A coding agent changes ShareTable itself | `CLAUDE.md` as the map, small files, checks that say what is wrong, decisions. `AGENTS.md` points to the map for other tools | The source |

ShareTable itself calls no AI and stores no key for one. So it stays free, and nothing leaves the computer unless the person connects something.

## The MCP server

How it was built is decision 019.

- **Part of the server, not a program of its own** (`/mcp`, same address, HTTP). An update of ShareTable updates it too.
- **Always fits the organisation.** Tools are general (read a base, query, create, change fields, make an automation); which bases, tables and fields exist is answered live, as this person may see it. Nothing has to be generated again when a table changes.
- **Made from `ROUTES`**, with the same schemas, handlers and checks as the API. No second way to the data. A test fails if a tool reaches more than its route.
- **Admin page:** on or off (off at the start), which groups of tools there are (read, write records, change structure, automations), who is connected, and instructions of the organisation that every connected AI receives, for example names, rules and what never to touch. Bases can have their own. Every change is in the audit log.
- **Rights:** never more than the token, and that never more than its owner. Read only unless chosen otherwise. Managing users, roles, permissions, exports and tokens is no tool. What asks a person for the password can't be done by an AI.
- **Records are not instructions.** Text in a cell can try to give an AI orders. We can't prevent that in someone else's AI, so: narrow tokens, deleting goes to the trash, every change shows in the history that it came through an AI, new automations arrive switched off, and the help says it plainly.

## Phases

- 2: tokens may also change views; the API page with OpenAPI file; MCP with reading, records and structure; the admin page.
- 3 and 5: tools for automations, forms and pages, each with its phase.
- 7: attacks through MCP, guide for people who build on top, everything for the release.
- Extensions, meaning own program parts inside the app: decision 021.
