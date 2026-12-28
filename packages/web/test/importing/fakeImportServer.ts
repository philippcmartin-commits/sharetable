import { vi } from 'vitest';

interface Asked {
  url: string;
  key: string | null;
  rows: Record<string, string>[];
  convertText: boolean;
}

/** A server for createRecords: batches in one answer, value refusals, a repeated key and lost answers. */
export class FakeImportServer {
  rows: Record<string, string>[] = [];
  requests: Asked[] = [];
  keys = new Map<string, Record<string, unknown>[]>();
  refuse: (fields: Record<string, string>) => string | null = () => null;
  failBefore: { code: string; message: string } | null = null;
  loseAnswerOnce = false;

  constructor() {
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const body = typeof init.body === 'string'
        ? JSON.parse(init.body) as { records?: { fields: Record<string, string> }[]; convertText?: boolean }
        : {};
      const headers = (init.headers ?? {}) as Record<string, string>;
      const key = headers['idempotency-key'] ?? null;
      const rows = (body.records ?? []).map(({ fields }) => fields);
      this.requests.push({ url, key, rows, convertText: body.convertText === true });
      if (key !== null && this.keys.has(key)) {
        return Response.json({ records: this.keys.get(key), readAt: 10, created: [] });
      }
      if (this.failBefore !== null) {
        const error = this.failBefore;
        this.failBefore = null;
        return Response.json({ error }, { status: 500 });
      }
      let bad = -1;
      let message = '';
      rows.forEach((fields, index) => {
        if (bad >= 0) return;
        const why = this.refuse(fields);
        if (why !== null) { bad = index; message = why; }
      });
      if (bad >= 0) {
        return Response.json(
          { error: { code: 'invalidValue', message, path: ['records', bad, 'fields'] } },
          { status: 422 },
        );
      }
      const made = rows.map((fields, index) => ({
        id: `rec${this.rows.length + index}`, number: this.rows.length + index, revision: 1,
        createdAt: '', fields: { ...fields },
      }));
      for (const fields of rows) this.rows.push({ ...fields });
      if (key !== null) this.keys.set(key, made);
      if (this.loseAnswerOnce) {
        this.loseAnswerOnce = false;
        throw new TypeError('network lost');
      }
      return Response.json({ records: made, readAt: 10, created: made.map(({ id }) => id) });
    });
  }
}
