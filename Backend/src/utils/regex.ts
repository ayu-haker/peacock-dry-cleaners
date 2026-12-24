/** Escape user input before interpolating into a Mongo $regex (GUARDRAIL #13 — ReDoS / injection). */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
