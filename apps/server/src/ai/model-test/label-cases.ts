import { readdir, readFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  SUBSTANCE_KEYS,
  toCatalogUnit,
  type CompositionRow,
  type SupplementLabel,
} from '@oct/shared';

/** apps/server/test-supplement-labels: the supplement label cases (ADR-0060 §6); a developer tool, not in the image. */
export const TEST_LABELS_DIR = new URL(
  '../../../test-supplement-labels/',
  import.meta.url,
);

const amount = z.number().gt(0);
const expectedRowSchema = z.union([
  z.strictObject({
    key: z.enum(SUBSTANCE_KEYS),
    amount,
    unit: z.enum(['g', 'mg', 'mcg', 'iu']),
  }),
  z.strictObject({
    /** Matched case-insensitively within the returned name. */
    name: z.string().min(1),
    amount,
    unit: z.enum(['g', 'mg', 'mcg']),
  }),
]);

export const labelCaseSchema = z.object({
  name: z.string().min(1),
  photo: z.string().min(1),
  /** Where the photo comes from: own, a free license, or synthetic. */
  source: z.string().min(1),
  composition: z.array(expectedRowSchema).min(1),
});
export type LabelCase = z.infer<typeof labelCaseSchema>;

/** Parses cases.json; an error names the case. A photo must be in the folder. */
export function parseLabelCases(json: unknown, photos: string[]): LabelCase[] {
  if (!Array.isArray(json)) throw new Error('cases.json: expected an array');
  return json.map((raw, i) => {
    const name = (raw as { name?: string })?.name ?? `#${i + 1}`;
    const parsed = labelCaseSchema.safeParse(raw);
    if (!parsed.success)
      throw new Error(`case ${name}: ${z.prettifyError(parsed.error)}`);
    if (!photos.includes(parsed.data.photo))
      throw new Error(`case ${name}: photo ${parsed.data.photo} is missing`);
    return parsed.data;
  });
}

export async function readLabelCases(): Promise<LabelCase[]> {
  const json = JSON.parse(
    await readFile(new URL('cases.json', TEST_LABELS_DIR), 'utf8'),
  ) as unknown;
  return parseLabelCases(json, await readdir(TEST_LABELS_DIR));
}

const MCG = { mcg: 1, mg: 1e3, g: 1e6 };
const label = (r: CompositionRow) => ('key' in r ? r.key : r.name);

/** One amount to compare: the catalog unit, IU that does not convert, or mcg for an own substance. */
const comparable = (r: CompositionRow): [number, string] => {
  if (!('key' in r)) return [r.amount * MCG[r.unit], 'mcg'];
  const inUnit = toCatalogUnit(r);
  return inUnit === null ? [r.amount, 'iu'] : [inUnit, 'catalog'];
};

/** Why the answer misses the case, or null: every expected row within ±5 %, nothing extra. */
export function checkLabel(c: LabelCase, got: SupplementLabel): string | null {
  const left = [...got.composition];
  for (const e of c.composition) {
    const i = left.findIndex((r) =>
      'key' in e
        ? 'key' in r && r.key === e.key
        : !('key' in r) && r.name.toLowerCase().includes(e.name.toLowerCase()),
    );
    if (i < 0) return `no ${label(e)}`;
    const [want, wantUnit] = comparable(e);
    const [have, haveUnit] = comparable(left[i]!);
    if (wantUnit !== haveUnit || Math.abs(have - want) > want * 0.05)
      return `${label(e)} ${left[i]!.amount} ${left[i]!.unit}`;
    left.splice(i, 1);
  }
  return left.length ? `extra ${left.map(label).join(', ')}` : null;
}

/** One case's columns, from the answer. */
export function checkedLabel(c: LabelCase, got: SupplementLabel) {
  return {
    rows: `${got.composition.length}/${c.composition.length}`,
    dropped: got.dropped.map((d) => `${d.name}: ${d.reason}`).join(', '),
    result: checkLabel(c, got) ?? 'ok',
  };
}
