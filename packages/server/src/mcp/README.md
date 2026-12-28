# mcp

The door for programs with an AI: MCP over HTTP at `/mcp` (decision 019). Written by hand, without a package. Start at `door.ts`.

| File or folder | Job |
|---|---|
| `door.ts` | The address: on or off, token, origin, limits, one body in and one answer out |
| `messages.ts` | JSON-RPC: what may be in a body, IDs, error codes |
| `methods.ts` | `initialize`, `ping`, listing and calling tools, the versions of the protocol, what a switched-off group takes away |
| `offered.ts` | Which tools a token is shown |
| `toolRoutes.ts` | Which routes stand behind which tool, and which routes have none, with the reason |
| `ask.ts` | Sends a request of a tool through the whole server |
| `tool.ts` | What a tool is, and the check of its arguments |
| `saying.ts` | Answers and refusals as text: the mark for data, the longest answer, parts |
| `tools` | The tools, one file for each topic |
| `guide` | What `read_guide` says, with examples as data |

Rules:

- **A tool only calls routes, through `ask`.** Never the data layer, never a handler. Then it can do nothing that the same token could not do over HTTP. A new route for a tool goes into `toolRoutes.ts` first.
- A route that takes tokens has a tool, or a reason in `WITHOUT_TOOL`. `test/mcp/toolRoutes.test.ts` has the list of what may never be reached.
- What stands in a base goes out as `data`, inside JSON. `note` is for words of the server and never has a name or a value from a base in it.
- Everything in `description` is read by every connected AI before it does anything. The whole list has to stay below 100,000 characters; keep long things in the guide.
- An error says what is wrong, where, and what to do next. The first two come from the route.
- Nothing is remembered between two requests.
