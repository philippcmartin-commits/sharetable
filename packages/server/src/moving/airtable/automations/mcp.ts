import type { WebClient } from '../../web/client.ts';
import { AirtableTrouble, troubleIn } from '../api.ts';
import { at, isTrueAt, listAt, textAt } from '../loose.ts';
import { readJson } from '../../../data/moving/parcel/json.ts';
import { automationsIn } from './shape.ts';
import type { AutomationThere } from './shape.ts';

const PROTOCOL = '2025-06-18';
/** The only two that are ever called. Both just read. */
type ReadingTool = 'list_automations' | 'get_automation';

/** Reads automations over the MCP server of Airtable, because the Web API has none. Nothing here can change something there. */
export class AirtableAutomations {
  readonly #web: WebClient;
  readonly #address: string;
  readonly #patience: { patienceSeconds?: number };
  #session: Promise<Readonly<Record<string, string>>> | null = null;
  #count = 0;
  constructor(web: WebClient, address: string, patienceSeconds?: number) { this.#web = web; this.#address = address; this.#patience = patienceSeconds === undefined ? {} : { patienceSeconds }; }

  async list(baseId: string): Promise<AutomationThere[]> { return automationsIn(await this.#call('list_automations', { baseId })); }
  read(baseId: string, automationId: string): Promise<unknown> { return this.#call('get_automation', { baseId, automationId }); }

  async #call(name: ReadingTool, args: Record<string, string>): Promise<unknown> {
    const result = await this.#ask('tools/call', { name, arguments: args }, await (this.#session ??= this.#open()));
    if (isTrueAt(result, 'isError')) throw new AirtableTrouble('refused');
    const structured = at(result, 'structuredContent');
    if (structured !== undefined && structured !== null) return structured;
    for (const part of listAt(result, 'content')) { const read = readJson(textAt(part, 'text') ?? ''); if (read) return read.value; }
    throw new AirtableTrouble('broken');
  }
  async #open(): Promise<Readonly<Record<string, string>>> {
    let session: string | undefined;
    const result = await this.#ask('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'ShareTable', version: '1' } }, {}, (headers) => { session = [headers['mcp-session-id']].flat()[0]; });
    const headers = { 'mcp-protocol-version': textAt(result, 'protocolVersion') ?? PROTOCOL, ...(session === undefined ? {} : { 'mcp-session-id': session }) };
    // Answered with nothing at all, which the client can't tell from a broken answer. Servers that need it have it by then.
    try { await this.#web.json(this.#address, { body: { jsonrpc: '2.0', method: 'notifications/initialized' }, headers, isAnswer: () => true, patienceSeconds: 0 }); } catch (error) {
      const trouble = troubleIn(error);
      if (!(trouble instanceof AirtableTrouble)) throw trouble;
    }
    return headers;
  }
  async #ask(method: string, params: object, headers: Readonly<Record<string, string>>, more?: (headers: Readonly<Record<string, string | string[] | undefined>>) => void): Promise<unknown> {
    const id = (this.#count += 1);
    let answer;
    try { answer = await this.#web.json(this.#address, { body: { jsonrpc: '2.0', id, method, params }, headers, isAnswer: (message) => at(message, 'id') === id, ...this.#patience }); } catch (error) { throw troubleIn(error); }
    if (answer.status === 401 || answer.status === 403) throw new AirtableTrouble('refused');
    if (answer.status !== 200) throw new AirtableTrouble(answer.status === 404 ? 'gone' : 'broken');
    more?.(answer.headers);
    if (at(answer.value, 'error') !== undefined) throw new AirtableTrouble('refused');
    const result = at(answer.value, 'result');
    if (result === undefined) throw new AirtableTrouble('broken');
    return result;
  }
}
