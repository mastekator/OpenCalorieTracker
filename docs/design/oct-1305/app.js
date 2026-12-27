/* OCT-1305: check a recipe against the viewer's dietary restrictions. Shared pieces come from parts.js. */
Object.assign(I, {
  look: sv('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'),
  ask: sv('<circle cx="12" cy="12" r="9"/><path d="M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4M12 17h.01"/>'),
  spin: sv('<path d="M21 12a9 9 0 1 1-6.2-8.6"/>').replace('class="i"', 'class="i spin"'),
  feather: sv('<path d="M20 4C12 4 6 9 6 16v2h2c7 0 12-6 12-14zM4 20 15 9"/>'),
});
const S_ = NB + '· ', D_ = NB + '— ';

/* ---- every new string, RU then EN; the copy table is built from this ---- */
const C = {
  btn: ['Проверить по моим ограничениям', 'Check against my restrictions'],
  btn_sub: ['По названиям ингредиентов, через ИИ', 'By ingredient names, using AI'],
  btn_sub_shared: ['Через ваш ИИ. Автор об этом не узнает', 'Uses your AI. The author won’t know'],
  changed: ['Состав изменился, проверьте снова', 'The ingredients have changed, check again'],
  diet_changed: ['Ваши ограничения изменились, проверьте снова', 'Your restrictions have changed, check again'],
  offline: ['Проверить можно, когда появится сеть', 'You can check once you’re online'],
  offline_changed: ['Состав изменился. Проверить можно, когда появится сеть', 'The ingredients have changed. You can check once you’re online'],
  busy: ['Проверяем названия…', 'Checking the names…'],
  busy_sub: ['Рецептом можно пользоваться', 'You can keep using the recipe'],
  fail: ['Проверить не получилось', 'Couldn’t check the recipe'],
  retry: ['Повторить', 'Try again'],
  found: ['Возможные противоречия: {n}', 'Possible conflicts: {n}'],
  none: ['Явных противоречий не нашли', 'No obvious conflicts found'],
  none_sub: ['Это не гарантия: посмотрите состав продуктов сами.', 'This is no guarantee: check what’s in the products yourself.'],
  all_unclear: ['По названиям ничего не понять', 'The names don’t say enough'],
  all_unclear_sub: ['Ни один ингредиент не проверен. Уточните названия и проверьте снова.', 'No ingredients were checked. Make the names clearer and check again.'],
  all_unclear_shared: ['Ни один ингредиент не проверен. Посмотрите состав сами.', 'No ingredients were checked. Look at the ingredients yourself.'],
  unclear_n: ['Не удалось проверить: {n}', 'Couldn’t check: {n}'],
  unclear: ['Непонятно по названию', 'Unclear from the name'],
  note: ['Проверены только названия. Состав на упаковке, следы аллергенов и способ приготовления не проверялись.', 'Only the names were checked. Package labels, traces of allergens and cooking methods were not.'],
  note_kosher: ['Для «Кошер» искали только свинину и морепродукты. Сочетание мяса с молочным, забой и сертификаты не проверялись.', 'For Kosher, we looked only for pork and seafood. Mixing meat with dairy, slaughter and certification were not checked.'],
  note_halal: ['Для «Халяль» искали только свинину и алкоголь. Забой и сертификаты не проверялись.', 'For Halal, we looked only for pork and alcohol. Slaughter and certification were not checked.'],
  unchecked: ['По вашим ограничениям в еде рецепт не проверялся.', 'This recipe hasn’t been checked against your dietary restrictions.'],
  demo_t: ['Для проверки рецепта нужен ИИ-провайдер', 'Checking a recipe needs an AI provider'],
  demo_b: ['В своей установке выбранная вами ИИ-модель отметит ингредиенты, которые могут противоречить вашим ограничениям. В демо посмотрите состав сами.', 'In your own install, the AI model you choose marks ingredients that may go against your restrictions. In the demo, look at the ingredients yourself.'],
  consent: ['Названия ингредиентов рецепта и ваши ограничения в питании', 'Recipe ingredient names and your dietary restrictions'],
  consent_sub: ['Без названия рецепта, количеств, шагов и фото', 'No recipe name, amounts, steps or photos'],
  hint: ['Помогает точнее распознавать блюда на фото и проверять рецепты. Это подсказки по фото и названиям ингредиентов, а не гарантия: при аллергии смотрите состав сами.', 'Helps recognize dishes in photos and check recipes. These are hints based on photos and ingredient names, not a guarantee: if you have allergies, check the ingredients yourself.'],
  hint_ai: ['Передаётся ИИ-провайдеру вместе с фото, а при проверке рецепта' + D_ + 'с названиями его ингредиентов.', 'Sent to the AI provider along with your photos and, when you check a recipe, its ingredient names.'],
  agent: ['Это только подсказки' + D_ + 'при аллергии смотрите состав сами.', 'These are only hints — if you have allergies, check the ingredients yourself.'],
  fact: ['Названия ингредиентов могут уйти в ИИ другого человека', 'Ingredient names may go to the other person’s AI'],
  fact_sub: ['Если рецепт проверяют по ограничениям в еде. Ваше имя, название рецепта, фото, шаги и количества не передаются.', 'If they check a recipe against dietary restrictions. Your name, the recipe name, photos, steps and amounts are not sent.'],
  new_t: ['Рецепты теперь можно проверять по ограничениям в еде', 'Recipes can now be checked against dietary restrictions'],
  new_b: ['Для этого названия ингредиентов уходят ИИ-провайдеру того, кто проверяет. Для ваших рецептов это выключено, пока вы не разрешите.', 'To do that, ingredient names go to the AI provider of whoever is checking. It’s off for your recipes until you allow it.'],
  new_see: ['Подробнее', 'Learn more'],
  allow_t: ['Разрешить проверку рецептов?', 'Allow recipe checks?'],
  allow_1: ['Сами рецепты открыты, как раньше', 'Your recipes stay open as before'],
  allow_1s: ['Без разрешения в них просто нет проверки', 'Without permission, they just can’t be checked'],
  allow_3: ['Отдельно отключить проверку нельзя', 'Checks can’t be turned off separately'],
  allow_3s: ['Если передумаете, закройте доступ к рецептам', 'If you change your mind, close access to your recipes'],
  allow: ['Разрешить проверку', 'Allow checks'],
  allowed: ['Проверка рецептов разрешена', 'Recipe checks allowed'],
  row_t: ['Проверка по ограничениям в еде', 'Dietary restriction checks'],
  row_s: ['Не разрешена', 'Not allowed'],
};
const c = (k, v = {}) => Object.entries(v).reduce((s, [a, b]) => s.replace(`{${a}}`, b), L(...C[k]));
const found = v => c('found', { n: v });

/* ---- existing dictionary: diet.contains, edit.diet.* ---- */
const KEYS = { meat: ['мясо', 'meat'], fish: ['рыба', 'fish'], seafood: ['морепродукты', 'seafood'], dairy: ['молочное', 'dairy'], eggs: ['яйца', 'eggs'], gluten: ['глютен', 'gluten'], lactose: ['лактоза', 'lactose'], pork: ['свинина', 'pork'], alcohol: ['алкоголь', 'alcohol'] };
const markLine = m => { if (m === '?') return `<small class="may">${I.ask}<span>${c('unclear')}</span></small>`;
  const al = m.some(k => k === 'gluten' || k === 'lactose' || !KEYS[k]) , t = m.map(k => KEYS[k] ? L(...KEYS[k]) : k).join(', ');
  return `<small class="may">${I.look}<span>${L('Может содержать', 'May contain')}: <b>${t}</b>${al ? L(D_ + 'при аллергии проверьте состав', ' — if you’re allergic, check the ingredients') : S_ + L('проверьте состав', 'check the ingredients')}</span></small>`; };

/* ---- data: [name, grams, kcal, mark] ---- */
const NUTS = () => L('орехи', 'nuts');
const PASTA = (m = {}) => [[L('Спагетти', 'Spaghetti'), 320, 1120, m.a], [L('Соевые сливки', 'Soy cream'), 200, 320, m.b], [L('Песто', 'Pesto'), 120, 540, m.c], [L('Помидоры', 'Tomatoes'), 150, 30, m.d], [L('Соус', 'Sauce'), 40, 60, m.e]];
const BOR = m => [[L('Свёкла', 'Beetroot'), 300, 129], [L('Капуста', 'Cabbage'), 250, 63], [L('Картофель', 'Potatoes'), 300, 231], [L('Говядина', 'Beef'), 150, 280, m]];
const GF = () => PASTA({ a: ['gluten'], e: '?' }), VEG = () => PASTA({ c: [NUTS(), 'dairy'], e: '?' }), KOS = () => PASTA({ e: '?' });
const OWN = () => ({ t: L('Паста с песто', 'Pesto pasta'), k: 173, s: 518, i: 'pasta', m: { p: 15, f: 24, c: 60 } });
const FIFTY = () => { const b = [['Томаты', 'Tomatoes'], ['Лук', 'Onion'], ['Морковь', 'Carrot'], ['Перец', 'Pepper'], ['Чеснок', 'Garlic'], ['Кабачок', 'Courgette'], ['Рис', 'Rice'], ['Оливковое масло', 'Olive oil'], ['Базилик', 'Basil'], ['Фасоль', 'Beans']], m = { 3: ['gluten'], 11: '?', 24: ['gluten', 'dairy'], 38: ['dairy'], 46: ['gluten'] }, nm = { 3: ['Кускус', 'Couscous'], 11: ['Специи', 'Spices'], 24: ['Лазанья', 'Lasagne sheets'], 38: ['Сыр', 'Cheese'], 46: ['Булгур', 'Bulgur'] };
  return Array.from({ length: 50 }, (_, i) => [nm[i] ? L(...nm[i]) : `${L(...b[i % 10])}${i > 9 ? ` ${Math.floor(i / 10) + 1}` : ''}`, 40 + i * 3, 12 + i * 5, m[i]]); };
const HARD = () => [[LONG80(), 9999, 12480, ['gluten', 'dairy', 'eggs', 'meat', L('аллергия на лесные орехи и кунжут', 'allergy to tree nuts and sesame')]], [WORD40(), 9999, 99999, ['dairy']], [WORD40(), 300, 384, '?']];

const STEPS = () => list(`${L('Шаги', 'Steps')} · 2`, [L('Отварить спагетти, оставить немного воды.', 'Boil the spaghetti, keep some of the water.'), L('Прогреть сливки с песто, добавить помидоры.', 'Warm the cream with the pesto, add the tomatoes.')].map((t, i) => `<div class="row"><span class="num">${i + 1}</span><span class="row__m">${t}</span></div>`).join(''));

/* ---- the slot ---- */
const checkRow = (o = {}) => list('', act(o.busy ? I.spin : I.look, c(o.busy ? 'busy' : 'btn'), o.busy ? c('busy_sub') : c(o.sub || 'btn_sub'), '', `data-a="check" ${o.busy ? 'aria-busy="true"' : ''} ${o.off || o.busy ? 'aria-disabled="true"' : ''}`));
const result = (ing, o = {}) => { const hit = ing.filter(x => Array.isArray(x[3])), un = ing.filter(x => x[3] === '?').length, all = un === ing.length, nm = hit.slice(0, 3).map(x => x[0]).join(', ') + (hit.length > 3 ? L(` и ещё ${hit.length - 3}`, ` and ${hit.length - 3} more`) : '');
  return `<section class="check" role="status">${all ? I.ask : I.look}<h2>${hit.length ? found(hit.length) : c(all ? 'all_unclear' : 'none')}</h2>
${hit.length ? `<p class="names">${nm}</p>` : `<p>${c(all ? (o.shared ? 'all_unclear_shared' : 'all_unclear_sub') : 'none_sub')}</p>`}${un && !all ? `<p>${c('unclear_n', { n: un })}</p>` : ''}
<p class="note">${c('note')}${o.extra ? ` ${c(o.extra)}` : ''}</p></section>`; };
const failed = msg => `<div class="banner banner--err" role="alert">${I.warn}<div><b>${c('fail')}</b><span>${msg}</span>${btn(c('retry'), 'btn--sm btn--plain', 'data-a="check"')}</div></div>`;
const unchecked = () => `<p class="muted" style="display:flex;gap:var(--space-2);padding-inline:var(--space-4)">${I.info}<span>${c('unchecked')}</span></p>`;
const slot = (...a) => `<div class="slot">${a.join('')}</div>`;
const ERR = () => L('Лимит ИИ-провайдера исчерпан. Повторите позже', 'The AI provider’s limit is used up. Try again later');

/* ---- recipe screen: OCT-1233 plus the slot right above the ingredients ---- */
const ingList = (ing, clean) => `<div class="ing">${list(`${L('Ингредиенты', 'Ingredients')}${S_}${n(ing.length)}`, ing.map(([t, g, k, m]) => `<div class="row"><span class="row__m">${t}<small>${kc(k)}</small>${m && !clean ? markLine(m) : ''}</span><span class="row__v">${gr(g)}</span></div>`).join(''))}</div>`;
const recipe = (o = {}) => { const r = o.r || (o.shared ? REC.bor() : OWN()), ing = o.ing || (o.shared ? BOR() : PASTA());
  const hero = `<div class="hero"><svg viewBox="0 0 48 48" aria-hidden="true"><use href="../oct-1233/sprite.svg#illo-${r.i}"/></svg></div>`;
  const top = `<div class="rhead"><h1 class="rname">${r.t}</h1><p class="meta">${L(`4 порции по ${gr(300)} · готовое ${gr(1200)}`, `4 servings of ${gr(300)} · cooked ${gr(1200)}`)}</p>${o.shared ? authorLine(r.a) : ''}</div>`;
  const mid = `${nutri(r)}${recActs(o)}${o.shared ? saveRow(o.off ? 'off' : o.save) : list('', act(I.feather, L('Сделать легче', 'Make it lighter'), L('ИИ предложит замены', 'AI suggests swaps'), I.chev, o.off ? 'aria-disabled="true"' : ''))}`;
  const food = `${o.slot || ''}${ingList(ing, o.clean)}`, steps = o.shared ? stepList() : STEPS();
  if (o.desk) return `<div class="scroll" style="padding:0">${top}<div class="d3"><div>${hero}${mid}</div><div>${food}</div><div>${steps}</div></div></div>`;
  /* o.part: only the lower part of the screen, so the frames show what is new. */
  if (o.part) return `<div class="scroll" style="padding-top:var(--space-6)">${o.off ? offbar() : ''}${food}${o.steps === 0 ? '' : steps}</div>`;
  return `<div class="scroll">${o.off ? offbar() : ''}${nav('', `<button class="ibtn" aria-label="${L('Ещё', 'More')}">${I.dots}</button>`)}${hero}${top}${mid}${food}${steps}</div>${tabbar(4)}`; };

/* ---- author ---- */
const checkFact = () => [I.spark, c('fact'), c('fact_sub')];
const openRec = (nm = SASHA()) => sheet(L('Открыть рецепты?', 'Open your recipes?'), nm, `${facts([
  [I.book, L('Все рецепты, и будущие тоже', 'All recipes, future ones too'), L('С фото, шагами и заметками', 'With photos, steps and notes')],
  [I.copy, L('Готовить, записывать порции, сохранять копии', 'Cook, log servings, save copies'), L('Изменить или удалить ваш рецепт нельзя', 'Your recipe can’t be changed or deleted')],
  checkFact(),
  [I.eyeoff, L('Любой рецепт можно скрыть', 'You can hide any recipe'), L('В меню рецепта: «Не показывать другим»', 'In the recipe menu: “Hide from others”')]])}
${foot(btn(L('Открыть рецепты', 'Open recipes')), btn(T.later(), 'btn--plain'))}`);
const allowSheet = who => sheet(c('allow_t'), who, `${facts([checkFact(), [I.book, c('allow_1'), c('allow_1s')], [I.info, c('allow_3'), c('allow_3s')]])}${foot(btn(c('allow')), btn(T.later(), 'btn--plain'))}`);
const newBan = () => `<div class="banner">${I.info}<div><b>${c('new_t')}</b><span>${c('new_b')}</span><span>${btn(c('new_see'), 'btn--sm btn--plain')}${NB}${NB}${btn(T.later(), 'btn--sm btn--plain')}</span></div></div>`;
const permRow = () => link(I.look, c('row_t'), c('row_s'));
const P2 = { keys: ['dish', 'rec'], rec: 1 };
const authorPerson = (row = '') => person(P2).replace('</div><p class="list__footer">', `${row}$&`);

/* ---- profile ---- */
const chipSet = (t, a, on, multi) => `<div class="field-chips"><span>${t}</span><div class="chips" role="${multi ? 'group' : 'radiogroup'}" aria-label="${t}">${a.map((x, i) => chip(on.includes(i), x)).join('')}</div></div>`;
const profile = (ai, o = {}) => `<div class="scroll">${nav(L('Профиль', 'Profile'))}${list(L('Ограничения в питании', 'Dietary restrictions'), `${chipSet(L('Тип питания', 'Diet'), [L('Без ограничений', 'No restrictions'), L('Пескетарианство', 'Pescatarian'), L('Вегетарианство', 'Vegetarian'), L('Веганство', 'Vegan')], [3])}${chipSet(L('Дополнительно', 'Also'), [L('Без лактозы', 'Lactose-free'), L('Без глютена', 'Gluten-free'), L('Халяль', 'Halal'), L('Кошер', 'Kosher')], [1], 1)}<div class="field-chips"><span>${L('Своё', 'Other')}</span><span>${L('аллергия на орехи', 'nut allergy')}</span></div>`,
  ai ? `${c('hint')} ${c('hint_ai')}` : L('Помогает точнее распознавать блюда на фото. Состав не проверяем' + D_ + 'при аллергии смотрите его сами.', 'Helps recognize dishes in photos more accurately. We don’t check ingredients — if you have allergies, check them yourself.'))}</div>${tabbar(4)}`;

/* ---- live demo ---- */
const S0 = () => ({ diet: 0, st: 'idle', fail: false }); let S = S0(), timer;
const DIETS = () => [[L('Без глютена', 'Gluten-free'), GF()], [L('Веганство и «аллергия на орехи»', 'Vegan and “nut allergy”'), VEG()], [L('Кошер', 'Kosher'), KOS(), 'note_kosher']];
function drawDemo() {
  const el = document.getElementById('demo-p'); if (!el) return; const [, ing, extra] = DIETS()[S.diet], y = el.querySelector('.scroll')?.scrollTop;
  const s = { idle: () => checkRow(), changed: () => checkRow({ sub: 'changed' }), diet: () => checkRow({ sub: 'diet_changed' }), busy: () => checkRow({ busy: 1 }), done: () => result(ing, { extra }), fail: () => failed(ERR()) }[S.st]();
  el.innerHTML = recipe({ ing, clean: S.st !== 'done', slot: slot(s) });
  el.querySelector('.scroll').scrollTop = y ?? el.querySelector('.slot').offsetTop - 320;
  document.querySelectorAll('[data-d]').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.d === S.diet)));
}
document.addEventListener('click', e => { const b = e.target.closest('#demo [data-a], #demo [data-d]'); if (!b) return; const a = b.dataset.a;
  if (b.dataset.d) { clearTimeout(timer); const was = S.st; S.diet = +b.dataset.d; S.st = was === 'idle' ? 'idle' : 'diet'; }
  else if (a === 'check') { if (S.st === 'busy') return; S.st = 'busy'; timer = setTimeout(() => { S.st = S.fail ? 'fail' : 'done'; S.fail = false; drawDemo(); }, 1600); }
  else { clearTimeout(timer); if (a === 'edit') S.st = 'changed'; else if (a === 'fail') { S.fail = true; S.st = 'idle'; } else if (a === 'reset') S = S0(); }
  drawDemo(); });

function render() {
  document.documentElement.lang = lang;
  const sec = (id, t, lead, f, extra = '') => `<section id="${id}"><h2 class="doc-h2">${t}</h2><p class="doc-lead">${lead}</p><div class="frames">${f.join('')}</div>${extra}</section>`;
  const P = (inner, t, s, k = '') => phone(inner, cap(t, s), k);
  const part = (o, t, s, k = '') => P(recipe({ part: 1, ...o }), t, s, `tall short ${k}`);
  const none = o => slot(result(PASTA(), o)), all = () => PASTA({ a: '?', b: '?', c: '?', d: '?', e: '?' });
  const toc = [['demo', L('Попробовать', 'Try it')], ['own', L('1. Свой рецепт', '1. Your recipe')], ['profile', L('Профиль', 'Profile')], ['shared', L('2. Чужой рецепт', '2. Someone else’s')], ['author', L('Автор', 'The author')], ['edge', L('Крайние данные', 'Extreme data')], ['desktop', L('Компьютер', 'Desktop')], ['copy', L('Тексты', 'Copy')], ['spec', L('Правила', 'Rules')]];
  document.getElementById('doc').innerHTML = `<h1 class="doc-h1">${L('Проверка рецепта по ограничениям в еде', 'Checking a recipe against dietary restrictions')}</h1>
<p class="doc-lead">${L('Одно место над составом: там кнопка, ход проверки, ошибка и итог. Пометки стоят у самих ингредиентов. Без ограничений в профиле экран рецепта прежний.', 'One place above the ingredients holds the button, progress, error and result. Marks sit on the ingredients themselves. With no restrictions in the profile, the recipe screen is unchanged.')}</p>
<nav class="toc" aria-label="${L('Разделы', 'Sections')}">${toc.map(([i, t]) => `<a href="#${i}">${t}</a>`).join('')}</nav>
${sec('demo', L('Попробуйте', 'Try it'), L('Нажмите «Проверить по моим ограничениям» в рецепте. Справа можно сменить ограничения, состав или вызвать ошибку.', 'Tap “Check against my restrictions” in the recipe. On the right you can switch restrictions, change the ingredients or cause an error.'), [
    phone('', cap(L('Свой рецепт', 'Your recipe'), L('ответы ИИ здесь заготовлены', 'AI answers here are canned')), '', 'demo-p'),
    `<div class="demo-c"><p class="muted">${L('Ограничения в профиле', 'Restrictions in the profile')}</p><div class="list__rows" role="radiogroup" aria-label="${L('Ограничения', 'Restrictions')}">${DIETS().map(([t], i) => `<button type="button" class="row" role="radio" data-d="${i}"><span class="radio"></span><span class="row__m">${t}</span></button>`).join('')}</div>${btn(L('Изменить состав', 'Change the ingredients'), 'btn--sm btn--tonal', 'data-a="edit"')}${btn(L('Следующая проверка с ошибкой', 'Make the next check fail'), 'btn--sm btn--tonal', 'data-a="fail"')}${btn(L('Начать заново', 'Start over'), 'btn--sm btn--plain', 'data-a="reset"')}</div>`])}

<h2 class="part">${L('Часть 1. Свой рецепт', 'Part 1. Your recipe')}</h2>
${sec('own', L('Кнопка и результат', 'Button and result'), L('Первый экран показан целиком, на остальных только нижняя часть с составом.', 'The first screen is shown in full; the rest show only the lower part with the ingredients.'), [
    P(recipe({ slot: slot(checkRow()) }), L('До проверки', 'Before checking'), L('кнопка над составом; запись порции выше, касаний столько же', 'the button is above the ingredients; logging a serving is higher up and takes the same taps'), 'tall'),
    part({ ing: GF(), slot: slot(result(GF())) }, L('Нашли', 'Found'), L('сколько, какие и чему противоречат. Непонятное названо непроверенным', 'how many, which ones and why. Unclear names count as not checked')),
    part({ ing: VEG(), slot: slot(result(VEG())) }, L('Несколько причин', 'Several reasons'), L('одна строка у ингредиента; соевые сливки у вегана не помечены', 'one line per ingredient; soy cream isn’t marked for a vegan')),
    part({ slot: none() }, L('Ничего не нашли', 'Nothing found'), L('тот же вид, что у находок: ни зелёного, ни галочки', 'looks the same as findings: no green, no checkmark')),
    part({ ing: KOS(), slot: slot(result(KOS(), { extra: 'note_kosher' })) }, L('«Кошер» и «Халяль»', 'Kosher and Halal'), L('пояснение честно сужает проверку', 'the note says how narrow the check is')),
    part({ ing: all(), slot: slot(result(all())) }, L('Ни одного понятного названия', 'No clear names'), L('это не «противоречий не нашли»', 'this is not “no conflicts found”')),
  ])}
${sec('own-states', L('Ожидание, ошибка, устаревание, офлайн, демо', 'Waiting, error, outdated, offline, demo'), L('Всё в том же месте, остальной экран не меняется.', 'All in the same place; the rest of the screen doesn’t change.'), [
    part({ slot: slot(checkRow({ busy: 1 })) }, L('Идёт проверка', 'Checking'), L('рецепт доступен, второе нажатие ничего не делает', 'the recipe is usable; a second tap does nothing')),
    part({ slot: slot(failed(ERR())) }, L('Ошибка', 'Error'), L('обычный текст ошибки ИИ; с итогом не спутать', 'the usual AI error text; can’t be mistaken for a result')),
    part({ slot: slot(checkRow({ sub: 'changed' })) }, L('Состав изменился', 'Ingredients changed'), L('старые пометки исчезли', 'the old marks are gone')),
    part({ slot: slot(checkRow({ sub: 'diet_changed' })) }, L('Ограничения изменились', 'Restrictions changed'), L('так во всех проверенных рецептах', 'the same in every checked recipe')),
    part({ off: 1, slot: slot(checkRow({ off: 1, sub: 'offline' })) }, L('Офлайн, не проверяли', 'Offline, not checked'), L('видно, почему нельзя', 'says why it’s unavailable')),
    part({ off: 1, ing: GF(), slot: slot(result(GF())) }, L('Офлайн, результат есть', 'Offline, with a result'), L('виден, пока не устарел', 'shown until it’s outdated')),
    P(over(recipe({ slot: slot(checkRow()) }), sheet(L('Отправлять данные в Gemini?', 'Send data to Gemini?'), '', `<p class="muted">${L('Для работы ИИ нужно передать данные внешнему сервису. Решите сами' + D_ + 'без ИИ всё тоже работает.', 'AI needs to send data to an external service. It’s up to you — everything works without AI too.')}</p>${list(L('Что уйдёт', 'What is sent'), `<div class="row"><span class="row__m">${c('consent')}<small>${c('consent_sub')}</small></span></div>`)}${foot(btn(L('Разрешить', 'Allow')), btn(T.later(), 'btn--plain'))}`)), L('Первый запрос к ИИ', 'First AI request'), L('прежний лист согласия, новая только строка «Что уйдёт». Если согласие уже есть, листа нет', 'the existing consent sheet with a new “What is sent” line. Not shown if consent is already given')),
    P(over(recipe({ slot: slot(checkRow()) }), sheet(c('demo_t'), '', `<p class="muted" style="font-size:var(--text-subhead-size);line-height:var(--text-subhead-lh)">${c('demo_b')}</p>${foot(btn(L('Понятно', 'Got it')))}`)), L('Демо', 'Demo'), L('готовый пример не показываем: про аллергию выдуманный ответ опаснее, чем никакого', 'no canned example: with allergies, a made-up answer is worse than none')),
  ])}
${sec('profile', L('Тексты профиля', 'Profile copy'), L('Меняется только подпись под группой.', 'Only the caption under the group changes.'), [
    P(profile(1), L('ИИ настроен', 'AI is set up'), L('что проверяем, чего не обещаем и что передаём', 'what we check, what we don’t promise and what we send')),
    P(profile(0), L('ИИ не настроен', 'AI isn’t set up'), L('подпись прежняя: проверки рецептов нет', 'the caption stays: there are no recipe checks')),
  ])}

<h2 class="part">${L('Часть 2. Чужой рецепт', 'Part 2. Someone else’s recipe')}</h2>
${sec('shared', L('Тот, кто смотрит', 'The viewer'), L('Строка «не проверялся» стоит, пока нет свежего результата. Место, пометки и итог те же, что у своего рецепта.', 'The “hasn’t been checked” line stays until there is a fresh result. The place, marks and summary match your own recipe.'), [
    P(recipe({ shared: 1, slot: slot(unchecked(), checkRow({ sub: 'btn_sub_shared' })) }), L('Можно проверить', 'Can be checked'), L('сразу ясно, что автор не узнает', 'it’s clear the author won’t know'), 'tall'),
    part({ shared: 1, ing: BOR(['meat']), slot: slot(result(BOR(['meat']))) }, L('Проверен', 'Checked'), L('строка заменена результатом', 'the line is replaced by the result')),
    part({ shared: 1, slot: slot(result(BOR(), { shared: 1 })) }, L('Ничего не нашли', 'Nothing found'), L('те же оговорки', 'the same caveats')),
    part({ shared: 1, slot: slot(unchecked(), checkRow({ sub: 'changed' })) }, L('Автор изменил состав', 'The author changed the ingredients'), L('то же, если это случилось во время проверки', 'the same if it happened during the check')),
    part({ shared: 1, slot: slot(unchecked(), checkRow({ busy: 1 })) }, L('Идёт проверка', 'Checking'), L('строка остаётся до результата', 'the line stays until the result')),
    part({ shared: 1, slot: slot(unchecked(), failed(ERR())) }, L('Ошибка', 'Error'), L('рецепт по-прежнему не проверен', 'the recipe is still unchecked')),
    part({ shared: 1, off: 1, slot: slot(unchecked(), checkRow({ off: 1, sub: 'offline' })) }, L('Офлайн', 'Offline'), L('сохранённый результат виден, как у своего', 'a saved result is shown, as with your own')),
    part({ shared: 1, slot: slot(unchecked()) }, L('Проверить нельзя', 'Can’t be checked'), L('нет ИИ, нет состава или автор не разрешил. Причину не пишем: просьба к автору раскрыла бы ваши ограничения', 'no AI, no ingredients or no permission from the author. We don’t say which: asking the author would reveal your restrictions')),
  ])}
${sec('author', L('Автор', 'The author'), L('Автор видит условие до включения доступа. Кто открыл рецепты раньше, получает сообщение. Оно одинаковое для всех и не зависит от того, есть ли у другого ограничения.', 'The author sees the condition before turning access on. Those who opened recipes earlier get a message. It’s the same for everyone and doesn’t depend on whether the other person has restrictions.'), [
    P(over(person({ keys: ['dish', 'rec'] }), openRec()), L('До включения доступа', 'Before turning access on'), L('к утверждённому листу добавлен третий факт', 'the third fact is added to the approved sheet')),
    P(recScr({ nochips: 1, body: `${newBan()}${list('', [REC.curry(), REC.syr(), REC.oat()].map(recRow).join(''))}` }), L('Доступ открыт раньше', 'Access opened earlier'), L('один раз в «Рецептах», до ответа', 'once in Recipes, until answered')),
    P(over(recScr({ nochips: 1, rows: [REC.curry(), REC.syr(), REC.oat()] }), allowSheet(`${SASHA()}, ${L('Мама', 'Mom')}`)), L('Подтверждение', 'Confirmation'), L('под заголовком все, кому открыты рецепты; ответ один на всех', 'everyone with access is listed under the title; one answer for all')),
    P(authorPerson(permRow()), L('Если «Не сейчас»', 'After Not now'), L('строка остаётся на экране человека; лист из неё касается только этого человека', 'a row stays on the person’s screen; its sheet applies to that person only')),
    P(authorPerson() + toast(c('allowed')), L('Разрешили', 'Allowed'), L('строка исчезла, экран прежний', 'the row is gone, the screen is as before')),
  ])}
<h2 class="part">${L('Для обеих частей', 'For both parts')}</h2>
${sec('edge', L('Крайние данные', 'Extreme data'), L('80 знаков, слово из 40 знаков, 5 цифр ккал, 4 цифры граммов, пять причин, 50 ингредиентов.', '80 characters, a 40-character word, 5-digit kcal, 4-digit grams, five reasons, 50 ingredients.'), [
    part({ ing: HARD(), slot: slot(result(HARD())), steps: 0 }, '320 px', L('текст переносится, граммы на месте', 'text wraps, grams stay put'), 'w320'),
    part({ ing: GF(), slot: slot(result(GF())), steps: 0 }, L('320 px, крупный шрифт', '320 px, large text'), L('ничего не обрезано', 'nothing is cut off'), 'w320 xl'),
    part({ shared: 1, slot: slot(unchecked(), checkRow({ sub: 'btn_sub_shared' })), steps: 0 }, L('320 px, крупный шрифт, чужой', '320 px, large text, shared'), L('кнопка растёт в высоту', 'the button grows taller'), 'w320 xl'),
    P(over(person({ keys: ['dish', 'rec'], name: LONGN() }), openRec(LONGN())), L('320 px, длинное имя', '320 px, long name'), L('лист прокручивается', 'the sheet scrolls'), 'w320'),
    P(`<div class="scroll" tabindex="0" role="region" aria-label="${L('50 ингредиентов', '50 ingredients')}" style="padding-top:var(--space-6)">${slot(result(FIFTY()))}${ingList(FIFTY())}</div>`, L('50 ингредиентов', '50 ingredients'), L('итог называет первые три, остальные отмечены в списке. Рамка прокручивается', 'the summary names the first three, the rest are marked in the list. The frame scrolls')),
  ])}
${sec('desktop', L('Компьютер', 'Desktop'), L('То же место: над составом, в средней колонке.', 'The same place: above the ingredients, in the middle column.'), [
    desk(3, recipe({ desk: 1, ing: GF(), slot: slot(result(GF())) }), '', cap(L('Свой рецепт', 'Your recipe'), L('проверен', 'checked'))),
    desk(3, recipe({ desk: 1, shared: 1, slot: slot(unchecked(), checkRow({ sub: 'btn_sub_shared' })) }), '', cap(L('Чужой рецепт', 'Someone else’s recipe'), L('до проверки', 'before checking'))),
  ])}
<section id="copy"><h2 class="doc-h2">${L('Тексты', 'Copy')}</h2><p class="doc-lead">${L('Все новые строки. «Может содержать…» и ошибки ИИ берутся из приложения без изменений.', 'All new strings. “May contain…” and AI errors come from the app unchanged.')}</p><div style="overflow-x:auto"><table class="copy"><thead><tr><th>${L('Ключ', 'Key')}</th><th>RU</th><th>EN</th></tr></thead><tbody>
${Object.entries(C).map(([k, [r, e]]) => `<tr><td>${k}</td><td>${r}</td><td>${e}</td></tr>`).join('')}</tbody></table></div></section>
<section id="spec"><h2 class="doc-h2">${L('Правила', 'Rules')}</h2>${spec([
    L('Место одно: сразу над списком ингредиентов. Кнопка, ход, ошибка и итог сменяют друг друга, вместе не показываются.', 'One place: right above the ingredient list. Button, progress, error and result replace each other and never appear together.'),
    L('Кнопка есть, если заданы ограничения, настроен ИИ и в рецепте есть ингредиенты. У чужого рецепта ещё нужно разрешение автора.', 'The button appears if restrictions are set, AI is configured and the recipe has ingredients. Someone else’s recipe also needs the author’s permission.'),
    L('Чужой рецепт: строка «не проверялся» видна, если заданы ограничения и нет свежего результата.', 'Someone else’s recipe: the “hasn’t been checked” line shows if restrictions are set and there’s no fresh result.'),
    L('После свежего результата кнопки нет: повтор того же запроса только потратит лимит. Она вернётся, когда изменятся состав или ограничения.', 'With a fresh result there is no button: repeating the same request only spends the limit. It returns when the ingredients or restrictions change.'),
    L('Пометка у ингредиента: тот же компонент, что у блюда, под ккал. Порядок причин: сначала глютен, лактоза и «Своё», затем остальные.', 'The ingredient mark is the same component as on a dish, under the kcal. Reasons are ordered: gluten, lactose and custom items first, then the rest.'),
    L('Порядок ингредиентов не меняется. Итог называет до трёх по порядку списка, дальше «и ещё N».', 'The ingredient order doesn’t change. The summary names up to three in list order, then “and N more”.'),
    L('Ни зелёного, ни красного, ни галочки у результата. Красный только у ошибки.', 'No green, red or checkmark on a result. Red is only for an error.'),
    L('Диктор: ход и итог объявляются сами (role="status"), ошибка сразу (role="alert"). Пометка читается вместе с ингредиентом. Фокус с исчезнувшей кнопки переходит на заголовок итога, экран не прокручивается.', 'Screen readers: progress and result are announced (role="status"), an error at once (role="alert"). A mark is read together with its ingredient. Focus moves from the removed button to the result heading without scrolling.'),
    L('Недоступная кнопка остаётся в порядке обхода (aria-disabled), причина в подписи.', 'An unavailable button stays focusable (aria-disabled) with the reason in its caption.'),
    L('Автор нигде не видит, что рецепт проверяли. Сообщение о новом условии показываем всем авторам с открытыми рецептами.', 'The author never sees that a recipe was checked. The new-condition message goes to every author with open recipes.'),
    L('Новых токенов нет. Зоны нажатия от 44 px.', 'No new tokens. Tap targets are at least 44 px.')])}</section>`;
  drawDemo();
  const bar = document.querySelector('.pv-bar');
  if (bar && !bar.querySelector('.lang-bar')) {
    const seg = document.createElement('div'); seg.className = 'pv-seg lang-bar'; seg.innerHTML = '<button data-l="ru">RU</button><button data-l="en">EN</button>';
    seg.addEventListener('click', e => { const l = e.target.dataset.l; if (!l) return; lang = l; try { localStorage.setItem(KEY, l); } catch (er) {} render(); }); bar.appendChild(seg);
  }
  document.querySelectorAll('.lang-bar button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === lang)));
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
