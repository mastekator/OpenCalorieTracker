import type { Locale } from '@oct/shared';

type Text = { summary: string; items: string[] };

/** One released version for «What's new» (ADR-0067 §1): words for the user, not for the admin. */
export type WhatsNewEntry = {
  /** As in apps/server/package.json. */
  version: string;
  /** Release date, YYYY-MM-DD. */
  date: string;
  en: Text;
} & Partial<Record<Locale, Text>>;

/** Newest first. A release adds its entry in EN and RU, see CONTRIBUTING.md «Releasing». */
export const ENTRIES: WhatsNewEntry[] = [
  {
    version: '0.8.1',
    date: '2026-12-18',
    en: {
      summary: 'The weekly check-in explains your weight in plain words',
      items: [
        'Under the weekly check-in, AI explains in plain words why your weight moved the way it did this week.',
        'The explanation comes once a week, or on «Explain in words» if you turn the automatic one off in the AI settings.',
        'The AI settings show what is sent for the explanation: no photos, name or email.',
        'The explanation and the period report ask for your consent to the server AI instead of showing an error.',
      ],
    },
    ru: {
      summary: 'Итоги недели объясняют изменение веса простыми словами',
      items: [
        'Под итогами недели ИИ простыми словами объясняет, почему вес за неделю изменился именно так.',
        'Объяснение приходит раз в неделю или по кнопке «Пояснить словами», если автоматическое выключено в настройках ИИ.',
        'В настройках ИИ видно, что отправляется для объяснения: без фото, имени и почты.',
        'Объяснение и отчёт за период сначала спрашивают согласие на ИИ сервера, а не показывают ошибку.',
      ],
    },
  },
  {
    version: '0.8.0',
    date: '2026-12-17',
    en: {
      summary:
        'An app for iOS and Android, a weekly check-in and a new period report',
      items: [
        'A mobile app for iOS and Android: sign in to your server, take photos with the phone camera and get meal reminders.',
        'Apple Health and Health Connect: meals are written to health, and calories burned show on Today.',
        'A weekly check-in: how your weight went this week and whether your target still fits.',
        'A reworked period report that you can share as an image, text or PDF.',
        'Body fat from smart scales: enter it with your weight or bring it in from the scale app.',
        'Vitamins and minerals from the package label, and the composition of your supplements.',
        'An AI assistant such as Claude can log meals, drinks and weight for you if you allow it.',
      ],
    },
    ru: {
      summary:
        'Приложение для iOS и Android, итоги недели и новый отчёт за период',
      items: [
        'Приложение для iOS и Android: вход на ваш сервер, фото камерой телефона и напоминания о еде.',
        'Apple Health и Health Connect: еда записывается в «Здоровье», а сожжённые калории видны на «Сегодня».',
        'Итоги недели: как менялся вес за неделю и подходит ли ещё ваша цель.',
        'Новый отчёт за период: им можно поделиться картинкой, текстом или PDF.',
        'Процент жира с умных весов: введите вместе с весом или перенесите из приложения весов.',
        'Витамины и минералы с упаковки и состав ваших добавок.',
        'ИИ-ассистент, например Claude, может сам записывать еду, напитки и вес, если вы разрешите.',
      ],
    },
  },
];
