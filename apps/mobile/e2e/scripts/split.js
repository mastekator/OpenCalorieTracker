/* global http, json, output, STEP, ADMIN_EMAIL, ADMIN_PASSWORD */
// Data of split.yaml (ADR-0073) and fridge.yaml (ADR-0075), made through the API. New accounts each run, so a
// repeat of the flow starts clean. Runs in Maestro's own JavaScript: no `fetch`, no `crypto`. STEP:
// - `people`: two new accounts, a code from Boris and a meal of Anna;
// - `offer`: Boris splits a dish of his own with Anna;
// - `fridge`: two new accounts, connected; Anna's fridge is open to Boris, and he has added tea to it;
// - `eat`: Anna changes the rice and eats of the pot;
// - `close`: Anna closes the fridge.
const api = 'http://localhost:3310/api';
const PASSWORD = 'E2e-test-pass!7';

function call(method, path, token, body) {
  const headers = {
    'Content-Type': 'application/json',
    Origin: 'http://localhost:3310',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = http.request(`${api}${path}`, {
    method,
    headers,
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${res.body}`);
  return res;
}

// The cookie holds the session token, which the server also takes as a Bearer one.
const tokenOf = (res) =>
  /oct_session=([\w-]+)/.exec(JSON.stringify(res.headers))[1];

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );

function newUser(admin, name) {
  const email = `split-${uuid()}@example.com`;
  const invite = json(call('POST', '/admin/invites', admin, { email }).body);
  const token = tokenOf(
    call('POST', '/auth/register', null, {
      token: invite.url
        .split('#')
        .pop()
        .replace(/^token=/, ''),
      password: PASSWORD,
      locale: 'en',
    }),
  );
  call('PUT', '/account/name', token, { name });
  return { email, password: PASSWORD, token };
}

function addMeal(token, name, item) {
  const now = new Date();
  const tzOffsetMin = -now.getTimezoneOffset();
  const local = new Date(now.getTime() + tzOffsetMin * 60000);
  const meal = {
    clientId: uuid(),
    eatenAt: now.toISOString(),
    tzOffsetMin,
    localDate: local.toISOString().slice(0, 10),
    mealType: 'snack',
    items: [
      {
        name,
        grams: 250,
        kcal: 300,
        proteinG: 10,
        fatG: 12,
        carbsG: 38,
        source: 'manual',
        ...item,
      },
    ],
  };
  return json(call('POST', '/meals', token, meal).body);
}

function newPeople() {
  const admin = tokenOf(
    call('POST', '/auth/login', null, {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    }),
  );
  output.anna = newUser(admin, 'Anna');
  output.boris = newUser(admin, 'Boris');
}

const sync = (token) => json(call('GET', '/sync?since=0', token).body);

const addItem = (token, name, qty, query) =>
  call('POST', `/fridge/items${query || ''}`, token, {
    items: [{ name, qty, unit: 'g', source: 'manual' }],
  });

const shareFridge = (token, on) =>
  call('PATCH', `/people/${sync(token).people[0].id}`, token, {
    shareFridge: on,
  });

if (STEP === 'people') {
  newPeople();
  addMeal(output.anna.token, 'Shared pie');
  output.code = json(
    call('POST', '/people/invites', output.boris.token, {}).body,
  ).code;
} else if (STEP === 'offer') {
  const token = output.boris.token;
  const meal = addMeal(token, 'Shared soup');
  const { people } = sync(token);
  call('POST', '/splits', token, {
    clientId: uuid(),
    personId: people[0].id,
    mealClientId: meal.clientId,
    baseRev: meal.editRev,
    parts: 2,
    mine: 1,
    withPhoto: false,
  });
} else if (STEP === 'fridge') {
  newPeople();
  const anna = output.anna.token;
  const boris = output.boris.token;
  const { code } = json(call('POST', '/people/invites', anna, {}).body);
  call('POST', '/people/invites/accept', boris, { code });
  addItem(anna, 'Rice', 900);
  addItem(boris, 'Oats', 500);
  const recipe = json(
    call('POST', '/recipes', anna, {
      name: 'Borscht',
      cookedG: 1200,
      servings: 4,
      note: null,
      photoId: null,
      steps: [],
      per100: null,
      servingG: null,
      ingredients: [
        {
          name: 'Beetroot',
          grams: 600,
          kcal: 100,
          proteinG: 1,
          fatG: 1,
          carbsG: 1,
          source: 'manual',
        },
      ],
    }).body,
  );
  call('POST', '/ready-dishes', anna, { recipeId: recipe.id, cookedG: 1200 });
  shareFridge(anna, true);
  addItem(boris, 'Tea', 50, `?person=${sync(boris).people[0].id}`);
} else if (STEP === 'eat') {
  const token = output.anna.token;
  const { fridgeItems, readyDishes } = sync(token);
  const rice = fridgeItems.find((i) => i.name === 'Rice');
  // What Boris typed in the app has reached her fridge.
  if (rice.qty !== 600) throw new Error(`Rice: ${rice.qty} g, not 600`);
  call('PUT', `/fridge/items/${rice.id}`, token, {
    name: 'Rice',
    qty: 250,
    unit: 'g',
    source: 'manual',
  });
  addMeal(token, 'Borscht', {
    grams: 400,
    source: 'recipe',
    readyDishId: readyDishes[0].id,
  });
} else if (STEP === 'close') {
  shareFridge(output.anna.token, false);
} else throw new Error(`Unknown STEP: ${STEP}`);
