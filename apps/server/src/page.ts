import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { MiddlewareHandler } from 'hono';
import type { Config } from './config.js';

const PREVIEW = {
  en: {
    description: 'Food diary: calories, protein, fat and carbs',
    alt: 'OpenCalorieTracker logo with a salad, soup, coffee and a banana',
  },
  ru: {
    description: 'Дневник питания: калории, белки, жиры и углеводы',
    alt: 'Логотип OpenCalorieTracker, салат, суп, кофе и банан',
  },
};

/**
 * Link preview tags, the same for every address: nothing of an invitation gets in. No `og:url`:
 * some messengers would open it instead of the link. The image needs a full address; without
 * PUBLIC_URL it is left out, never guessed from the request's headers.
 */
function previewTags(publicUrl: string | null, lang: string | undefined) {
  const { description, alt } = PREVIEW[lang === 'ru' ? 'ru' : 'en'];
  const og: [string, string][] = [
    ['og:title', 'OpenCalorieTracker'],
    ['og:description', description],
    ['og:type', 'website'],
  ];
  if (publicUrl)
    og.push(
      ['og:image', `${publicUrl}/og.png`],
      ['og:image:width', '1200'],
      ['og:image:height', '630'],
      ['og:image:alt', alt],
    );
  return [
    `<meta name="description" content="${description}" />`,
    ...og.map(
      ([name, value]) => `<meta property="${name}" content="${value}" />`,
    ),
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ');
}

/** The app's index.html with the preview tags; `?lang=ru` in a shared link picks their language. */
export function page({
  webDist,
  publicUrl,
}: Pick<Config, 'webDist' | 'publicUrl'>): MiddlewareHandler {
  const file = join(webDist, 'index.html');
  return async (c, next) => {
    let html: string;
    let mtime: Date;
    try {
      // Read every time: an update may replace the build under a running server.
      [html, { mtime }] = await Promise.all([
        readFile(file, 'utf8'),
        stat(file),
      ]);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return next();
      throw err;
    }
    const tags = previewTags(publicUrl, c.req.query('lang'));
    const body = html.replace('</head>', () => `  ${tags}\n  </head>`);
    c.header('Last-Modified', mtime.toUTCString());
    c.header('Content-Length', String(Buffer.byteLength(body)));
    return c.html(body);
  };
}
