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
        'The explanation comes once a week, or on the Explain in words button if you turn the automatic one off in the AI settings.',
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
        'Apple Health and Health Connect: meals are saved there, and calories burned show on Today.',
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
        'Apple Health и Health Connect: еда сохраняется туда, а сожжённые калории видны на «Сегодня».',
        'Итоги недели: как менялся вес за неделю и подходит ли ещё ваша цель.',
        'Новый отчёт за период: им можно поделиться картинкой, текстом или PDF.',
        'Процент жира с умных весов: введите вместе с весом или перенесите из приложения весов.',
        'Витамины и минералы с упаковки и состав ваших добавок.',
        'ИИ-ассистент, например Claude, может сам записывать еду, напитки и вес, если вы разрешите.',
      ],
    },
  },
  {
    version: '0.4.1',
    date: '2026-11-27',
    en: {
      summary: 'Fixes',
      items: ['Recognizing food from a photo works again with Google Gemini.'],
    },
    ru: {
      summary: 'Исправления',
      items: ['Распознавание еды по фото снова работает с Google Gemini.'],
    },
  },
  {
    version: '0.4.0',
    date: '2026-11-26',
    en: {
      summary:
        'Diary import and export, links to other apps and the edible part of products',
      items: [
        'Save your diary to a file, with or without photos.',
        'Bring your diary over from MyFitnessPal, Cronometer or a spreadsheet: check it before importing and undo an import if needed.',
        'Personal tokens and webhooks let other apps read your diary and hear about new meals.',
        'AI assistants can read your diary if you switch it on.',
        'The AI reads the whole weight and takes off the inedible part, such as peel; you can change the share in the dish.',
        'Add recipe ingredients from a photo, by barcode or by hand.',
        'Offline edits that clash with a change on another device are kept, and you choose which version stays.',
      ],
    },
    ru: {
      summary:
        'Импорт и выгрузка дневника, связь с другими приложениями и съедобная часть продуктов',
      items: [
        'Сохраните дневник в файл, с фото или без.',
        'Перенесите дневник из MyFitnessPal, Cronometer или таблицы: проверьте перед загрузкой и отмените загрузку, если нужно.',
        'Личные токены и вебхуки позволяют другим приложениям читать дневник и узнавать о новых приёмах пищи.',
        'ИИ-ассистенты могут читать ваш дневник, если вы это включите.',
        'ИИ видит вес целиком и вычитает несъедобную часть, например кожуру; долю можно поменять в блюде.',
        'Ингредиенты рецепта можно добавить по фото, по штрихкоду или вручную.',
        'Правки без сети, которые расходятся с изменением на другом устройстве, не теряются: вы выбираете, какую версию оставить.',
      ],
    },
  },
  {
    version: '0.3.2',
    date: '2026-11-22',
    en: {
      summary: 'Fixes',
      items: [
        'Photo recognition, label reading and the model test work again with Google Gemini.',
      ],
    },
    ru: {
      summary: 'Исправления',
      items: [
        'Распознавание фото, чтение этикеток и проверка модели снова работают с Google Gemini.',
      ],
    },
  },
  {
    version: '0.3.1',
    date: '2026-11-21',
    en: {
      summary: 'Drinks in millilitres, package portions and fixes',
      items: [
        'The recognition screen opens right after you take a photo.',
        'Drinks are counted in ml, or fl oz with US units.',
        'Say how much of a package you ate: packages, servings, pieces or grams.',
        'If the scanned barcode differs from the digits on the label, the other code is offered.',
        'Pet food in a photo is no longer logged as your meal.',
        'Meal and recipe photos open full screen at full size.',
      ],
    },
    ru: {
      summary: 'Напитки в миллилитрах, порции из упаковки и исправления',
      items: [
        'Экран распознавания открывается сразу после снимка.',
        'Напитки считаются в мл, а в американских единицах в fl oz.',
        'Укажите, сколько съели из упаковки: упаковки, порции, штуки или граммы.',
        'Если штрихкод не совпадает с цифрами на этикетке, предлагается второй код.',
        'Корм для животных на фото больше не записывается как ваша еда.',
        'Фото приёмов пищи и рецептов открываются на весь экран в полном размере.',
      ],
    },
  },
  {
    version: '0.3.0',
    date: '2026-11-21',
    en: {
      summary: 'Recipes and barcodes for faster logging',
      items: [
        'Kitchen: recipes with ingredients, yield, steps and a photo, or just calories per 100 g.',
        'Log a portion of a recipe from its card, after cooking or when adding a dish; a hint suggests your recipe for a recognized dish.',
        'Save a meal as a recipe.',
        'Paste a recipe as text and the AI fills in the editor.',
        'The AI suggests a lighter version of a recipe and saves it as a new one.',
        'Barcodes from a photo or typed in are looked up in Open Food Facts; your own products work offline.',
        'You or the admin can turn off barcode lookups on the internet.',
      ],
    },
    ru: {
      summary: 'Рецепты и штрихкоды, чтобы записывать быстрее',
      items: [
        'Кухня: рецепты с ингредиентами, выходом, шагами и фото или просто калории на 100 г.',
        'Порцию рецепта можно записать с его карточки, после готовки или при добавлении блюда; подсказка предлагает ваш рецепт для узнанного блюда.',
        'Приём пищи можно сохранить как рецепт.',
        'Вставьте рецепт текстом, и ИИ заполнит редактор.',
        'ИИ предлагает облегчённую версию рецепта и сохраняет её как новый рецепт.',
        'Штрихкод с фото или введённый вручную ищется в Open Food Facts; ваши продукты работают без сети.',
        'Поиск штрихкодов в интернете можете выключить вы или администратор.',
      ],
    },
  },
  {
    version: '0.2.1',
    date: '2026-11-19',
    en: {
      summary: 'Fixes, a stricter model test and the first recipes',
      items: [
        'Add a photo to a saved meal that has none.',
        'Kitchen, early version: recipes with ingredients, yield, steps and a photo, and a cooking mode that keeps the screen on.',
        'The model test checks every dish it should find, not only the calorie total.',
        'The goal assistant first confirms what it already knows from your profile.',
        'iPhone: no empty bar above the large title on the main screens.',
      ],
    },
    ru: {
      summary: 'Исправления, строже проверка модели и первые рецепты',
      items: [
        'К сохранённому приёму пищи без фото можно добавить фото.',
        'Кухня, ранняя версия: рецепты с ингредиентами, выходом, шагами и фото и режим готовки, в котором экран не гаснет.',
        'Проверка модели смотрит, нашла ли модель каждое блюдо, а не только сумму калорий.',
        'Помощник по цели сначала подтверждает то, что уже знает из профиля.',
        'iPhone: нет пустой полосы над крупным заголовком на главных экранах.',
      ],
    },
  },
  {
    version: '0.2.0',
    date: '2026-11-19',
    en: {
      summary: 'AI settings in the app, refining a meal and a setup wizard',
      items: [
        'Recognize a meal again, or tell the AI in words what to fix.',
        'The AI asks short questions about dishes it is unsure of, answered with one tap.',
        'The admin picks the AI provider, key and model right in Settings, with the model list and prices.',
        'Test a model on sample photos and compare its runs.',
        'A first-run wizard creates the admin account in the browser.',
      ],
    },
    ru: {
      summary:
        'Настройки ИИ в приложении, уточнение приёма пищи и мастер настройки',
      items: [
        'Распознайте приём пищи заново или скажите ИИ словами, что исправить.',
        'ИИ задаёт короткие вопросы о блюдах, в которых не уверен; ответ в одно касание.',
        'Администратор выбирает провайдера ИИ, ключ и модель прямо в настройках, со списком моделей и ценами.',
        'Проверьте модель на примерах фото и сравните её прогоны.',
        'Мастер первого запуска создаёт администратора прямо в браузере.',
      ],
    },
  },
  {
    version: '0.1.1',
    date: '2026-11-17',
    en: {
      summary: 'Fixes',
      items: [
        'Clear messages when the AI model is not found or takes too long; Gemini recognizes photos faster.',
        'The sign-in screen says exactly what is wrong with the setup.',
        'Layout fixes on phones and on desktop.',
      ],
    },
    ru: {
      summary: 'Исправления',
      items: [
        'Понятные сообщения, если модель ИИ не найдена или отвечает слишком долго; Gemini распознаёт фото быстрее.',
        'Экран входа называет, что именно не так с настройкой.',
        'Исправления вёрстки на телефоне и на компьютере.',
      ],
    },
  },
  {
    version: '0.1.0',
    date: '2026-11-17',
    en: {
      summary: 'First release',
      items: [
        'Log food from a photo, your photo library or by drag and paste on desktop, recognized by the AI you connect, or enter it by hand without AI.',
        'Fix names and portions, add or remove dishes.',
        'Today, the diary by day, and week and month charts.',
        'A daily goal from your body data with a step-by-step explanation, or your own numbers; set it in a form or by chatting with the goal assistant.',
        'A weight log with a trend.',
        'Sign in with a passkey or a password, and invite others.',
        'Install to the home screen, works offline, light and dark themes, metric and US units, English and Russian.',
      ],
    },
    ru: {
      summary: 'Первый выпуск',
      items: [
        'Еда по фото, из галереи или перетаскиванием и вставкой на компьютере, распознаёт подключённый вами ИИ; без ИИ можно ввести вручную.',
        'Правьте названия и порции, добавляйте и удаляйте блюда.',
        '«Сегодня», дневник по дням, графики за неделю и месяц.',
        'Дневная норма по вашим данным с пошаговым объяснением или свои числа; цель задаётся в форме или в разговоре с помощником.',
        'Журнал веса с трендом.',
        'Вход по ключу доступа или паролю, приглашения.',
        'Установка на главный экран, работа без сети, светлая и тёмная тема, метрические и американские единицы, русский и английский.',
      ],
    },
  },
];
