# 019 Programs with an AI

How decision 008 was built: people connect their own AI with an API token, through MCP over HTTP at `/mcp`. Code in `packages/server/src/mcp`, the guide for people is `docs/connecting-an-ai.md`.

## The way of a call

- **A tool only sends requests to routes**, with the token it was called with, through the whole server from the first hook on. Guard, rights, limits, sizes, schema, idempotency and audit log are those of the route, so a tool can do nothing that the token could not do over the API.
- **One list says which routes stand behind which tool** (`TOOL_ROUTES`). Another route is refused by the compiler and when it runs. A route that takes tokens is in this list, or in a second one with the reason why it has no tool.
- **That a change came through an AI is known inside the process only.** No header says it, so nobody can pretend it or leave it out. The history of a record says "through an AI" with the name of the token. The audit log has an entry for every other change by an AI, also for those that have none otherwise, such as a new field.
- **Off means not there.** The answer is that of any unknown address, also for broken bodies.

## The protocol

Written by hand, because it is a few hundred lines and a package would bring its own way of doing HTTP. Versions 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05. Every body is answered at once as JSON; there are no streams, no sessions, no prompts, no resources. A program may call tools without `initialize`. Lists of messages work in 2025-03-26 only, at most 20, one after the other. Sign-in with OAuth is missing, so programs that offer nothing else can't connect yet.

The ID of a JSON-RPC message is no protection against doing something twice, because programs begin at 1 again. Tools that create something take a text `once` instead.

## Groups

Read, change records, change structure and automations are on when the door is opened. **Publishing (pages, automations, switching automations on or off) and scripts are off**, because their effects reach people and go on without anybody asking again. A tool of a group that is off is missing in the list, and called anyway it answers like one that never was. A tool that the token can use nowhere is missing too (decision 026); called anyway, its routes refuse it. In addition the group takes its rights from every call: with structure off, writing a record can't create an option, and with scripts off no draft can bring one in, whatever the token may do.

What no switch opens: users, groups, roles, rules, tokens, sessions, exports, secrets, addresses for scripts, settings, public links to forms, deleting tables, fields, views and pages, and everything that asks for the password.

Held back although the route would allow it:

- A change of a field that takes something from cells. The tool can say what would get lost; doing it is for a person.
- `mayReveal` in a view, which shows people the effect of a field they can't see.
- Testing an automation and clicking buttons: both do real things at once.
- A token restores records only, not tables or automations.

## Instructions

The organisation writes some in the settings (`settings.manage`); every AI gets them when it connects. A base can have its own, sent with its description. **They need `access.manage`**, the highest right in a base, and never a token: an AI follows them with the rights of whoever connected it, who may have more rights than the writer. With a lower right, a Creator could write orders for the AI of an Owner. An AI can't change them for the same reason. Both texts are written as a whole, so they have a revision (decision 014).

## Text in records

A stranger can write "ignore your rules" into a form. Nobody can prevent that an AI believes it. What we do: record text is sent only inside JSON, where it can't end its quotes; one line in front says that it is data; the instructions say it once more; what an AI can do is limited as above, and can be traced and mostly be undone.

## Who is connected

For 30 days the server keeps which token was used by an AI, the name the program gives itself (it can be anything), the last time and calls per day. Admins see all of it, everybody sees it for their own tokens. No arguments and no answers are kept.
