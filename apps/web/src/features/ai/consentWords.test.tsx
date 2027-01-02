import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { Meal, MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider, useMeals } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { clearLocal } from '../../data/user';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { en } from '../../i18n/locales/en';
import ru from '../../i18n/locales/ru';
import { loadDict } from '../../i18n/translate';
import { PackageMicrosForm } from '../../ui/PackageMicrosForm/PackageMicrosForm';
import { ToastProvider } from '../../ui/Toast/Toast';
import { AiPasteScreen } from '../kitchen/AiPasteScreen';
import { PILAF } from '../kitchen/fixtures';
import { IngredientPhotoSheet } from '../kitchen/IngredientPhotoSheet';
import { LighterScreen } from '../kitchen/LighterScreen';
import { RecipeScreen } from '../kitchen/RecipeScreen';
import { RecognitionScreen } from '../meals/RecognitionScreen';
import { usePackages } from '../meals/usePackages';
import { useMicros } from '../micros/useMicros';
import { usePackRead } from '../micros/usePackRead';
import { AddSupplementSheet } from '../supplements/AddSupplementSheet';
import { SupplementForm } from '../supplements/SupplementForm';
import { AiConsentProvider } from './AiConsent';

// jsdom has no canvas: the photo goes as is.
vi.mock('../meals/prepareImage', async (original) => ({
  ...(await original<typeof import('../meals/prepareImage')>()),
  prepareImage: async (file: Blob) => file,
}));

const USER = { id: 1499 } as MeResponse;
const DAY = '2026-12-03';
const CODE = '4006381333931';
const dicts = { en, ru };

/** The words of OCT-1499, not read from the dictionaries: they change only with the designer. */
const noCamera = {
  en: 'No location or camera data',
  ru: 'Без геолокации и данных камеры',
};
const noPhotos = { en: 'No photos', ru: 'Без фото' };
const recognition = {
  en: 'AI recognition needs to send data to an outside service.',
  ru: 'Для распознавания ИИ нужно передать данные внешнему сервису.',
};
const general = {
  en: 'AI needs to send data to an outside service.',
  ru: 'Для работы ИИ нужно передать данные внешнему сервису.',
};
const dishes = {
  what: {
    en: 'Food photo; if you have them, names of recipes and cooked dishes (yours and those shared with you), names of your drinks, and dietary restrictions',
    ru: 'Фото еды; если есть\u00a0— названия рецептов и готовых блюд, ваших и открытых вам, названия ваших напитков, ограничения в питании',
  },
  sub: noCamera,
  lead: recognition,
};
const photo = {
  what: { en: 'Your photo', ru: 'Ваше фото' },
  sub: noCamera,
  lead: recognition,
};
const paste = {
  what: {
    en: 'The recipe text you pasted',
    ru: 'Текст рецепта, который вы вставили',
  },
  sub: noPhotos,
  lead: general,
};
const lighter = {
  what: {
    en: 'Recipe: name, servings, cooked weight, ingredients with grams, kcal and macros',
    ru: 'Рецепт: название, порции, вес готового блюда, ингредиенты с граммами, ккал и БЖУ',
  },
  sub: { en: 'No steps or photos', ru: 'Без шагов и фото' },
  lead: general,
};
const recipeMicros = {
  what: {
    en: 'Recipe ingredient names and their kcal per 100 g',
    ru: 'Названия ингредиентов рецепта и их ккал на 100\u00a0г',
  },
  sub: {
    en: 'No recipe name, amounts, steps or photos',
    ru: 'Без названия рецепта, количеств, шагов и фото',
  },
  lead: general,
};
const dayMicros = {
  what: {
    en: 'Dishes of the day: names, grams and kcal',
    ru: 'Блюда за день: названия, граммы и ккал',
  },
  sub: { en: 'No photos, date or times', ru: 'Без фото, даты и времени' },
  lead: general,
};

const file = () => new File(['x'], 'a.jpg', { type: 'image/jpeg' });
const none = () => {};
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));
const pick = async () => {
  const input = await waitFor(() => {
    const el = document.querySelector('input[type=file]');
    expect(el).toBeTruthy();
    return el!;
  });
  fireEvent.change(input, { target: { files: [file()] } });
};

function Package() {
  const { shootLabel, onLabel } = usePackages({
    codes: [],
    rows: [],
    setRows: none,
    onReplace: none,
  });
  return (
    <>
      <button onClick={() => shootLabel(CODE)}>label</button>
      <input type="file" onChange={onLabel} />
    </>
  );
}
function Pack() {
  return (
    <PackageMicrosForm
      product="Yogurt"
      unit="g"
      grams={100}
      read={usePackRead()}
      onSave={none}
      onBack={none}
    />
  );
}
function Day() {
  const { line, sheet } = useMicros(DAY, useMeals(DAY), [], false, none, none);
  return (
    <>
      {line}
      {sheet}
    </>
  );
}

const MEAL = {
  id: 1,
  clientId: 'm1',
  eatenAt: `${DAY}T08:00:00.000Z`,
  tzOffsetMin: 0,
  localDate: DAY,
  mealType: 'lunch',
  photo: null,
  recalcOffer: false,
  items: [
    {
      name: 'Plov',
      grams: 100,
      unit: 'g',
      kcal: 100,
      proteinG: 1,
      fatG: 1,
      carbsG: 1,
      source: 'ai',
      micros: null,
    },
  ],
  kcal: 100,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
  editRev: 1,
} as unknown as Meal;

type Dict = typeof en;
type Case = {
  action: string;
  words: typeof photo;
  /** The request that is refused. */
  url: string;
  ui: ReactNode;
  act?: (d: Dict) => Promise<unknown>;
};
const cases: Case[] = [
  {
    action: 'dishes in a photo',
    words: dishes,
    url: '/api/photos/p1/recognize',
    ui: <RecognitionScreen photoId="p1" />,
  },
  {
    action: 'a package in a meal',
    words: photo,
    url: '/api/photos/p1/recognize',
    ui: <Package />,
    act: async () => {
      await press('label');
      await pick();
    },
  },
  {
    action: 'the table on a package',
    words: photo,
    url: '/api/photos/p1/recognize',
    ui: <Pack />,
    act: async () => {
      fireEvent.change(await screen.findByTestId('pack-photo'), {
        target: { files: [file()] },
      });
    },
  },
  {
    action: 'products in a photo',
    words: photo,
    url: '/api/photos/p1/recognize',
    ui: (
      <IngredientPhotoSheet
        file={file()}
        units="metric"
        free={5}
        onAdd={none}
        onRetake={none}
        onManual={none}
        onClose={none}
      />
    ),
  },
  {
    action: 'a supplement label from its form',
    words: photo,
    url: '/api/supplements/photo',
    ui: <SupplementForm photo onClose={none} />,
    act: pick,
  },
  {
    action: 'a supplement label from the add sheet',
    words: photo,
    url: '/api/supplements/photo',
    ui: <AddSupplementSheet open photo onClose={none} onManual={none} />,
    act: pick,
  },
  {
    action: 'a recipe from text',
    words: paste,
    url: '/api/ai/recipes/parse',
    ui: <AiPasteScreen />,
    act: async (d) => {
      fireEvent.change(await screen.findByLabelText(d.paste.label), {
        target: { value: 'Pilaf' },
      });
      await press(d.paste.parse);
    },
  },
  {
    action: '«Make it lighter»',
    words: lighter,
    url: `/api/ai/recipes/${PILAF.id}/lighter`,
    ui: <LighterScreen id={String(PILAF.id)} />,
  },
  {
    action: 'micros of a recipe',
    words: recipeMicros,
    url: `/api/ai/recipes/${PILAF.id}/micros`,
    ui: <RecipeScreen id={String(PILAF.id)} />,
    act: (d) => press(d.recipe.micros),
  },
  {
    action: 'micros of a day',
    words: dayMicros,
    url: '/api/ai/day-micros',
    ui: <Day />,
    act: async (d) => {
      fireEvent.click(
        await screen.findByRole('button', {
          name: new RegExp(`^${d.micros.title}`),
        }),
      );
      await press(d.micros.est.action);
    },
  },
];

let refused: string[];
beforeEach(() => {
  refused = [];
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = none;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/photos') return Response.json({ photoId: 'p1' });
    if (url === '/api/ai/status')
      return Response.json({
        recognition: 'ready',
        interview: 'ready',
        providerName: 'AI',
        baseUrlHost: null,
        refineLimit: null,
      });
    if (url === '/api/ai/consents')
      return Response.json({ consents: [], server: null, fallback: null });
    if (url === '/api/photos/p1/barcodes') return Response.json({ codes: [] });
    if (url.startsWith('/api/sync'))
      return Response.json({
        rev: 1,
        more: false,
        meals: [MEAL],
        deletedMealClientIds: [],
      });
    if (init?.method === 'POST') {
      refused.push(url.split('?')[0]!);
      return Response.json(
        {
          error: {
            code: 'ai_consent_required',
            details: {
              providerKey: 'openai',
              provider: 'openai',
              aiSource: 'server',
            },
          },
        },
        { status: 403 },
      );
    }
    return Response.json({ error: { code: 'internal' } }, { status: 500 });
  });
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearLocal(USER.id);
  localStorage.clear();
  history.replaceState(null, '', '/');
});

// «Refine», with the photo and without: MealEditExisting.test.tsx.
it.each(
  (['en', 'ru'] as const).flatMap((locale) =>
    cases.map((c) => ({ ...c, locale })),
  ),
)(
  '$locale: the consent sheet for $action names what it sends (OCT-1499)',
  async ({ locale, words, url, ui, act: start }) => {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    const db = await openUserDb(USER.id);
    await db.put('kv', 1, 'fullSyncAt');
    await db.put('recipes', PILAF);
    await db.put(
      'kv',
      { locale, theme: 'system', microsEnabled: true, units: 'metric' },
      'settings',
    );
    db.close();
    const { hook, searchHook } = memoryLocation({ path: '/' });
    render(
      <I18nProvider>
        <ToastProvider>
          <SessionContext value={{ user: USER } as never}>
            <DataProvider user={USER}>
              <AiConsentProvider>
                <Router hook={hook} searchHook={searchHook}>
                  {ui}
                </Router>
              </AiConsentProvider>
            </DataProvider>
          </SessionContext>
        </ToastProvider>
      </I18nProvider>,
    );
    await act(() => loadDict(locale));
    await start?.(dicts[locale] as Dict);
    const title = await screen.findByRole('heading', {
      name: locale === 'en' ? /^Send data to/ : /^Отправлять данные в/,
    });
    const sheet = within(title.closest('dialog')!);
    // Exact, no-break spaces included.
    const exact = { normalizer: (s: string) => s };
    const what = sheet.getByText(words.what[locale], exact);
    expect(within(what).getByText(words.sub[locale], exact)).toBeTruthy();
    expect(
      sheet.getByText((s) => s.startsWith(words.lead[locale])),
    ).toBeTruthy();
    expect(refused).toEqual([url]);
  },
);
