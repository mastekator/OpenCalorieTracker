/** Address of another person's recipe: found only through the link to them (ADR-0075 §1). */
export const otherRecipePath = (r: { personId: number; id: number }) =>
  `/kitchen/people/${r.personId}/${r.id}`;
