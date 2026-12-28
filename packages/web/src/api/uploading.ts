/** Sends a file and tells how far it is, which `fetch` can't. `share` goes from 0 to 1. Rejects without an answer, or when `signal` stops it. */
export function uploading(address: string, { headers, body, signal, onProgress }: {
  headers: Record<string, string>; body: FormData; signal?: AbortSignal; onProgress: (share: number) => void;
}): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = (): void => { reject(new Error('No answer')); };
    request.open('POST', address);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.addEventListener('progress', ({ lengthComputable, loaded, total }) => { if (lengthComputable && total > 0) onProgress(loaded / total); });
    request.addEventListener('load', () => {
      const { status, responseText } = request;
      resolve({ ok: status >= 200 && status < 300, status, json: async () => JSON.parse(responseText) as unknown });
    });
    request.addEventListener('error', fail);
    request.addEventListener('abort', fail);
    if (signal?.aborted) { fail(); return; }
    signal?.addEventListener('abort', () => { request.abort(); }, { once: true });
    request.send(body);
  });
}
