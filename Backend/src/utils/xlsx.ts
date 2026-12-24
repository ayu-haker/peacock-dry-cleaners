import ExcelJS from 'exceljs';
import type { Response } from 'express';

export interface XlsxColumn {
  header: string;
  key: string;
  width?: number;
  /** Value is integer paise — written as rupees with 2 decimals. */
  money?: boolean;
}

export interface XlsxPage<R> {
  rows: R[];
  total: number;
}

const PAGE = 1000;

/**
 * Stream an .xlsx by paging through a report's own list service, so the export
 * reuses the exact filters/tenancy/shaping and never holds the whole dataset in
 * memory (one 1000-row page at a time; capped). The first page is fetched before
 * any header is sent, so a bad filter or DB error still surfaces as a JSON error.
 */
export async function streamReportXlsx<R extends Record<string, unknown>>(
  res: Response,
  opts: {
    filename: string;
    sheetName: string;
    columns: XlsxColumn[];
    fetchPage: (page: number, limit: number) => Promise<XlsxPage<R>>;
    /** Optional bold totals row, keyed by column.key (money values in paise). */
    totalsRow?: Record<string, unknown>;
    /** Hard cap so a runaway filter can't export unbounded rows. */
    maxRows?: number;
  },
): Promise<void> {
  const maxRows = opts.maxRows ?? 50000;
  const toCell = (col: XlsxColumn, v: unknown) => (col.money && typeof v === 'number' ? v / 100 : v);

  // Fetch page 1 first — if this throws, no bytes are on the wire yet.
  const first = await opts.fetchPage(1, PAGE);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${opts.filename}"`);

  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true });
  const sheet = workbook.addWorksheet(opts.sheetName);
  sheet.columns = opts.columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width ?? 18,
    style: c.money ? { numFmt: '#,##0.00' } : {},
  }));
  sheet.getRow(1).font = { bold: true };

  let written = 0;
  const writeRows = (rows: R[]): boolean => {
    for (const row of rows) {
      const out: Record<string, unknown> = {};
      for (const col of opts.columns) out[col.key] = toCell(col, row[col.key]);
      sheet.addRow(out).commit();
      if (++written >= maxRows) return true;
    }
    return false;
  };

  // Stop when we hit the cap, a page comes back empty, or we've written every
  // matching row. We can't assume a full page means "more rows" — some list
  // services clamp the page size below PAGE — so `written >= total` is the guide.
  let done = writeRows(first.rows) || first.rows.length === 0 || written >= first.total;
  let page = 1;
  while (!done) {
    page++;
    const next = await opts.fetchPage(page, PAGE);
    done = writeRows(next.rows) || next.rows.length === 0 || written >= next.total;
  }

  if (opts.totalsRow) {
    const out: Record<string, unknown> = {};
    for (const col of opts.columns) out[col.key] = toCell(col, opts.totalsRow[col.key]);
    const totals = sheet.addRow(out);
    totals.font = { bold: true };
    totals.commit();
  }

  await sheet.commit();
  await workbook.commit();
}
