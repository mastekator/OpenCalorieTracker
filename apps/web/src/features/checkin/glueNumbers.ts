// The AI writes plain spaces; a line break must not split «1 920» or «−0,3 кг» on screen.
const GROUP = /(\d)[ \u202F](?=\d{3}(?!\d))/gu;
const UNIT = /(\d)[ \u202F](?=(?:ккал|кг|г|kcal|kg|lb|g)(?!\p{L}))/gu;

/** Joins digit groups and a number with its unit by no-break spaces, for display only. */
export const glueNumbers = (text: string) =>
  text.replace(GROUP, '$1\u00A0').replace(UNIT, '$1\u00A0');
