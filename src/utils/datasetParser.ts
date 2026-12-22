import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { DatasetStore } from '../types/research';

const ALLOWED_EXTENSIONS = ['.csv', '.xlsx', '.xls'];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB safety limit

export function validateDatasetFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const hasExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasExt) {
    return 'Unsupported file format. Please upload a .csv, .xlsx, or .xls file.';
  }
  if (file.size === 0) {
    return 'The uploaded file is empty.';
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return 'Dataset file exceeds the 10 MB limit for browser processing.';
  }
  return null;
}

function normalizeRows(raw: Record<string, unknown>[]): {
  columns: string[];
  rows: Record<string, string | number | null>[];
} {
  if (!raw || raw.length === 0) {
    return { columns: [], rows: [] };
  }
  const colSet = new Set<string>();
  raw.slice(0, 50).forEach((r) => {
    Object.keys(r || {}).forEach((k) => {
      const clean = k.trim();
      if (clean) colSet.add(clean);
    });
  });
  const columns = [...colSet].slice(0, 40);
  const rows = raw.slice(0, 5000).map((r) => {
    const cleanRow: Record<string, string | number | null> = {};
    for (const c of columns) {
      const val = r[c];
      if (val === undefined || val === null || val === '') {
        cleanRow[c] = null;
      } else if (typeof val === 'number') {
        cleanRow[c] = Number.isFinite(val) ? val : null;
      } else {
        cleanRow[c] = String(val).trim();
      }
    }
    return cleanRow;
  });
  return { columns, rows };
}

export async function parseDatasetFile(file: File): Promise<DatasetStore> {
  const err = validateDatasetFile(file);
  if (err) throw new Error(err);

  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    return new Promise((resolve, reject) => {
      Papa.parse<Record<string, unknown>>(file, {
        header: true,
        dynamicTyping: true,
        skipEmptyLines: true,
        complete: (results) => {
          const { columns, rows } = normalizeRows(results.data);
          if (columns.length === 0 || rows.length === 0) {
            reject(new Error('No valid headers or rows found in CSV file.'));
            return;
          }
          resolve({
            fileName: file.name,
            sourceType: 'uploaded',
            rowCount: rows.length,
            colCount: columns.length,
            columns,
            rawPreview: rows.slice(0, 12),
            cleanedRows: rows,
            isSampleGenerated: false,
          });
        },
        error: (parseErr) => reject(new Error(parseErr.message || 'CSV parsing failed.')),
      });
    });
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) throw new Error('Excel workbook contains no sheets.');
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], {
    defval: null,
  });
  const { columns, rows } = normalizeRows(json);
  if (columns.length === 0 || rows.length === 0) {
    throw new Error('Selected Excel sheet contains no valid data rows.');
  }
  return {
    fileName: file.name,
    sourceType: 'uploaded',
    rowCount: rows.length,
    colCount: columns.length,
    columns,
    rawPreview: rows.slice(0, 12),
    cleanedRows: rows,
    isSampleGenerated: false,
  };
}
