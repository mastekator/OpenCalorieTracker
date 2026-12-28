/** «12 690 kcal» that may wrap before the unit, never inside the number (OCT-1358). */
export const breakBeforeUnit = (text: string) =>
  text.replace(/\u00a0(?=\D+$)/, ' ');
