import { SheetConnection, SheetTabInfo } from '../types/order';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const SHEET_HEADERS = [
  'id',
  'tanggal',
  'nama_item',
  'qty',
  'customer',
  'notes',
  'nomor_whatsapp',
  'alamat',
  'delivery',
  'isDeleted',
];

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function sheetsFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Google Sheets API error (${res.status})`;
    try {
      const payload = await res.json();
      if (payload?.error?.message) {
        message = payload.error.message;
      }
    } catch {
      // ignore json parse error
    }
    throw new SheetsApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

function stripWrappingQuotes(input: string): string {
  const trimmed = input.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function extractSpreadsheetId(input: string): string | null {
  const cleaned = stripWrappingQuotes(input);
  if (!cleaned) return null;

  const urlMatch = cleaned.match(
    /\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9-_]+)/
  );
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  const queryIdMatch = cleaned.match(/[?&]id=([a-zA-Z0-9-_]{20,})/);
  if (queryIdMatch?.[1]) {
    return queryIdMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(cleaned)) {
    return cleaned;
  }

  return null;
}

export function extractSpreadsheetGid(input: string): number | null {
  const cleaned = stripWrappingQuotes(input);
  if (!cleaned) return null;
  const gidMatch = cleaned.match(/[?&#]gid=(\d+)/);
  if (!gidMatch?.[1]) return null;
  const gid = Number(gidMatch[1]);
  return Number.isFinite(gid) ? gid : null;
}

export async function fetchSpreadsheetMetadata(
  token: string,
  spreadsheetId: string,
  preferredSheetName?: string,
  preferredSheetId?: number | null
): Promise<SheetConnection> {
  const data = await sheetsFetch<{
    properties: { title: string };
    sheets: Array<{
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number };
      };
    }>;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,sheets.properties(sheetId,title,gridProperties.rowCount)`,
    token
  );

  const availableSheets: SheetTabInfo[] = (data.sheets ?? []).map((s) => ({
    sheetId: s.properties.sheetId,
    title: s.properties.title,
    rowCount: s.properties.gridProperties?.rowCount,
  }));

  if (availableSheets.length === 0) {
    throw new SheetsApiError('Spreadsheet tidak memiliki tab lembar kerja.', 404);
  }

  const chosen =
    (preferredSheetName &&
      availableSheets.find((s) => s.title === preferredSheetName)) ||
    (preferredSheetId !== undefined &&
      preferredSheetId !== null &&
      availableSheets.find((s) => s.sheetId === preferredSheetId)) ||
    availableSheets[0];

  return {
    spreadsheetId,
    spreadsheetTitle: data.properties?.title || 'Google Spreadsheet',
    sheetName: chosen.title,
    sheetId: chosen.sheetId,
    availableSheets,
  };
}

function quoteSheetName(sheetName: string): string {
  const escaped = sheetName.replace(/'/g, "''");
  return `'${escaped}'`;
}

export async function readSheetValues(
  token: string,
  spreadsheetId: string,
  sheetName: string
): Promise<string[][]> {
  const range = `${quoteSheetName(sheetName)}!A:J`;
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`,
    token
  );
  return data.values ?? [];
}

export async function appendOrderRows(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  rows: (string | number)[][]
): Promise<void> {
  const range = `${quoteSheetName(sheetName)}!A:J`;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );
}

export async function updateOrderInSheet(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  sheetId: number,
  existingRowNumbers: number[],
  newRows: (string | number)[][]
): Promise<void> {
  const sortedRows = [...existingRowNumbers].sort((a, b) => a - b);
  const quoted = quoteSheetName(sheetName);

  const overlapCount = Math.min(sortedRows.length, newRows.length);
  const valueUpdates: Array<{ range: string; values: (string | number)[][] }> = [];

  for (let i = 0; i < overlapCount; i++) {
    const r = sortedRows[i];
    valueUpdates.push({
      range: `${quoted}!A${r}:J${r}`,
      values: [newRows[i]],
    });
  }

  if (valueUpdates.length > 0) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: valueUpdates,
        }),
      }
    );
  }

  if (newRows.length > sortedRows.length) {
    const extraRows = newRows.slice(sortedRows.length);
    const lastRow = sortedRows[sortedRows.length - 1];
    // Insert rows right below the last existing row of this order so rows stay grouped.
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              insertDimension: {
                range: {
                  sheetId,
                  dimension: 'ROWS',
                  startIndex: lastRow, // 0-based: lastRow is immediately after 1-based lastRow
                  endIndex: lastRow + extraRows.length,
                },
                inheritFromBefore: true,
              },
            },
          ],
        }),
      }
    );

    const startNewRow = lastRow + 1;
    const endNewRow = lastRow + extraRows.length;
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: [
            {
              range: `${quoted}!A${startNewRow}:J${endNewRow}`,
              values: extraRows,
            },
          ],
        }),
      }
    );
  } else if (newRows.length < sortedRows.length) {
    const rowsToDelete = sortedRows.slice(newRows.length).sort((a, b) => b - a);
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: rowsToDelete.map((rowNum) => ({
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: rowNum - 1,
                endIndex: rowNum,
              },
            },
          })),
        }),
      }
    );
  }
}

export async function setOrderDeletedStatus(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  rowNumbers: number[],
  isDeleted: boolean
): Promise<void> {
  const quoted = quoteSheetName(sheetName);
  const flag = isDeleted ? '1' : '';
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: rowNumbers.map((rowNum) => ({
          range: `${quoted}!J${rowNum}`,
          values: [[flag]],
        })),
      }),
    }
  );
}

export async function createSippinSlowSpreadsheet(
  token: string,
  title: string,
  seedRows?: (string | number)[][]
): Promise<SheetConnection> {
  const created = await sheetsFetch<{
    spreadsheetId: string;
    properties: { title: string };
    sheets: Array<{ properties: { sheetId: number; title: string } }>;
  }>(SHEETS_API_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: 'orders',
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const sheetInfo = created.sheets[0].properties;
  const rowsToWrite: (string | number)[][] = [
    SHEET_HEADERS,
    ...(seedRows ?? []),
  ];

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      created.spreadsheetId
    )}/values/${encodeURIComponent(`'${sheetInfo.title}'!A1:J${rowsToWrite.length}`)}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: rowsToWrite,
      }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties.title,
    sheetName: sheetInfo.title,
    sheetId: sheetInfo.sheetId,
    availableSheets: [{ sheetId: sheetInfo.sheetId, title: sheetInfo.title }],
  };
}
