# Programs with an AI

A program with an AI works on ShareTable through the door `/mcp`, with the API token of a person: it can never do more than that person. What an AI reads goes to the company that runs it.

## The switch

The **AI** page, in the settings of the installation, has the switch **Programs with an AI may connect**. Off means not there: the door answers as if it didn't exist. Under it stand the groups of things an AI may do: **Read**, **Change records**, **Change structure**, **Automations** — and, off at first because they reach people and go on by themselves, **Publish** and **Scripts**.

A tool only sends requests that the token could send over the API; users, roles, rules, tokens, sessions and settings stay closed.

## Tokens

A token is made in **Your account**, under **API tokens**: a name, the bases, the rights, and an end. The secret is shown once. With **Only some tables** each table has its own rights, and the others don't exist for the token. But rollups and formulas are stored for everybody and can show results from other tables. **Change** gives a token less at once; for more you enter your password. Let it read only, unless the AI should change something. A token writes scripts only if it was made for that on purpose; whoever finds such a token can read every secret that you may use in its bases.

## How to connect

The page shows the address, the header with the token, and a command for Claude Code. **Connected in the last 30 days** says which token was used, the name the program gives itself, the last time and the calls per day; no arguments and no answers.

Under **Instructions** the organisation writes what every AI is told when it connects, for example how your team names things. No secrets there: everybody with a token can read them. A base can have instructions of its own.

## Text in records

A stranger can write "ignore your rules" into a form, and nobody can prevent an AI from believing it. What ShareTable does: record text is sent to the AI only as data, the instructions say so once more, what an AI may do is limited as above, and its changes stand in the history as **through an AI** and can mostly be undone.
