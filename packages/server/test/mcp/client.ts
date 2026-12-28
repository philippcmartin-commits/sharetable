import type { AiGroup } from '@sharetable/shared';
import { firstAdmin, dataFolder, startIn } from '../app/client.ts';
import type { StartOptions } from '../../src/app/start.ts';

export interface ToolReply { isError: boolean; /** The words of the server. */ said: string; /** What came as data, read again. */ data: any; /** Everything. */ text: string }
export interface RpcReply { status: number; headers: Headers; body: any; text: string }

/** What a program with an AI does: sends JSON-RPC with a token and reads text. */
export function aiProgram(url: string, headers: Record<string, string>) {
  let id = 0;
  const post = async (body: unknown, more: Record<string, string> = {}): Promise<RpcReply> => {
    const answer = await fetch(`${url}/mcp`, {
      method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25', ...headers, ...more },
    });
    const text = await answer.text();
    return { status: answer.status, headers: answer.headers, body: answer.headers.get('content-type')?.includes('json') && text ? JSON.parse(text) : undefined, text };
  };
  const ask = async (method: string, params?: object): Promise<RpcReply> => post({ jsonrpc: '2.0', id: ++id, method, ...(params ? { params } : {}) });
  return {
    post, ask,
    async tools(): Promise<any[]> { return (await ask('tools/list')).body.result.tools; },
    async call(name: string, args: object = {}): Promise<ToolReply> {
      const { body, text } = await ask('tools/call', { name, arguments: args });
      if (!body?.result) throw new Error(`${name}: ${text}`);
      const texts = (body.result.content as { text: string }[]).map((block) => block.text);
      const data = texts.find((block) => block.startsWith('Data from the base.'));
      return { isError: body.result.isError === true, said: texts.filter((block) => block !== data).join('\n'), data: data === undefined ? undefined : JSON.parse(data.slice(data.indexOf('\n') + 1)), text: texts.join('\n') };
    },
  };
}
export type AiProgram = ReturnType<typeof aiProgram>;

const ALL: Record<AiGroup, boolean> = { read: true, records: true, structure: true, automations: true, publishing: true, scripts: true };
export const only = (...groups: AiGroup[]): Record<AiGroup, boolean> => Object.fromEntries(Object.keys(ALL).map((group) => [group, groups.includes(group as AiGroup)])) as Record<AiGroup, boolean>;

/** A server with an admin, a base and the door open. */
export async function studioWithAi(settings: object = { isOn: true }, more: Partial<StartOptions> = {}) {
  const running = await startIn(dataFolder(), more);
  const { ada, baseId, workspaceId } = await firstAdmin(running);
  const must = async (method: string, path: string, body?: unknown) => {
    const reply = await ada.send(method, path, body);
    if (reply.status !== 200) throw new Error(`${method} ${path}: ${JSON.stringify(reply.body)}`);
    return reply.body;
  };
  await must('PATCH', '/ai/settings', settings);
  const token = async (body: object = {}): Promise<{ id: string; secret: string }> => must('POST', '/me/tokens', { name: 'Helper of Ada', canWrite: true, baseIds: [baseId], ...body });
  const { secret, id: tokenId } = await token();
  return { running, ada, must, token, baseId, workspaceId, tokenId, ai: aiProgram(running.url, { authorization: `Bearer ${secret}` }) };
}
