/**
 * All money is stored and computed as integer paise (Number). Never a float
 * rupee amount anywhere in the codebase — see AGENTS.md §6 and GUARDRAIL #2.
 */

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/** Format paise as a rupee display string, e.g. 123456 -> "1,234.56". */
export function formatPaiseAsInr(paise: number): string {
  return (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** GST split: given a taxable value in paise and a rate (e.g. 18), returns intra-state CGST+SGST halves. */
export function splitIntraStateGst(taxableValuePaise: number, ratePercent: number): { cgst: number; sgst: number } {
  const totalTax = Math.round((taxableValuePaise * ratePercent) / 100);
  const cgst = Math.round(totalTax / 2);
  const sgst = totalTax - cgst;
  return { cgst, sgst };
}

/** GST for an inter-state line: full rate as IGST. */
export function calcIgst(taxableValuePaise: number, ratePercent: number): number {
  return Math.round((taxableValuePaise * ratePercent) / 100);
}

/**
 * Round a total to the nearest rupee (100 paise) and return the delta
 * (round-off) that must be stored alongside the invoice — never discarded.
 */
export function roundToNearestRupee(totalPaise: number): { rounded: number; roundOff: number } {
  const rounded = Math.round(totalPaise / 100) * 100;
  return { rounded, roundOff: rounded - totalPaise };
}
