import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Router, type AroundNavHandler } from 'wouter';
import { navigate } from 'wouter/use-browser-location';
import { useT } from '../i18n';
import { ConfirmDialog } from '../ui/ConfirmDialog/ConfirmDialog';
import { isDirty, leaveText, saveDirty } from './dirty';
import { keepReturn, takeReturn } from './sourcesReturn';

const url = () => location.pathname + location.search + location.hash;
const pathOf = (to: string) => to.split(/[?#]/)[0];

// The page the user is on: «back» has already changed the URL by the time we hear of it.
let here = url();
type Answer = 'clean' | 'discarded' | 'saved';
type Question = {
  go: (answer: Answer) => void;
  /** From askLeave: goes on after a save even if the screen left by itself. */
  always?: boolean;
  saved?: boolean;
  /** Asked by «back»: its save still returns to the list of sources. */
  back?: boolean;
};
let ask: ((question: Question) => void) | undefined;
// The person has already answered: navigations made now pass.
let passing = false;

/** Runs `go` without the question: the person has already answered it. */
export function passLeave(go: () => void) {
  passing = true;
  try {
    go();
  } finally {
    passing = false;
  }
}

/**
 * For what ends in leaving the screen but starts elsewhere (the camera, a dropped photo, a link of
 * the app): with unsaved edits asks first and runs `go` only after «Don't save» or a successful save.
 * Ignored while a question is open or its save is running.
 */
export function askLeave(go: (answer: Answer) => void) {
  if (ask) ask({ go, always: true });
  else go('clean');
}

// A new screen opens at its top (OCT-1151); redirects (replace), back and forward keep
// the browser's own restoring. Putting the page back on «back» below compares equal to `here`.
addEventListener('pushState', () => {
  if (location.pathname !== pathOf(here)) scrollTo(0, 0);
  here = url();
});
addEventListener('replaceState', () => {
  here = url();
});
// Added at import, before wouter subscribes, so it can stop wouter from rendering the new page.
addEventListener('popstate', (e) => {
  // Same screen, another view of it (/profile ↔ /profile?how): nothing is left.
  if (!ask || !isDirty() || location.pathname === pathOf(here)) {
    here = url();
    return;
  }
  e.stopImmediatePropagation();
  const to = url();
  // shortcut: puts the page back as a new entry (works for back and forward alike), so the
  // history keeps a duplicate; track entry indexes if that ever matters.
  history.pushState(null, '', here);
  ask({ go: () => navigate(to, { replace: true }), back: true });
});

/**
 * Asks before leaving a screen with unsaved edits (OCT-22 8.19, OCT-19 6.8):
 * links, tabs and navigate() through wouter, back/forward, closing the tab (in dirty.ts).
 * Moving within the same path (only the query changes) stays on the screen and passes.
 * A screen opts in with useDirty(flag, save).
 */
export function LeaveGuard({ children }: { children: ReactNode }) {
  const { t } = useT();
  const [question, setQuestion] = useState<Question | null>(null);
  const busy = useRef(false);
  const open = useCallback((next: Question) => {
    busy.current = true;
    setQuestion(next);
  }, []);
  const close = () => {
    busy.current = false;
    setQuestion(null);
  };

  useEffect(() => {
    ask = (next) => {
      if (!next.always) open(next);
      else if (busy.current) return;
      else if (isDirty()) open(next);
      else next.go('clean');
    };
    return () => {
      ask = undefined;
    };
  }, []);

  // Redirects (replace) pass: they are the app's own, not the user leaving.
  const aroundNav = useCallback<AroundNavHandler>((nav, to, opts) => {
    if (
      passing ||
      !isDirty() ||
      opts?.replace ||
      pathOf(to) === location.pathname
    )
      return nav(to, opts);
    open({ go: () => nav(to, opts) });
  }, []);

  // In an effect: by now the saved screen has rendered and dropped its unsaved mark.
  useEffect(() => {
    if (!question?.saved) return;
    // Edited while it was being saved: that edit needs an answer too.
    if (question.always && isDirty())
      return open({ ...question, saved: false });
    close();
    passLeave(() => question.go('saved'));
  }, [question]);

  const text = leaveText();
  const unsent = text?.unsent;
  const send = unsent?.send;
  const discard = () => {
    close();
    passLeave(() => question?.go('discarded'));
  };
  const save = async () => {
    if (!question) return;
    setQuestion(null);
    const at = url();
    let saved = false;
    // Leaving for elsewhere: the day shown after the save must not open the list.
    const list = question.back ? null : takeReturn();
    try {
      saved = await saveDirty();
    } finally {
      // A failed save stays on the screen, which shows its own error; a screen that
      // left by itself after saving (edit → Today) isn't navigated a second time.
      if (saved && (question.always || url() === at))
        setQuestion({ ...question, saved: true });
      else {
        busy.current = false;
        if (!saved && list) keepReturn(list);
      }
    }
  };
  return (
    // BASE_URL has a trailing slash, wouter's base must not ('/' → '').
    <Router
      base={import.meta.env.BASE_URL.replace(/\/$/, '')}
      aroundNav={aroundNav}
    >
      {children}
      <ConfirmDialog
        open={!!question && !question.saved}
        title={text?.title ?? t('leave.title')}
        body={text?.body ?? t('leave.body')}
        tone="primary"
        quote={unsent?.quote}
        stack
        {...(!unsent
          ? {
              confirmLabel: t('leave.save'),
              onConfirm: () => void save(),
              secondaryLabel: t('leave.discard'),
              onSecondary: discard,
            }
          : send
            ? {
                confirmLabel: send.label,
                // Stays, like «Stay»: the person sees the result before leaving.
                onConfirm: () => {
                  close();
                  send.run();
                },
                secondaryLabel: unsent.leave,
                secondaryVariant: 'tonal' as const,
                onSecondary: discard,
              }
            : { confirmLabel: unsent.leave, onConfirm: discard })}
        cancelLabel={t('leave.stay')}
        onCancel={() => {
          close();
          unsent?.stay();
        }}
      />
    </Router>
  );
}
