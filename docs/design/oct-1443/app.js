/* OCT-1443. Markup and class names are the shipped components' (origin/main); new strings come from copy.js. All numbers are made up. */
const NB = '\u00a0', Q = new URLSearchParams(location.search);
let lang = Q.get('lang'); try { lang = lang || localStorage.getItem('oct-preview-lang'); } catch (e) {}
lang = lang === 'en' ? 'en' : 'ru'; document.documentElement.lang = lang;
const EN = lang === 'en', LOC = EN ? 'en-US' : 'ru-RU';
const glue = s => s.replace(/(\d) (?=\d{3}|ккал|kcal|кг|kg|lb|фунт|дн|ден|day)/g, `$1${NB}`).replace(/ (—|·) /g, `${NB}$1 `).replace(/(≈|из|of|за|last|over|÷|×) (?=\d)/g, `$1${NB}`);
const L = (r, e) => glue(EN ? e : r);
const num = v => new Intl.NumberFormat(LOC).format(Math.round(v)).replace(/\s/g, NB);
const n2 = (v, sign = 1) => (sign ? (v > 0 ? '+' : v < 0 ? '−' : '') : '') + new Intl.NumberFormat(LOC, { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(Math.abs(v));
const PR = new Intl.PluralRules(LOC);
const T = (k, v = {}) => { const f = C[k][EN ? 1 : 0].split('|'), c = PR.select(v.days ?? 0);
  const s = f.length === 1 ? f[0] : EN ? f[c === 'one' ? 0 : 1] : f[{ one: 0, few: 1 }[c] ?? 2];
  return glue(s.replace(/\{(\w+)\}/g, (_, x) => typeof v[x] === 'number' ? num(v[x]) : v[x])); };
const ic = (d, c = '') => `<svg class="lucide ${c}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const P = { chev: '<path d="m9 18 6-6-6-6"/>', back: '<path d="m15 18-6-6 6-6"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>', check: '<path d="M20 6 9 17l-5-5"/>', clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  wait: '<path d="M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>' };
const I = Object.fromEntries(Object.entries(P).map(([k, d]) => [k, ic(d)]));
const btn = (t, v = 'primary', a = '') => `<button type="button" class="button button--${v} button--small" ${a}>${t}</button>`;
const kcal = n => `${num(n)}${NB}${L('ккал', 'kcal')}`;
const KG = L('кг', 'kg'), week = v => L(`${v} в неделю`, `${v} a week`);
const day = (d, m) => new Date(Date.UTC(2026, m - 1, d));
const range = (a, b, month = 'short') => new Intl.DateTimeFormat(LOC, { day: 'numeric', month, timeZone: 'UTC' }).formatRange(a, b).replace(/\s/g, NB);

/* ---- one calculation: average eaten and pace give the expenditure, as in the app ---- */
const NORM = 2050, PLAN = -0.4, TO = day(27, 12);
const S = {
  spike_up:     { ate: 2078, avg21: 2091, pace: -0.12, days: 42, k: 40, w: -0.3, tr: [78.6, 78.3], v: ['медленнее плана', 'slower than plan'] },
  spike_down:   { ate: 2038, avg21: 2044, pace: -0.62, days: 42, k: 41, w: 0.2, tr: [77.4, 77.6], v: ['быстрее плана', 'faster than plan'] },
  not_tried:    { ate: 2231, avg21: 2236, pace: -0.09, days: 42, k: 40, w: -0.1, tr: [78.4, 78.3], v: ['медленнее плана', 'slower than plan'] },
  not_repeated: { ate: 2060, avg21: 2066, pace: -0.2, days: 42, k: 39, w: -0.1, tr: [78.2, 78.1], v: ['медленнее плана', 'slower than plan'] },
  fits:         { ate: 2052, avg21: 2049, pace: -0.38, days: 42, k: 41, w: -0.4, tr: [77.8, 77.4], v: ['по плану', 'on plan'] },
  short_gain:   { ate: 2459, avg21: 2459, pace: 0.09, days: 23, k: 21, w: 0.1, tr: [70.1, 70.2], v: ['', ''] },
  pounds:       { ate: 2230, avg21: 2230, pace: -0.5, days: 42, k: 40, lb: 1 },
  big:          { ate: 12345, avg21: 12345, pace: -0.09, days: 42, k: 40, w: -0.1, tr: [178.4, 178.3], v: ['медленнее плана', 'slower than plan'], norm: 11111 },
};
for (const [k, s] of Object.entries(S)) {
  s.per = s.lb ? 3500 : 7700; s.norm ??= NORM;
  s.d = Math.round(-s.pace * s.per / 7); s.burn = s.ate + s.d;
  s.from = new Date(TO - (s.days - 1) * 864e5); s.trend = s.tr?.[1];
  if (k !== 'big' && s.burn % 10) throw new Error(`${k}: ${s.burn} is not a rounded expenditure`);
}
const WAIT = ['spike_up', 'spike_down', 'not_tried', 'not_repeated'];
const vsNorm = d => Math.round(d) === 0 ? L('совпадает с нормой', 'matches target') : L(`на ${num(Math.abs(d))} ккал ${d > 0 ? 'выше' : 'ниже'} нормы`, `${num(Math.abs(d))} kcal ${d > 0 ? 'above' : 'below'} target`);
const FEW = L('Мало данных для вывода', 'Not enough data for a conclusion');
const SEP = `${NB}· `;

/* ---- the conclusion: one block for the check-in and «Weight» ---- */
const reason = k => T(`checkin.wait_${k}`, { avg: S[k]?.avg21, target: S[k]?.norm });
const offer = (icon, title, body, h = 'h2') => `<section class="offer" aria-label="${L('Вывод', 'Conclusion')}"><p class="offer__cap">${L('Вывод', 'Conclusion')}</p><${h} class="checkin__t">${icon}<span>${title}</span></${h}>${body}</section>`;
const pr = t => `<p class="offer__p">${t}</p>`;
const verdict = (k, h) => {
  if (k === 'fits') return offer(I.check, L('Норма подходит', 'Your target fits'), pr(L(`Расход ≈ ${num(S.fits.burn)} ккал, норма ${num(NORM)} ккал — это ваш плановый дефицит. Менять не нужно.`, `You burn ≈ ${num(S.fits.burn)} kcal and your target is ${num(NORM)} kcal: that’s your planned deficit. No change needed.`)), h);
  if (k === 'few') return offer(I.clock, L('Для вывода о норме пока мало данных', 'Not enough data yet to judge your target'), pr(L('Нужен фактический расход. Осталось:', 'It needs your actual expenditure. Still needed:')) + `<ul class="burn__conds"><li class="burn__cond"><span class="burn__mark"></span><span>${L('Взвесьтесь ещё 2 раза', 'Weigh in 2 more times')}</span></li></ul>`, h);
  if (k === 'big') return offer(I.wait, T('checkin.wait'), pr(T('checkin.wait_not_tried', { avg: S.big.avg21, target: S.big.norm })), h);
  return offer(I.wait, T('checkin.wait'), pr(reason(k)), h);
};

/* ---- Today card ---- */
const card = (icon, line) => `<section class="offer ci" aria-label="${L('Итог недели', 'Weekly check-in')}" data-a="go-week"><div class="ci__h"><p class="offer__cap">${L('Итог недели', 'Weekly check-in')}${SEP}${range(day(21, 12), TO)}</p><button type="button" class="ci__x" aria-label="${L('Скрыть итог недели', 'Dismiss weekly check-in')}">${I.x}</button></div><p class="ci__t">${icon}<span>${line}</span></p>${btn(L('Открыть', 'Open'), 'primary')}</section>`;
const cardOf = k => k === 'fits' ? card(I.check, L('Норма подходит', 'Your target fits')) : k === 'few' ? card(I.clock, FEW) : k === 'offer' ? card(I.sliders, L('Есть предложение по норме', 'A target suggestion is ready')) : card(I.wait, T('checkin.card_wait'));

/* ---- check-in ---- */
const nav = (t, back = 1) => `<header class="navbar"><div class="navbar__bar"><div class="navbar__start">${back ? `<button type="button" class="navbar__back" aria-label="${L('Назад', 'Back')}">${I.back}<span></span></button>` : ''}</div><h1 class="navbar__title">${t}</h1><div class="navbar__end"></div></div></header>`;
const row = (l, v, s, a, badge) => `<li class="list__item"><button type="button" class="list-row list-row--interactive" ${a ? `data-a="${a}"` : ''}><span class="list-row__label"><span class="checkin__l">${l}</span><span class="checkin__v">${v}${badge ? `<span class="badge">${badge}</span>` : ''}</span><span class="list-row__description">${s}</span></span><span class="list-row__value">${ic(P.info, 'checkin__i')}</span></button></li>`;
const list = r => `<section class="list"><ul class="list__rows">${r}</ul></section>`;
const n1 = v => v.toLocaleString(LOC, { minimumFractionDigits: 1 });
const cap1 = s => s[0].toUpperCase() + s.slice(1);
const GOAL = 74;
const disclaimer = () => `<div class="disclaimer" role="note">${I.info}<p>${L('Не медицинский совет. Нормы ориентировочные.', 'Not medical advice. Targets are approximate.')}</p></div>`;
const checkin = k => { const s = S[k], win = T('checkin.burn_window', { days: s.days });
  return `<div class="checkin"><div><p class="checkin__dates">${range(day(21, 12), TO, 'long')}</p></div>${list(
    row(L('Неделя', 'Week'), L(`${num(s.avg21 + 6)} ккал в день`, `${num(s.avg21 + 6)} kcal a day`), L('7 дней из 7', '7 of 7 days') + SEP + vsNorm(s.avg21 + 6 - s.norm)) +
    row(L('Вес', 'Weight'), L(`${s.w < 0 ? '−' : '+'}${n1(Math.abs(s.w))} кг за неделю`, `${s.w < 0 ? '−' : '+'}${n1(Math.abs(s.w))} kg this week`), L(`Тренд ${n1(s.tr[0])} → ${n1(s.tr[1])} кг · 5 взвешиваний`, `Trend ${n1(s.tr[0])} → ${n1(s.tr[1])} kg · 5 weigh-ins`)) +
    row(L('Темп к цели', 'Pace to goal'), week(`${n2(s.pace)}${NB}${KG}`), win + SEP + T('checkin.pace_plan', { v: `${n2(PLAN)}${NB}${KG}` }) + SEP + T('checkin.pace_left', { v: `${n1(s.trend - GOAL)}${NB}${KG}` }), 'pace', s.v[0] && cap1(L(...s.v))) +
    row(L('Фактический расход', 'Actual expenditure'), `≈${NB}${kcal(s.burn)} ${L('в день', 'a day')}`, win + SEP + vsNorm(s.burn - s.norm), 'burn'))}${verdict(k)}${list(`<li class="list__item"><button type="button" class="list-row list-row--interactive"><span class="list-row__label">${L('Подробный отчёт за неделю', 'Detailed report for this week')}</span>${ic(P.chev, 'list-row__chevron')}</button></li>`)}${disclaimer()}</div>`; };

/* ---- «Actual expenditure» on Weight ---- */
const burn = (k, { wait = 1 } = {}) => { const s = S[k], mx = Math.max(s.burn, s.norm), d = s.burn - s.norm;
  const bar = (l, v, c = '') => `<span class="burn__muted">${l}</span><span class="burn__bar ${c}"><i style="width:${v / mx * 100}%"></i></span><span class="burn__n">${num(v)}</span>`;
  return `<section class="burn" aria-label="${L('Фактический расход', 'Actual expenditure')}"><div class="burn__h"><h2 class="burn__t">${L('Фактический расход', 'Actual expenditure')}</h2><button type="button" class="burn__how" data-a="burn">${L('Как считается', 'How it works')}${I.chev}</button></div>
<p class="burn__v"><b>≈${NB}${num(s.burn)}</b>${T('adaptive.value', { days: s.days })}</p>
<div class="burn__cmp" aria-hidden="true">${bar(L('Расход', 'Burned'), s.burn)}${bar(L('Норма', 'Target'), s.norm, 'burn__bar--target')}</div>
<p class="burn__vs">${L(`На ${num(Math.abs(d))} ккал ${d > 0 ? 'выше' : 'ниже'} вашей нормы`, `${num(Math.abs(d))} kcal ${d > 0 ? 'above' : 'below'} your target`)}</p>
${wait && k !== 'fits' ? verdict(k, 'h3') : ''}
<a class="burn__link" href="#" data-a="go-week"><span>${L('Итог недели', 'Weekly check-in')}</span><span>${range(day(21, 12), TO)}${I.chev}</span></a>
<div class="burn__foot"><p>${range(s.from, TO)}${SEP}${L('Не медицинский совет. Нормы ориентировочные.', 'Not medical advice. Targets are approximate.')}</p></div></section>`; };

/* ---- «How it works» ---- */
const li = (l, v, s, sum) => `<li${sum ? ' class="burn-how__sum"' : ''}><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</li>`;
const note = t => `<p class="burn-how__note">${I.info}<span>${t}</span></p>`;
const sheet = body => `<div class="over"><div class="sheet" role="dialog" aria-label="${L('Как считается', 'How it works')}"><div class="sheet__panel"><div class="sheet__grab"><div class="sheet__handle"></div><div class="sheet__header"><h2 class="sheet__title">${L('Как считается', 'How it works')}</h2><button type="button" class="sheet__close" aria-label="${L('Закрыть', 'Close')}" data-a="close">${I.x}</button></div></div><div class="sheet__body" tabindex="0"><div class="burn-how">${body}</div></div></div></div></div>`;
const howBurn = k => { const s = S[k], u = s.lb ? L('фунта', 'lb') : KG, less = s.d >= 0;
  return sheet(`<ol class="burn-how__calc">${li(L('В среднем вы ели', 'You ate on average'), kcal(s.ate), T('adaptive.how_ate_sub', { k: s.k, days: s.days, range: range(s.from, TO) }))}${li(T('adaptive.how_pace'), week(`${n2(s.pace)}${NB}${u}`), T('adaptive.how_pace_sub', { days: s.days }))}${li(less ? L('≈ дефицит в день', '≈ daily deficit') : L('≈ профицит в день', '≈ daily surplus'), kcal(Math.abs(s.d)), T(s.lb ? 'adaptive.how_energy_sub_lb' : 'adaptive.how_energy_sub', { n: n2(s.pace, 0), per: s.per }))}${li(L('Расход', 'Expenditure'), `≈${NB}${kcal(s.burn)}`, L(`${num(s.ate)} ${less ? '+' : '−'} ${num(Math.abs(s.d))} — столько вы тратите в день`, `${num(s.ate)} ${less ? '+' : '−'} ${num(Math.abs(s.d))} — what you burn a day`), 1)}</ol>`
    + note(L('Считается по тому, что записано: если часть еды не попала в дневник, расход выйдет ниже настоящего.', 'Based on what you logged: if some food wasn’t logged, the estimate will be lower than your real expenditure.')) + note(T('adaptive.how_window')) + note(T('adaptive.how_lower')) + note(L('Не медицинский совет. Нормы ориентировочные.', 'Not medical advice. Targets are approximate.'))); };
const howPace = k => { const s = S[k];
  return sheet(`<ol class="burn-how__calc">${li(L('Темп', 'Pace'), week(`${n2(s.pace)}${NB}${KG}`), T('checkin.how_pace_sub', { range: range(s.from, TO), days: s.days }), 1)}${li(L('План из профиля', 'Plan from Profile'), week(`${n2(PLAN)}${NB}${KG}`), L(`«По плану» — в пределах ±25 %: от ${n2(PLAN * .75)} до ${n2(PLAN * 1.25)}`, `“On plan” means within ±25%: ${n2(PLAN * .75)} to ${n2(PLAN * 1.25)}`))}${li(L('До цели', 'To goal'), `${n1(s.trend - GOAL)}${NB}${KG}`, L(`тренд ${n1(s.trend)} − целевой вес ${n1(GOAL)}`, `trend ${n1(s.trend)} − goal weight ${n1(GOAL)}`))}</ol>` + note(T('checkin.how_pace_note'))); };

/* ---- frames ---- */
const stub = t => `<div class="stub">${t}</div>`;
const today = k => nav(L('Сегодня', 'Today'), 0) + `<div class="page">${stub(L('Остаток на сегодня, без изменений', 'Calories left today, unchanged'))}${cardOf(k)}${stub(L('Приёмы пищи, без изменений', 'Meals, unchanged'))}</div>`;
const weekScr = k => nav(L('Итог недели', 'Weekly check-in')) + `<div class="page">${checkin(k)}</div>`;
const weight = k => nav(L('Вес', 'Weight'), 0) + `<div class="page">${stub(L('График и цель, без изменений', 'Chart and goal, unchanged'))}${burn(k)}</div>`;
const fig = (body, cap, cls = '', id = '') => `<figure><div class="phone ${cls}" ${id ? `id="${id}"` : ''}>${body}</div><figcaption>${cap}</figcaption></figure>`;
const sec = (id, h, p, b) => `<section id="${id}"><h2 class="ph">${h}</h2>${p ? `<p class="pp">${p}</p>` : ''}${b}</section>`;
const NAMES = { spike_up: L('Скачок вверх', 'Spike up'), spike_down: L('Скачок вниз', 'Spike down'), not_tried: L('Норму не попробовали', 'Target not tried yet'), not_repeated: L('Вывод не повторился', 'Not repeated yet'), fits: L('Для сравнения: норма подходит', 'Compare: target fits') };

let cur = Q.get('r') in NAMES ? Q.get('r') : 'spike_up', open = {};
const live = () => `<div class="ctl" role="group" aria-label="${L('Причина', 'Reason')}">${Object.entries(NAMES).map(([k, n]) => `<button type="button" data-r="${k}" aria-pressed="${k === cur}">${n}</button>`).join('')}</div>
<div class="frames">${fig(today(cur), `<b>${L('«Сегодня»', 'Today')}</b>. ${L('Одна строка вывода, причина внутри.', 'One line; the reason is inside.')}`, 'tall', 'p-today')}${fig(weekScr(cur) + (open['p-week'] ? (open['p-week'] === 'pace' ? howPace : howBurn)(cur) : ''), `<b>${L('«Итог недели»', 'Weekly check-in')}</b>. ${L('Нажмите «Темп к цели» или «Фактический расход», откроется «Как считается».', 'Tap Pace to goal or Actual expenditure to open How it works.')}`, 'tall', 'p-week')}${fig(weight(cur) + (open['p-weight'] ? howBurn(cur) : ''), `<b>${L('«Вес»', 'Weight')}</b>. ${L('Число расхода видно, под ним тот же вывод.', 'The expenditure stays, the same conclusion is below it.')}`, 'tall', 'p-weight')}</div>`;
const pc = (h, s, b) => `<div><h3>${h}</h3>${b}<small>${s}</small></div>`;
const states = () => `<div class="pcs">${WAIT.map(k => pc(NAMES[k], { spike_up: L('Держит и снижение, и повышение', 'Holds back both a lower and a higher target'), spike_down: L('Держит и снижение, и повышение', 'Holds back both a lower and a higher target'), not_tried: L('Держит только снижение', 'Holds back only a lower target'), not_repeated: L('Держит только снижение', 'Holds back only a lower target') }[k], `<div class="checkin">${verdict(k)}</div>`)).join('')}</div>
<h3 class="ph">${L('Рядом с соседними выводами', 'Next to the other conclusions')}</h3><div class="pcs">${[['wait', L('Новый: песочные часы', 'New: hourglass')], ['fits', L('Галочка, как сейчас', 'Check, as now')], ['few', L('Циферблат, как сейчас', 'Clock, as now')], ['offer', L('Ползунки, как сейчас', 'Sliders, as now')]].map(([k, s]) => pc({ wait: L('Подождать', 'Wait'), fits: L('Норма подходит', 'Target fits'), few: L('Мало данных', 'Not enough data'), offer: L('Предложение', 'Suggestion') }[k], s, cardOf(k))).join('')}</div>`;
const hows = () => `<div class="frames">${fig(`<div style="min-height:844px"></div>` + howBurn('not_tried'), `<b>${L('Расход, 42 дня', 'Expenditure, 42 days')}</b>. 0${L(',', '.')}09 × 7${NB}700 ÷ 7 = 99; ${num(2231)} + 99 = ${num(2330)}.`)}${fig(`<div style="min-height:844px"></div>` + howBurn('short_gain'), `<b>${L('Расход, 23 дня, вес растёт', 'Expenditure, 23 days, weight going up')}</b>. ${L('Срок не обязан быть целым числом недель.', 'The period need not be whole weeks.')}`)}${fig(`<div style="min-height:844px"></div>` + howBurn('pounds'), `<b>${L('Фунты', 'Pounds')}</b>. ${L('Свой коэффициент, как сейчас.', 'Their own factor, as now.')}`)}${fig(`<div style="min-height:844px"></div>` + howPace('not_tried'), `<b>${L('Темп', 'Pace')}</b>. ${L('Одно число вместо «78,8 → 78,3 кг».', 'One number instead of “78.8 → 78.3 kg”.')}`)}</div>`;
const edge = () => `<div class="frames">${fig(weekScr('not_tried'), L('320 px, самая длинная причина', '320 px, the longest reason'), 'w320')}${fig(weight('not_tried'), L('320 px, «Вес»', '320 px, Weight'), 'w320')}${fig(today('spike_up') , L('320 px, крупный шрифт', '320 px, large text'), 'w320 xl')}${fig(weekScr('big'), L('320 px, крупный шрифт, 5 цифр', '320 px, large text, 5 digits'), 'w320 xl')}${fig(weight('big'), L('320 px, крупный шрифт, 5 цифр', '320 px, large text, 5 digits'), 'w320 xl')}${fig(`<div style="min-height:1700px"></div>` + howBurn('big'), L('320 px, крупный шрифт, «Как считается»', '320 px, large text, How it works'), 'w320 xl')}${fig(`<div style="min-height:1200px"></div>` + howPace('big'), L('320 px, крупный шрифт, темп', '320 px, large text, pace'), 'w320 xl')}</div>`;
const desk = () => `<div class="scrollx"><div class="frames">${fig(weekScr('not_tried'), `<b>${L('«Итог недели»', 'Weekly check-in')}</b>`, 'desk')}${fig(nav(L('Вес', 'Weight'), 0) + `<div class="page"><div class="cols"><div class="checkin">${stub(L('График и цель, без изменений', 'Chart and goal, unchanged'))}${burn('spike_up')}</div>${stub(L('Все взвешивания, без изменений', 'All weigh-ins, unchanged'))}</div></div>`, `<b>${L('«Вес»', 'Weight')}</b>`, 'desk')}${fig(`<div style="min-height:760px"></div>` + howBurn('not_tried'), `<b>${L('«Как считается»', 'How it works')}</b>`, 'desk')}</div></div>`;
const RULES = [
  ['Блок вывода — тот же, что у остальных выводов (подложка .offer, заголовок .checkin__t, текст .offer__p). Нового компонента нет: на «Вес» та же разметка встаёт на место предложения нормы, заголовок там h3.', 'The conclusion block is the one the other conclusions use (.offer, .checkin__t, .offer__p). No new component: on Weight the same markup takes the place of the offer, with an h3 title.'],
  ['Иконка — Hourglass из Lucide, цвет акцента. Не предупреждение и не красный: ничего не сломано.', 'The icon is Lucide Hourglass in the accent colour. Not a warning, not red: nothing is wrong.'],
  ['Новой нормы и кнопок в блоке нет. На «Вес» он скрыт, если предложения выключены, и 7 дней после «Применить».', 'No new target and no buttons in the block. On Weight it is hidden while suggestions are off and for 7 days after Apply.'],
  ['В «Итоге недели» ответ «норма применена» по-прежнему важнее вывода «подождать».', 'In the check-in, “target applied” still wins over “wait”.'],
  ['Энергия = показанный темп × 7700 ÷ 7. Это «темп × недели ÷ дни», сокращённое на длину окна: сходится и для 23 дней, где недели не целые.', 'Energy = the shown pace × 7700 ÷ 7. It is “pace × weeks ÷ days” with the window cancelled out, so it holds for 23 days too, where weeks are not whole.'],
  ['Темп показываем с двумя знаками. Строка «Расход» сходится всегда, строка энергии может отличаться на величину до 11 ккал из-за округления, поэтому у неё «≈».', 'The pace has two decimals. The Expenditure line always adds up; the energy line can be up to 11 kcal off from rounding, hence “≈”.'],
  ['«За 3 недели» остаётся в причине «норму не попробовали» и в условиях «мало данных»: там и правда 21 день. Поэтому среднее в причине может отличаться от среднего в «Как считается».', '“3 weeks” stays in the “not tried” reason and in the “not enough data” conditions: those really are 21 days. So the average there can differ from the one in How it works.'],
];
const FORM = s => s.split('|').join('<br>');
const spec = () => `<ul class="rules">${RULES.map(r => `<li>${L(...r)}</li>`).join('')}</ul><div class="spec"><table><thead><tr><th>${L('Ключ', 'Key')}</th><th>RU</th><th>EN</th><th>${L('Что меняется', 'Change')}</th></tr></thead><tbody>${Object.entries(C).map(([k, [r, e, w]]) => `<tr><td class="k">${k}</td><td>${FORM(r)}</td><td>${FORM(e)}</td><td>${w}</td></tr>`).join('')}</tbody></table></div>`;

const doc = document.getElementById('doc');
const drawLive = () => { document.getElementById('live').innerHTML = live(); };
doc.innerHTML = `<header><h1 class="pt">${T('checkin.wait')}</h1><p class="pp">${L('Вывод «подождать» в трёх местах и «Как считается» с настоящим сроком. Числа выдуманы.', 'The “wait” conclusion in three places, and How it works with the real period. The numbers are made up.')}</p></header>`
  + sec('main', L('Три места, четыре причины', 'Three places, four reasons'), L('Выберите причину: все три экрана поменяются вместе.', 'Pick a reason: all three screens change together.'), '<div id="live" style="display:grid;gap:var(--space-5)"></div>')
  + sec('states', L('Тексты причин', 'Reason texts'), '', states())
  + sec('how', L('Как считается', 'How it works'), L('Числа сходятся сверху вниз: съедено, темп, энергия, расход.', 'The numbers add up from top to bottom: eaten, pace, energy, expenditure.'), hows())
  + sec('edge', L('Узкий экран и крупный шрифт', 'Narrow screen and large text'), '', edge())
  + sec('desktop', L('Компьютер', 'Desktop'), '', desk())
  + sec('spec', L('Для разработки: правила и тексты', 'For development: rules and strings'), '', spec());
drawLive();
doc.addEventListener('click', e => {
  const r = e.target.closest('[data-r]'), a = e.target.closest('[data-a]'); if (a?.tagName === 'A') e.preventDefault();
  if (r) { cur = r.dataset.r; open = {}; drawLive(); document.querySelector(`[data-r="${cur}"]`).focus(); return; }
  const id = a?.closest('.phone')?.id; if (!id || e.target.closest('.ci__x')) return;
  const act = a.dataset.a;
  if (act === 'go-week') { document.getElementById('p-week').scrollIntoView({ block: 'nearest' }); return; }
  const from = open[id]; open[id] = act === 'close' ? null : act; drawLive();
  document.querySelector(act === 'close' ? `#${id} [data-a="${from}"]` : `#${id} .sheet__close`)?.focus();
});
addEventListener('DOMContentLoaded', () => { const b = document.querySelector('.pv-bar'); if (!b) return;
  const s = document.createElement('div'); s.className = 'pv-seg'; s.setAttribute('role', 'group'); s.setAttribute('aria-label', 'Language');
  s.innerHTML = ['ru', 'en'].map(l => `<button type="button" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join('');
  s.onclick = e => { const l = e.target.textContent?.toLowerCase(); if (l !== 'ru' && l !== 'en') return; try { localStorage.setItem('oct-preview-lang', l); } catch (x) {} const u = new URL(location.href); u.searchParams.set('lang', l); location.href = u; };
  b.append(s); });
document.body.dataset.ready = 1;
