import { afterAll, expect, it, vi } from 'vitest';
import { aiSetup, apiError, mockModel } from '../test/ai.js';

// Own file: the no-vision flag is module state kept until restart, and vitest isolates modules per file.
const refused = () => apiError(400, 'this model does not support image input');
const egg = {
  name: 'Egg',
  grams: 50,
  kcal: 78,
  proteinG: 6.3,
  fatG: 5.3,
  carbsG: 0.6,
  confidence: 0.96,
  unit: 'g',
};
const t = await aiSetup(mockModel(refused(), refused()), {
  AI_PROVIDER: 'openai-compatible',
  AI_MODEL: 'vision-1',
  AI_BASE_URL: 'https://llm.example.com/v1',
});
await t.ai.applyFallback(
  {
    provider: 'openai-compatible',
    model: 'v2',
    apiKey: 'k',
    baseUrl: 'https://llm.example.com/v1',
    source: 'admin',
  },
  mockModel({ dishes: [egg] }, { dishes: [egg] }),
);
afterAll(() => t.cleanup());

it('a text-only primary with a fallback that reads photos: photos go through', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const id = await t.upload();
  // First the primary refuses and is marked; then the gate still lets the photo reach the fallback.
  for (let i = 0; i < 2; i++) {
    const res = await t.recognize(id);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      answeredBy: { model: 'v2', source: 'server_fallback' },
    });
  }
  expect(await t.status()).toMatchObject({ recognition: 'no_vision' });
});
