// A stand-in for an OpenAI-compatible model, for checking the plumbing without a key.
// It answers every turn with a short text, or with a tool call when the latest
// user text starts with "!tool name {json}".
//   node eval/fake-model.mjs [port]
import http from 'node:http';

const port = Number(process.argv[2] ?? 11556);
let calls = 0;

http.createServer(async (req, res) => {
  let raw = '';
  for await (const c of req) raw += c;
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname.endsWith('/models')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake', object: 'model' }] }));
  }
  const body = raw ? JSON.parse(raw) : {};
  calls += 1;
  const msgs = body.messages ?? [];
  const last = msgs.at(-1);
  const text = typeof last?.content === 'string' ? last.content : (last?.content ?? []).map((p) => p.text ?? '').join('');
  let message = { role: 'assistant', content: `fake model reply ${calls}` };
  const m = last?.role === 'user' && text.match(/!tool (\w+) (\{.*\})/s);
  if (m) message = { role: 'assistant', content: null, tool_calls: [{ id: `call_${calls}`, type: 'function', function: { name: m[1], arguments: m[2] } }] };
  if (last?.role === 'tool') message = { role: 'assistant', content: `tool said: ${String(last.content).slice(0, 300)}` };
  if (process.env.FAKE_DUMP) (await import('node:fs')).writeFileSync(`${process.env.FAKE_DUMP}/req-${calls}.json`, raw);
  if (process.env.FAKE_LOG) console.log(JSON.stringify({ n: calls, tools: (body.tools ?? []).map((t) => t.function?.name), last: text.slice(-400) }));
  const finish = message.tool_calls ? 'tool_calls' : 'stop';
  if (body.stream) {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (delta, fr = null) => res.write(`data: ${JSON.stringify({ id: `c${calls}`, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta, finish_reason: fr }] })}\n\n`);
    if (message.tool_calls) chunk({ role: 'assistant', tool_calls: message.tool_calls.map((t, index) => ({ index, ...t })) });
    else chunk({ role: 'assistant', content: message.content });
    chunk({}, finish);
    res.write(`data: ${JSON.stringify({ id: `c${calls}`, object: 'chat.completion.chunk', created: 0, model: body.model, choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } })}\n\n`);
    res.end('data: [DONE]\n\n');
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ id: `c${calls}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, message, finish_reason: finish }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }));
}).listen(port, '127.0.0.1', () => console.log(`fake model on http://127.0.0.1:${port}/v1`));
