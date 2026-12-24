/** All money arrives from the API as integer paise — format for display only, never do math on the formatted string. */
export function formatPaiseAsInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
