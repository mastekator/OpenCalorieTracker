/* key, RU, EN, shipped RU, shipped EN (when the text replaces one). */
const COPY = [
  ['settings.reminders.title', 'Уведомления', 'Notifications', 'Напоминания', 'Reminders'],
  ['settings.offers_notify.switch', 'Сообщать, когда со мной делятся блюдом', 'Tell me when someone shares a dish'],
  ['settings.offers_notify.sub', 'В уведомлении видно имя, но не название блюда.', 'You’ll see who it’s from, but not what the dish is.'],
  ['settings.offers_notify.note_ios', 'Уведомление приходит не сразу, иногда через несколько часов: телефон сам проверяет ваш сервер время от времени. Если смахнуть приложение из списка открытых, проверок не будет, пока вы его не откроете.', 'Notifications don’t come right away and can take a few hours: the phone checks your server from time to time. If you swipe the app away, it stops checking until you open it again.'],
  ['settings.offers_notify.note_android', 'Уведомление приходит не сразу, иногда через несколько часов: телефон сам проверяет ваш сервер время от времени.', 'Notifications don’t come right away and can take a few hours: the phone checks your server from time to time.'],
  ['offers_notify.ask_title', 'Сообщать, когда с вами делятся блюдом?', 'Get notified when someone shares a dish?'],
  ['offers_notify.ask_body', 'Уведомление придёт не сразу, иногда через несколько часов. Названия блюда в нём не будет.', 'Notifications don’t come right away and can take a few hours. They don’t name the dish.'],
  ['offers_notify.ask_on', 'Включить', 'Turn on'],
  ['offers_notify.ask_no', 'Не сейчас', 'Not now'],
  ['offers_notify.on', 'Уведомления включены', 'Notifications are on'],
  ['offers_notify.one.title', '{name}', '{name}'],
  ['offers_notify.one.body', 'Делится с вами блюдом', 'Shared a dish with you'],
  ['offers_notify.person.title', '{name}', '{name}'],
  ['offers_notify.person.body', 'Делится с вами блюдами: {offers}', 'Shared dishes with you: {offers}'],
  ['offers_notify.people.title', 'С вами делятся блюдами', 'People shared dishes with you'],
  ['offers_notify.people.body', '{offers}', '{offers}'],
  ['offers_notify.offers', 'one: {count} предложение (21)<br>few: {count} предложения (2, 3, 4)<br>many: {count} предложений (5)<br>other: {count} предложения', 'one: {count} offer<br>other: {count} offers'],
  ['offers_notify.channel', 'Когда со мной делятся блюдом', 'When someone shares a dish'],
  ['split.notice', '{name} увидит предложение, когда откроет приложение. Если уведомления включены, телефон сообщит раньше, но не сразу.', '{name} will see this when they open the app. If they have notifications on, their phone will tell them sooner, but not right away.', '{name} увидит предложение, когда откроет приложение. Уведомление не придёт.', '{name} will see this next time they open the app. No notification is sent.'],
];
/* Shipped texts the banner about the phone's refusal reuses as they are. */
const SHIPPED = {
  denied_title: ['Уведомления выключены в настройках телефона', 'Notifications are off in phone settings'],
  denied_ios: ['Включите их: Настройки → OpenCalorieTracker → Уведомления.', 'Turn them on: Settings → OpenCalorieTracker → Notifications.'],
  denied_android: ['Включите их: Настройки → Приложения → OpenCalorieTracker → Уведомления.', 'Turn them on: Settings → Apps → OpenCalorieTracker → Notifications.'],
  open: ['Открыть Настройки', 'Open Settings'],
};
