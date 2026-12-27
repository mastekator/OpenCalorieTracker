import type { LanguageModelMiddleware } from 'ai';

/** Claude answers 400 to a response schema with more nullable or union fields than this (OCT-1411). */
const MAX_NULLABLE_FIELDS = 16;

type Node = {
  properties?: Record<string, Node>;
  required?: string[];
  type?: string | string[];
  anyOf?: Node[];
};

/** Every object of a JSON schema that has properties. */
function objects(node: unknown): Node[] {
  if (!node || typeof node !== 'object') return [];
  const nested = Object.values(node).flatMap(objects);
  return (node as Node).properties ? [node as Node, ...nested] : nested;
}

export const nullableFields = (schema: unknown) =>
  objects(schema)
    .flatMap((o) => Object.values(o.properties!))
    .filter((p) => p.anyOf || Array.isArray(p.type)).length;

/**
 * Over the limit, `printedBarcode` becomes optional instead of nullable: it is nearly always null,
 * and our parsing reads a left-out field as null. Schemas within the limit go out unchanged.
 */
export const anthropicMiddleware: LanguageModelMiddleware = {
  transformParams: async ({ params }) => {
    const format = params.responseFormat;
    if (
      format?.type !== 'json' ||
      nullableFields(format.schema) <= MAX_NULLABLE_FIELDS
    )
      return params;
    // The SDK may keep the schema between calls, so a copy is changed.
    const schema = structuredClone(format.schema);
    for (const o of objects(schema)) {
      if (!o.properties!.printedBarcode) continue;
      o.properties!.printedBarcode = { type: 'string' };
      o.required = o.required?.filter((k) => k !== 'printedBarcode');
    }
    return { ...params, responseFormat: { ...format, schema } };
  },
};
