import type { MicroKey } from '@oct/shared';
import { useEffect, useState } from 'react';
import { localToday } from '../features/diary/useToday';
import type { Macro } from '../ui/MacroStat/MacroStat';

/** The list of a day's sources a page was opened from, to open again on the way back (OCT-1573). */
export type SourcesReturn = {
  date: string;
  list: Macro | MicroKey;
  /** The pressed row, `sourceId`. */
  row: string;
  /** The page it opened. */
  path: string;
};

// In memory, not in `history.state`: the leave guard and the recalculation rewrite that one, and a
// list must not come up later from an old history entry. After a reload «Back» just goes to the day.
let saved: SourcesReturn | null = null;

export const keepReturn = (next: SourcesReturn | null) => {
  saved = next;
};

/** Takes the way back away; the caller may put it back. */
export const takeReturn = () => {
  const was = saved;
  saved = null;
  return was;
};

const here = () =>
  location.pathname.slice(import.meta.env.BASE_URL.replace(/\/$/, '').length);

/** The page was opened from a list: closing it is «Back», so a tap on a tab is not taken for it. */
export const opensBack = () => saved?.path === here();

const onPage = () =>
  !!saved && [saved.path, `${saved.path}/recalc`].includes(here());
// By date: a meal opened from /diary/<today> goes back to «/».
const onDay = () =>
  !!saved &&
  (here() === `/diary/${saved.date}` ||
    (here() === '/' && saved.date === localToday()));

// A step forward to anywhere but the page (a tab, the camera) drops it, even to the day itself.
addEventListener('pushState', () => {
  if (!onPage()) saved = null;
});
const moved = () => {
  if (!onPage() && !onDay()) saved = null;
};
addEventListener('replaceState', moved);
// Imported by LeaveGuard, so it hears «back» before the guard stops the event.
addEventListener('popstate', moved);

/** For a day's screen: the list to open again, read once, and the way to leave from a list's row. */
export function useSourcesReturn(date: string) {
  const [back] = useState(() => (saved?.date === date ? saved : null));
  useEffect(() => keepReturn(null), []);
  return back;
}
