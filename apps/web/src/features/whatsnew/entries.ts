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
    version: '0.9.2',
    date: '2027-01-02',
    en: {
      summary:
        'Servings from cooked dishes, shared recipes in photo questions, and what now goes to AI',
      items: [
        'If you opened your recipes or fridge to someone: names of recipes and cooked dishes may now go to that person’s AI when they log food from a photo. Your name and the ingredients are not sent.',
        'Don’t want that? Hide a recipe: “Hide from others” in its menu. Or close access: Settings → People → the person’s name.',
        'The “What is it?” question about a photo now offers recipes opened to you and cooked dishes from the fridge. The serving comes off the leftovers right away.',
      ],
    },
    ru: {
      summary:
        'Порция из готового блюда, общие рецепты в вопросах по фото и что теперь уходит в ИИ',
      items: [
        'Если вы открыли кому-то рецепты или холодильник: названия рецептов и готовых блюд теперь могут уйти в ИИ этого человека при разборе фото еды. Ваше имя и состав блюд не передаются.',
        'Не хотите этого? Скройте рецепт: «Не показывать другим» в его меню. Или закройте доступ: «Настройки» → «Люди» → имя человека.',
        'В вопросе «Что это?» по фото теперь есть рецепты, которые вам открыли, и готовые блюда из холодильника. Порция сразу вычитается из остатка.',
      ],
    },
  },
  {
    version: '0.9.1',
    date: '2026-12-30',
    en: {
      summary:
        'Food together: split dishes, share a fridge and recipes, and see a plate as one dish',
      items: [
        'Food on one plate is one dish with parts: change the weight of the whole dish or of any part.',
        'Connect with people on your server and split a meal or a dish: each of you logs your own share.',
        'Run one fridge together and open your recipes to each other.',
        'AI checks a recipe against your dietary restrictions and names the ingredients that may not suit you.',
        'A body fat goal next to the target weight, with progress on the Body fat tab.',
        'The calorie target no longer jumps after a short change in water weight, and the app says why it keeps it.',
        'Vitamins and minerals are estimated for dishes from a photo.',
      ],
    },
    ru: {
      summary:
        'Еда вместе: делите блюда, ведите общий холодильник и рецепты, а тарелка — одно блюдо',
      items: [
        'Еда на одной тарелке — одно блюдо с частями: меняйте вес всего блюда или любой части.',
        'Свяжитесь с людьми на вашем сервере и делите приём пищи или блюдо: каждый записывает свою долю.',
        'Ведите один холодильник вместе и открывайте друг другу рецепты.',
        'ИИ проверяет рецепт по вашим ограничениям в питании и называет ингредиенты, которые могут не подойти.',
        'Цель по проценту жира рядом с целевым весом и прогресс на вкладке «Жир».',
        'Норма калорий больше не скачет из-за кратких колебаний воды, и приложение объясняет, почему оставляет её.',
        'Витамины и минералы оцениваются для блюд с фото.',
      ],
    },
  },
  {
    version: '0.9.0',
    date: '2026-12-21',
    en: {
      summary:
        'Apple Health and Health Connect both ways, steps on Today and this screen',
      items: [
        'In the mobile app, weigh-ins and water go both ways with Apple Health or Health Connect.',
        'Steps from Health on Today, and weight and height from Health go into your profile by themselves.',
        'Weigh-ins from Health are marked, and a weighing you type in yourself always wins.',
        "This What's new screen: what changed in every version, and a card on Today after an update.",
        'The AI asks what it is about mixed plates and national dishes.',
        'Screens fit narrow phones with large text without cutting words.',
      ],
    },
    ru: {
      summary:
        'Apple Health и Health Connect в обе стороны, шаги на «Сегодня» и этот экран',
      items: [
        'В мобильном приложении взвешивания и вода синхронизируются с Apple Health или Health Connect в обе стороны.',
        'Шаги из Здоровья на «Сегодня», а вес и рост из Здоровья сами попадают в профиль.',
        'Взвешивания из Здоровья помечены, а введённое вами взвешивание всегда главнее.',
        'Этот экран «Что нового»: что изменилось в каждой версии, и карточка на «Сегодня» после обновления.',
        'ИИ спрашивает, что это, про смешанные тарелки и национальные блюда.',
        'Экраны помещаются на узких телефонах с крупным шрифтом и не режут слова.',
      ],
    },
  },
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
    version: '0.7.1',
    date: '2026-12-10',
    en: {
      summary: 'Fixes',
      items: [
        'Long dish, supplement and food names no longer push Today, Diary, Week and Profile wider than the screen.',
        'A package whose nutrition table was read from a photo offers shares of the package again.',
        'Period reports count averages per meal type over all days with meals.',
      ],
    },
    ru: {
      summary: 'Исправления',
      items: [
        'Длинные названия блюд, добавок и продуктов больше не растягивают «Сегодня», дневник, неделю и профиль шире экрана.',
        'Для упаковки, у которой таблицу пищевой ценности прочитали с фото, снова предлагаются доли упаковки.',
        'Отчёты за период считают средние по типам приёмов пищи по всем дням с едой.',
      ],
    },
  },
  {
    version: '0.7.0',
    date: '2026-12-08',
    en: {
      summary:
        'A fridge, meal ideas, micronutrients, supplements and period reports',
      items: [
        'Fridge in Kitchen: photograph your groceries, see which recipes you can cook now and use up ingredients when you finish cooking.',
        'What to eat?: ideas that fit the calories and macros left for the day, from your dishes, the fridge or the AI.',
        'Fiber and micronutrients: a day line and a sheet with how well the day covers them and where they came from.',
        'Supplements: your list with a schedule, one-tap doses on Today, added by hand, from a label photo or by barcode.',
        'A report for any period with streaks, calories, meal times, weight and an AI summary, shared as an image or text.',
        'Dietary restrictions in the profile: recognition takes them into account and marks dishes that may contain what you avoid.',
        'Leftovers from cooking are kept in Kitchen and logged a serving at a time; your own drinks with a photo, and entries you can edit.',
      ],
    },
    ru: {
      summary:
        'Холодильник, идеи блюд, микроэлементы, добавки и отчёты за период',
      items: [
        'Холодильник на «Кухне»: сфотографируйте продукты, посмотрите, какие рецепты можно приготовить сейчас, и спишите ингредиенты после готовки.',
        '«Что съесть?»: идеи под оставшиеся на день калории и БЖУ — из ваших блюд, из холодильника или от ИИ.',
        'Клетчатка и микроэлементы: строка дня и лист с тем, насколько день их покрывает и откуда они взялись.',
        'Добавки: ваш список с расписанием, приём в одно касание на «Сегодня»; добавить вручную, по фото этикетки или по штрихкоду.',
        'Отчёт за любой период: серии, калории, время приёмов пищи, вес и сводка от ИИ; им можно поделиться картинкой или текстом.',
        'Ограничения в питании в профиле: распознавание учитывает их и отмечает блюда, в которых может быть то, чего вы избегаете.',
        'Остатки после готовки хранятся на «Кухне» и записываются порциями; свои напитки с фото, а записи напитков можно править.',
      ],
    },
  },
  {
    version: '0.6.1',
    date: '2026-12-02',
    en: {
      summary: 'Fixes',
      items: [
        'Security updates under the hood; nothing changes in how you use the app.',
      ],
    },
    ru: {
      summary: 'Исправления',
      items: [
        'Обновления безопасности внутри приложения; для вас ничего не меняется.',
      ],
    },
  },
  {
    version: '0.6.0',
    date: '2026-12-02',
    en: {
      summary:
        'A food database, quick calorie entry, copying meals and a target that follows your weight',
      items: [
        'Search a built-in food database, your earlier dishes and Open Food Facts by name when you add food by hand, even with typos.',
        'Household portions and the last amount you used are offered for database foods.',
        'Replace a dish with a database food at the same weight, with undo.',
        'Just kcal: log calories, with optional protein, fat and carbs, in two taps, also offline.',
        'Copy a meal or a whole day to another day, with one undo.',
        'Your actual expenditure is worked out from your weight trend and what you log, and Today offers to adjust the daily target.',
        'More drinks are recognized from a photo, and a recipe portion gets the recipe photo.',
      ],
    },
    ru: {
      summary:
        'База продуктов, быстрый ввод калорий, копирование приёмов пищи и цель, которая следует за весом',
      items: [
        'При ручном вводе ищите во встроенной базе продуктов, в своих прошлых блюдах и в Open Food Facts по названию, даже с опечатками.',
        'Для продуктов из базы предлагаются бытовые порции и последнее количество, которое вы вводили.',
        'Блюдо можно заменить продуктом из базы того же веса, с отменой.',
        '«Только ккал»: запишите калории, при желании с белками, жирами и углеводами, в два касания и без сети.',
        'Копируйте приём пищи или целый день на другой день, с одной отменой.',
        'Фактический расход считается по тренду веса и записанной еде, а «Сегодня» предлагает поправить дневную норму.',
        'С фото узнаётся больше напитков, а порция рецепта получает его фото.',
      ],
    },
  },
  {
    version: '0.5.1',
    date: '2026-11-29',
    en: {
      summary: 'Fixes',
      items: [
        'Settings → Integrations no longer opens as a white screen on devices that had an older version.',
        'If a screen fails, you see an error with Try again and Go to Today instead of a white page; your data stays safe.',
      ],
    },
    ru: {
      summary: 'Исправления',
      items: [
        'Настройки → «Интеграции» больше не открываются белым экраном на устройствах, где стояла старая версия.',
        'Если экран сломался, вместо белой страницы видна ошибка с кнопками «Попробовать снова» и перехода на «Сегодня»; данные не теряются.',
      ],
    },
  },
  {
    version: '0.5.0',
    date: '2026-11-29',
    en: {
      summary: 'Your own AI, water and drinks, streaks and awards',
      items: [
        'Choose your AI in Settings: the server one or your own key.',
        'The app asks for consent before sending anything to the AI for the first time, and you can take it back.',
        'A water card on Today and a drinks row: one tap logs a drink, and drinks from a photo are saved as drinks.',
        'A water goal and your own drinks in the profile.',
        'A streak of logged days with freezes, month challenges and an activity map for the year.',
        'Awards with medals; water and streaks can each be turned off.',
        'The app opens from what is saved on the device without waiting for a slow network.',
      ],
    },
    ru: {
      summary: 'Свой ИИ, вода и напитки, серии и награды',
      items: [
        'Выберите ИИ в настройках: серверный или свой ключ.',
        'Перед первой отправкой данных ИИ приложение спрашивает согласие, его можно отозвать.',
        'Карточка воды на «Сегодня» и ряд напитков: напиток записывается одним касанием, а напитки с фото сохраняются как напитки.',
        'Цель по воде и свои напитки в профиле.',
        'Серия дней с записями с заморозками, челленджи месяца и карта активности за год.',
        'Награды с медалями; воду и серии можно выключить по отдельности.',
        'Приложение открывается из сохранённого на устройстве и не ждёт медленную сеть.',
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
        'Other apps can read your diary and hear about new meals once you connect them.',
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
        'Другие приложения могут читать ваш дневник и узнавать о новых приёмах пищи, если вы их подключите.',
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
