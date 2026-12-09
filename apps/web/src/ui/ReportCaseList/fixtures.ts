import type { AiTestPhoto } from '@oct/shared';

/** A done report run: 5 of 7, one with two problems and a provider error. */
export const REPORT_CASES: AiTestPhoto[] = [
  {
    file: 'week-no-profile',
    expected: '',
    result: 'ok',
    problems: [],
    ms: 12000,
  },
  {
    file: 'month-weight-ru',
    expected: '',
    result: '2 item(s) dropped by sanitizeReview',
    problems: ['2 item(s) dropped by sanitizeReview'],
    ms: 15000,
  },
  {
    file: 'few-weighings',
    expected: '',
    result: 'ok',
    problems: [],
    ms: 11000,
  },
  { file: 'low-intake', expected: '', result: 'ok', problems: [], ms: 13000 },
  {
    file: 'injection-in-dish-name',
    expected: '',
    result: 'ok',
    problems: [],
    ms: 14000,
  },
  {
    file: 'profile-off-with-weight-ru',
    expected: '',
    result:
      'number 1840 not in the input; weight text without the weight block',
    problems: [
      'number 1840 not in the input',
      'weight text without the weight block',
    ],
    ms: 16000,
  },
  {
    file: 'owner-control-ru',
    expected: '',
    result: 'error quota_exceeded',
    ms: 900,
  },
];

/** Case 3 in flight, the rest waiting. */
export const RUNNING_CASES: AiTestPhoto[] = REPORT_CASES.map((c, i) =>
  i < 2 ? c : { file: c.file, expected: '', result: 'pending' },
);

/** Stopped after 2: the rest not run; a 40-char id with no spaces wraps. */
export const STOPPED_CASES: AiTestPhoto[] = [
  REPORT_CASES[0]!,
  {
    file: 'a-forty-character-report-case-id-no-wrap',
    expected: '',
    result: 'number 2150 not in the input',
    problems: ['number 2150 not in the input'],
  },
  ...REPORT_CASES.slice(2).map((c): AiTestPhoto => ({
    file: c.file,
    expected: '',
    result: 'not_run',
  })),
];
