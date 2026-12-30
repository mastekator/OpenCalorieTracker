const COPY = {
  en: {
    name: 'Maxim',
    longName: 'Alexandra Konstantinopolskaya-Montgomery, your neighbour from the second floor!!',
    messages: {
      people: {
        text: `{name} invites you to connect on OpenCalorieTracker, so you can split dishes and share a fridge.

Open the link and sign in to your account. Or enter this code in the app: {code}

The invitation is for one person and works until {when}.`,
      },
      account: {
        text: `{name} invites you to OpenCalorieTracker, a food diary that counts calories.

Open the link and create your account.

The link is just for you. It works once, until {when}.`,
        noName: `You’re invited to OpenCalorieTracker, a food diary that counts calories.

Open the link and create your account.

The link is just for you. It works once, until {when}.`,
      },
      recovery: {
        text: `{name} is sending you a link to restore access to OpenCalorieTracker.

Open it and set up a new way to sign in. Your diary and settings stay intact.

Don’t forward this message: anyone with the link can get into your account. It works once, until {when}.`,
        noName: `Here’s a link to restore your access to OpenCalorieTracker.

Open it and set up a new way to sign in. Your diary and settings stay intact.

Don’t forward this message: anyone with the link can get into your account. It works once, until {when}.`,
      },
    },
    preview: {
      title: 'OpenCalorieTracker',
      description: 'Food diary: calories, protein, fat and carbs',
      alt: 'OpenCalorieTracker logo with a salad, soup, coffee and a banana',
    },
    page: {
      title: 'What the other person gets',
      kinds: { people: 'People: invitation to connect', account: 'Admin: invitation to create an account', recovery: 'Admin: access recovery' },
      withTitle: 'With a preview',
      withLead: 'When the messenger can reach the server. The preview is the same for every link: no name, email or code in it.',
      withoutTitle: 'Without a preview',
      withoutLead: 'When the server is only reachable at home. The text alone is enough.',
      imageTitle: 'Preview image',
      imageLead: 'No phrases in it, so it suits any language. The logo and name stay whole when a messenger crops it to a square.',
      edgeTitle: 'Special cases',
      edge: { small: 'Messenger with a small preview', noName: 'Admin has no name', noNameRecovery: 'Admin has no name, recovery', longName: 'Long name, 320 px', longWord: 'Name of 40 letters without spaces, 320 px', longHost: 'Long server address, 320 px' },
    },
  },
  ru: {
    name: 'Максим',
    longName: 'Александра Константинопольская-Преображенская, ваша соседка со второго этажа!!!!',
    messages: {
      people: {
        text: `{name} приглашает вас связаться в OpenCalorieTracker. Так можно делить блюда и вести общий холодильник.

Откройте ссылку и войдите в свой аккаунт. Или введите код в приложении: {code}

Приглашение для одного человека, действует до {when}.`,
      },
      account: {
        text: `{name} приглашает вас в OpenCalorieTracker, дневник питания с подсчётом калорий.

Откройте ссылку и создайте аккаунт.

Ссылка только для вас. Она сработает один раз, до {when}.`,
        noName: `Вас приглашают в OpenCalorieTracker, дневник питания с подсчётом калорий.

Откройте ссылку и создайте аккаунт.

Ссылка только для вас. Она сработает один раз, до {when}.`,
      },
      recovery: {
        text: `{name} отправляет вам ссылку, чтобы вернуть доступ к OpenCalorieTracker.

Откройте её и задайте новый способ входа. Дневник и настройки сохранятся.

Не пересылайте это сообщение: по ссылке можно войти в ваш аккаунт. Она сработает один раз, до {when}.`,
        noName: `Это ссылка, чтобы вернуть доступ к OpenCalorieTracker.

Откройте её и задайте новый способ входа. Дневник и настройки сохранятся.

Не пересылайте это сообщение: по ссылке можно войти в ваш аккаунт. Она сработает один раз, до {when}.`,
      },
    },
    preview: {
      title: 'OpenCalorieTracker',
      description: 'Дневник питания: калории, белки, жиры и углеводы',
      alt: 'Логотип OpenCalorieTracker, салат, суп, кофе и банан',
    },
    page: {
      title: 'Что получит человек',
      kinds: { people: '«Люди»: приглашение связаться', account: 'Админка: приглашение создать аккаунт', recovery: 'Админка: восстановление доступа' },
      withTitle: 'С превью',
      withLead: 'Когда сервер доступен мессенджеру. Превью одинаковое для всех ссылок: в нём нет имени, почты и кода.',
      withoutTitle: 'Без превью',
      withoutLead: 'Когда сервер открывается только из дома. Всё понятно по одному тексту.',
      imageTitle: 'Картинка превью',
      imageLead: 'Без фраз, поэтому подходит для любого языка. Если мессенджер обрежет её до квадрата, логотип и название останутся целыми.',
      edgeTitle: 'Особые случаи',
      edge: { small: 'Мессенджер с маленьким превью', noName: 'У администратора не указано имя', noNameRecovery: 'Без имени, восстановление', longName: 'Длинное имя, 320 px', longWord: 'Имя из 40 букв без пробелов, 320 px', longHost: 'Длинный адрес сервера, 320 px' },
    },
  },
};
