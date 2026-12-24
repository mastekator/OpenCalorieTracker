import { createServer } from 'node:http';

/** playwright.config.ts points the server of ai-limit.spec.ts here. */
export const PROVIDER_PORT = 3313;

/** What the next requests get: the answer of the model as JSON, or 429. */
type Reply = { answer: object } | 'limit';

/** An `openai-compatible` provider on this machine; until told otherwise the limit is used up. */
export async function startProvider() {
  let reply: Reply = 'limit';
  const server = createServer((req, res) => {
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    req.resume();
    req.on('end', () => {
      // An error, so that a request to a wrong address cannot pass for an answer.
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions')
        return send(404, { error: { message: `No ${req.method} ${req.url}` } });
      if (reply === 'limit')
        return send(429, {
          error: { message: 'Quota exceeded', code: 'insufficient_quota' },
        });
      send(200, {
        id: 'fake',
        object: 'chat.completion',
        created: 0,
        model: 'fake',
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: JSON.stringify(reply.answer),
            },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    });
  });
  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(PROVIDER_PORT, '127.0.0.1', done);
  });
  return {
    answers: (answer: object) => void (reply = { answer }),
    limit: () => void (reply = 'limit'),
    close: async () => {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}
