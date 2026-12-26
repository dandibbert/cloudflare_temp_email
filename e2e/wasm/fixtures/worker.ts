import { parse_message_wrapper } from 'mail-parser-wasm-worker';
import worker from '../../fixtures/worker';

// This fixture alone maps a reserved example hostname to the local test webhook.
// The production SSRF validator remains active for saving and delivering the URL.
const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input, init) => {
  if (typeof input === 'string') {
    const url = new URL(input);
    if (url.protocol === 'http:' && url.hostname === 'wasm-webhook.example' &&
        url.port && ['/user', '/admin'].includes(url.pathname)) {
      url.hostname = '127.0.0.1';
      return realFetch(url.href, init);
    }
  }
  return realFetch(input, init);
};

export default {
  ...worker,
  async fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    if (new URL(request.url).pathname === '/__test/wasm_parse' && request.method === 'POST') {
      const parsed = parse_message_wrapper(await request.text());
      return Response.json({
        sender: parsed.sender, subject: parsed.subject, text: parsed.text, html: parsed.body_html,
        bodyFormat: parsed.bodyFormat,
        headers: parsed.headers.map(header => ({ key: header.key.toLowerCase(), value: header.value })),
        attachments: parsed.attachments.map(file => ({
          filename: file.filename, content: [...file.content], content_type: file.content_type,
        })),
      });
    }
    return worker.fetch(request, env, ctx);
  },
};
