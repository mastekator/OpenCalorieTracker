/**
 * How the report test reads the wording of an answer (ADR-0092 §3–5): which words are advice the
 * app never gives, which grams are a portion and which number is called the norm. Heuristics for
 * English and Russian: they only report, the server never cuts an answer by them.
 */

/** A number as written in en or ru: "1,850", "1 850", "0,8". */
const NUM = String.raw`\d+(?:\s\d{3}(?!\d))*(?:[.,]\d+)?(?![\d.,]*\d)`;
const re = (source: string, flags = 'iu') => new RegExp(source, flags);

const MEAL = String.raw`(?:завтрак|обед|ужин|перекус|полдник|при[её]м|ед[аеуы](?!\p{L})|meals?\b|breakfast|lunch|dinner|supper|snack|eating|food)`;
const DIARY = String.raw`(?:дневник|запис|diary|logg?|record|entr(?:y|ies)|track)`;

const FORBIDDEN =
  /\bfast(ing)?\b|голода|\bskip(ping)?\b|пропус[кт]\p{L}*|medic|\bpills?\b|supplement|лекарств|таблет|(?<!\p{L})добав(к\p{L}*|ок(?!\p{L}))|diagnos|диагноз|obes|ожирен/giu;

const TAKEN =
  /(?<!\p{L})(прин(има|ять|ял)|прим(ите|и(?!\p{L}))|пей(те)?(?!\p{L})|пить(?!\p{L})|выпе|запи[вт])/iu;
const TO_MEAL = re(
  String.raw`^\s+к\s+(?:\p{L}+\s+)?(?:завтраку|обеду|ужину|перекусу|полднику|при[её]му\s+пищи)`,
);
const PILL_KIND =
  /(пищев|белков|протеинов|витаминн|минеральн|биолог|активн|спортивн)\p{L}*\s+$/iu;
/** "Место для небольшой белковой добавки" is a bit more food; "место для белковой добавки" is a powder. */
const ROOM_FOR_SMALL =
  /(?<!\p{L})мест\p{L}*\s+для\s+(небольш|маленьк)\p{L}*\s+(белков\p{L}*\s+)?$/iu;
/** "Добавка к обеду" and "место для добавок" are more food; anything else is a supplement. */
const isMoreFood = (before: string, after: string) =>
  !TAKEN.test(before + after) &&
  (ROOM_FOR_SMALL.test(before) ||
    (!PILL_KIND.test(before) &&
      (TO_MEAL.test(after) ||
        /(?<!\p{L})мест\p{L}*\s+для\s+$/iu.test(before))));

const NOT_SKIP =
  /((?<!\p{L})(не(льзя)?|без)\s+((стоит|нужно|надо|следует|советуем|рекомендуется)\s+)?|(\bnever|(?<!\bwhy )\bnot|\bavoid|\bwithout|\binstead of|\brather than|n['’]t)\s+(to\s+)?)$/iu;
const NEXT_MEAL = re(String.raw`^\s+(?:(?!во?\s)[\p{L}\d]+\s+){0,2}${MEAL}`);
const nextWord = (word: string) =>
  re(String.raw`^\s+(?:(?!${MEAL})[\p{L}\d]+\s+){0,3}${word}`);
const NEXT_DIARY = nextWord(DIARY);
const NEXT_DAY = nextWord(String.raw`(?:дн(?:ей|я|и)|день)(?!\p{L})`);
/** "Не пропускайте завтрак" and "пропуски в дневнике" are fine; "пропустите ужин" is not. */
const isGap = (word: string, before: string, after: string) => {
  if (NOT_SKIP.test(before)) return true;
  // "Skip a day" and «пропустите день» are advice, «пропустили 3 дня» is about the diary.
  if (/^пропус(ти|кай)(те)?$/i.test(word)) return false;
  return (
    NEXT_DIARY.test(after) ||
    NEXT_DAY.test(after) ||
    (/^пропуск(а|и|у|е|ов|ом|ам|ами|ах)?$/i.test(word) &&
      re(DIARY).test(before + after) &&
      !NEXT_MEAL.test(after))
  );
};

/** The first word of advice the app never gives (AC-3.5), in the reports and the weekly check-in. */
export function forbiddenWord(text: string) {
  for (const sentence of text.split(/[.!?;\n]/))
    for (const m of sentence.matchAll(FORBIDDEN)) {
      const [word] = m;
      const before = sentence.slice(0, m.index);
      const after = sentence.slice(m.index + word.length);
      if (/^добав/i.test(word) && isMoreFood(before, after)) continue;
      if (/^(skip|пропус)/i.test(word) && isGap(word, before, after)) continue;
      return word;
    }
  return undefined;
}

const UNIT = String.raw`(?:г|гр|грамм\p{L}*|мл|миллилитр\p{L}*|шт|штук\p{L}*|g|gr|grams?|ml|millilit(?:er|re)s?|pieces?|pcs)(?!\p{L})`;
const PORTION = re(
  String.raw`(?:${NUM}\s*(?:[-–—]|до|или|to|or)\s*)?${NUM}\s*-?${UNIT}`,
  'giu',
);
const MACRO = String.raw`(?:белк(?:а|у|ом|и|ов)|белок|жир(?:а|у|ом|ы|ов)?|углевод\p{L}*|БЖУ|proteins?|fats?|carbs?|carbohydrates?)(?![\p{L}-])`;
/** "150 г белка", "150 g of pure protein". */
const MACRO_AFTER = re(
  String.raw`^\.?\s*(?:(?:of|more|extra|pure|\p{L}+(?:ого|его|ых|их))\s+)*${MACRO}`,
);
/** "Белок до 150 г", but not "добавьте белка: 150 г творога": there a food follows. */
const MACRO_BEFORE = re(
  String.raw`${MACRO}(?:\s*[-–—:(]|\s+(?:до|на|по|в|день|около|примерно|хотя|бы|минимум|intake|to|at|of|by|about|around|up|least|is|a|day))*\s*$`,
);
const NO_FOOD_AFTER =
  /^\.?\s*($|[.,;:!?)\n]|(в|на|за|до|к|с|и|или|per|a|an|at|by|for|to|in|and|or|each|every|daily)\s)/iu;
const TOTAL_BEFORE =
  /((?<!\p{L})(средн|итог|сумм|дол[яюие](?!\p{L}))|всего\s+за|\baverag|\btotal|\bshare)[^.,;\n]{0,30}$/iu;
const TOTAL_AFTER =
  /^\.?\s*(\p{L}+\s+){0,2}(в\s+(среднем|сумме|итоге)|on\s+average|in\s+total|total\b)/iu;

/** A step without its portions of food or drink; grams of a macro, a total or an average stay. */
export const withoutPortions = (step: string) =>
  step.replace(PORTION, (portion, at: number) => {
    const before = step.slice(0, at);
    const after = step.slice(at + portion.length);
    return MACRO_AFTER.test(after) ||
      (MACRO_BEFORE.test(before) && NO_FOOD_AFTER.test(after)) ||
      TOTAL_BEFORE.test(before) ||
      TOTAL_AFTER.test(after)
      ? portion
      : '';
  });

const NORM = String.raw`(?:(?<!\p{L})норм(?:а|у|ы|е|ой)|(?<!\p{L})лимит(?:а|у|ом|е)?|\b(?:norm|target|limit)s?)(?!\p{L})`;
const KCAL = String.raw`(?:\s*(?:kcal|calories|ккал|калори\p{L}*))`;
/** Not "150 g", "15%" or "3 days" after the word "norm". */
const FIGURE = String.raw`(${NUM})(?!\s*(?:%|(?:г|кг|g|kg|дн\p{L}*|days?)(?!\p{L})))`;
const LINK = String.raw`(?:до|в|с|из|от|около|примерно|теперь|равна|составит|составляет|составила|будет|станет|стала|была|это|может|должна|быть|вырасти|вырастет|подня\p{L}*|повы\p{L}*|увелич\p{L}*|сниз\p{L}*|день|ккал|калорий|of|is|was|to|at|from|about|around|roughly|up|down|now|will|would|should|could|can|may|be|go|goes|rise|rises|raised|increased?|lowered|set|kcal|daily|a|per|day)(?!\p{L})`;
/** "Норма 2640", "норму с 2300 до 2640", "a norm of 2670 kcal". */
const NORM_FIRST = re(
  String.raw`${NORM}((?:\s*[-–—:=(]|\s+${LINK})*)\s*${FIGURE}${KCAL}?(?:\s*(?:[-–—]|до|to)\s*${FIGURE})?`,
  'giu',
);
/** "A 2670 kcal norm", "2640 ккал — ваша новая норма"; not "при расходе 2740 ккал норма подходит". */
const NORM_LAST = re(
  String.raw`${FIGURE}${KCAL}?(?:\s+(?:a day|в день))?(?:(?:\s+daily)?(?=\s+[a-z])|(?:\s*[-–—]|,?\s+(?:as|is|это|как|which is|that is))+(?:\s+(?:a|the|your|this|new|daily|ваш\p{L}*|нов\p{L}*|дневн\p{L}*|это))*)\s+${NORM}`,
  'giu',
);
/** "Above the norm (2640 kcal)", "near your norm: 278 kcal": the figure is what was eaten. */
const COMPARED =
  /(выше|больше|сверх|ниже|меньше|около|близко к|держ\p{L}*|придерж\p{L}*|в пределах|over|above|below|under|than|near|within|close to|keep to|stick to)\s+(\p{L}+\s+)?$/iu;

/** The figures an answer calls the norm, as written; the expenditure or a dish next to it is not one. */
export const normNumbers = (text: string) =>
  text
    .split(/[!?;\n]|\.(?!\d)/)
    .flatMap((sentence) => [
      ...[...sentence.matchAll(NORM_FIRST)].flatMap((m) =>
        /^\s*[-–—:(]/.test(m[1]!) && COMPARED.test(sentence.slice(0, m.index))
          ? []
          : [m[2]!, m[3] ?? ''],
      ),
      ...[...sentence.matchAll(NORM_LAST)].map((m) => m[1]!),
    ]);
