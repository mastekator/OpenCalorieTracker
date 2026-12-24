/* global http, json, output, STEP, ADMIN_EMAIL, ADMIN_PASSWORD */
// Data of split.yaml, made through the API (ADR-0073). STEP `people`: two new accounts, a code from Boris and
// a meal of Anna. STEP `offer`: Boris splits a dish of his own with Anna. New accounts each run, so a repeat
// of the flow starts clean. Runs in Maestro's own JavaScript: no `fetch`, no `crypto`.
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

function addMeal(token, name) {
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
      },
    ],
  };
  return json(call('POST', '/meals', token, meal).body);
}

if (STEP === 'people') {
  const admin = tokenOf(
    call('POST', '/auth/login', null, {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    }),
  );
  output.anna = newUser(admin, 'Anna');
  output.boris = newUser(admin, 'Boris');
  addMeal(output.anna.token, 'Shared pie');
  output.code = json(
    call('POST', '/people/invites', output.boris.token, {}).body,
  ).code;
} else {
  const token = output.boris.token;
  const meal = addMeal(token, 'Shared soup');
  const { people } = json(call('GET', '/sync?since=0', token).body);
  call('POST', '/splits', token, {
    clientId: uuid(),
    personId: people[0].id,
    mealClientId: meal.clientId,
    baseRev: meal.editRev,
    parts: 2,
    mine: 1,
    withPhoto: false,
  });
}
