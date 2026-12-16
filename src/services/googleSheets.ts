import {
  PaymentSettings,
  PriceItemDraft,
  PriceSheetData,
  PriceSheetItem,
  PriceSheetSchema,
  PriceStatusFormat,
  SheetConnection,
  SheetTabInfo,
} from '../types/order';
import { DEFAULT_PAYMENT_SETTINGS } from '../utils/invoiceUtils';
import { sanitizeSafeImageSrc } from '../utils/qrisUtils';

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

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function parseSheetNumber(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
  }
  const str = String(val ?? '').trim();
  if (!str) return 0;
  if (/^\d+(\.\d+)?$/.test(str)) {
    return Math.max(0, Math.round(Number(str)));
  }
  const digits = str.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

function parseActiveFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return true;
  if (
    [
      '0',
      'false',
      'nonaktif',
      'non-aktif',
      'non aktif',
      'tidak aktif',
      'inactive',
      'off',
      'no',
      'tidak',
      'disabled',
    ].includes(s)
  ) {
    return false;
  }
  return true;
}

export function findPriceSheetTab(conn: SheetConnection | null): SheetTabInfo | null {
  if (!conn) return null;
  const exact = conn.availableSheets.find(
    (s) => s.title.trim().toLowerCase() === 'harga'
  );
  if (exact) return exact;
  return (
    conn.availableSheets.find((s) =>
      s.title.trim().toLowerCase().includes('harga')
    ) ?? null
  );
}

export async function createPriceSheetTab(
  token: string,
  spreadsheetId: string
): Promise<SheetTabInfo> {
  const res = await sheetsFetch<{
    replies: Array<{
      addSheet?: { properties: { sheetId: number; title: string } };
    }>;
  }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: 'harga',
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    }),
  });

  const props = res.replies?.[0]?.addSheet?.properties ?? {
    sheetId: 0,
    title: 'harga',
  };

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`'${props.title}'!A1:D1`)}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: [['nama_item', 'harga', 'hpp', 'aktif']],
      }),
    }
  );

  return {
    sheetId: props.sheetId,
    title: props.title,
  };
}

export async function readPriceSheet(
  token: string,
  spreadsheetId: string,
  tab: SheetTabInfo
): Promise<PriceSheetData> {
  const range = `${quoteSheetName(tab.title)}!A:Z`;
  const data = await sheetsFetch<{ values?: (string | number | boolean)[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE`,
    token
  );

  const rawValues = data.values ?? [];
  if (rawValues.length === 0) {
    return {
      schema: {
        sheetName: tab.title,
        sheetId: tab.sheetId,
        headers: [],
        nameCol: 0,
        priceCol: 1,
        hppCol: 2,
        statusCol: 3,
        statusFormat: 'binary',
        activeValue: 1,
        inactiveValue: 0,
      },
      items: [],
    };
  }

  const firstRowStrings = (rawValues[0] ?? []).map((c) =>
    String(c ?? '').trim()
  );
  const looksLikeHeader = firstRowStrings.some((h) =>
    /nama|item|menu|produk|harga|hpp|price|cost|modal|aktif|active|status/i.test(h)
  );

  const headers = looksLikeHeader ? firstRowStrings : [];
  const startIndex = looksLikeHeader ? 1 : 0;

  let nameCol = -1;
  let priceCol = -1;
  let hppCol = -1;
  let statusCol = -1;

  if (looksLikeHeader) {
    headers.forEach((h, idx) => {
      const low = h.toLowerCase().replace(/\s+/g, '_');
      if (
        nameCol === -1 &&
        /(^|_)(nama_item|nama|item|menu|produk|barang)($|_)/.test(low) &&
        !/(harga|hpp|modal|cost|price)/.test(low)
      ) {
        nameCol = idx;
      } else if (
        hppCol === -1 &&
        /(hpp|harga_pokok|modal|cost|pokok|beli)/.test(low)
      ) {
        hppCol = idx;
      } else if (
        priceCol === -1 &&
        /(harga_jual|harga|price|jual)/.test(low)
      ) {
        priceCol = idx;
      } else if (
        statusCol === -1 &&
        /(aktif|is_active|isactive|active|status|enabled)/.test(low)
      ) {
        statusCol = idx;
      }
    });
  }

  const usedCols = new Set(
    [nameCol, priceCol, hppCol, statusCol].filter((c) => c >= 0)
  );
  const nextUnused = () => {
    let i = 0;
    while (usedCols.has(i)) i++;
    usedCols.add(i);
    return i;
  };
  if (nameCol === -1) nameCol = nextUnused();
  if (priceCol === -1) priceCol = nextUnused();
  if (hppCol === -1) hppCol = nextUnused();

  // Detect status format from existing rows if statusCol exists
  let statusFormat: PriceStatusFormat = 'binary';
  let activeValue: string | boolean | number = 1;
  let inactiveValue: string | boolean | number = 0;

  if (statusCol >= 0) {
    for (let i = startIndex; i < rawValues.length; i++) {
      const cell = rawValues[i]?.[statusCol];
      if (cell === undefined || cell === '') continue;
      if (typeof cell === 'boolean') {
        statusFormat = 'boolean';
        activeValue = true;
        inactiveValue = false;
        break;
      }
      const str = String(cell).trim().toLowerCase();
      if (str === 'true' || str === 'false') {
        statusFormat = 'boolean';
        activeValue = true;
        inactiveValue = false;
        break;
      }
      if (str.includes('aktif') || str.includes('active')) {
        statusFormat = 'label';
        activeValue = 'Aktif';
        inactiveValue = 'Nonaktif';
        break;
      }
    }
  }

  const items: PriceSheetItem[] = [];
  for (let i = startIndex; i < rawValues.length; i++) {
    const row = rawValues[i] ?? [];
    const nama_item = String(row[nameCol] ?? '').trim();
    if (!nama_item) continue;

    const harga = parseSheetNumber(row[priceCol]);
    const hpp = parseSheetNumber(row[hppCol]);
    const isActive = statusCol >= 0 ? parseActiveFlag(row[statusCol]) : true;

    items.push({
      rowNumber: i + 1,
      nama_item,
      harga,
      hpp,
      isActive,
      rawRow: row,
    });
  }

  return {
    schema: {
      sheetName: tab.title,
      sheetId: tab.sheetId,
      headers,
      nameCol,
      priceCol,
      hppCol,
      statusCol,
      statusFormat,
      activeValue,
      inactiveValue,
    },
    items,
  };
}

async function ensurePriceSchemaColumns(
  token: string,
  spreadsheetId: string,
  schema: PriceSheetSchema
): Promise<PriceSheetSchema> {
  const quoted = quoteSheetName(schema.sheetName);

  if (schema.headers.length === 0) {
    const defaultHeaders = ['nama_item', 'harga', 'hpp', 'aktif'];
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`${quoted}!A1:D1`)}?valueInputOption=RAW`,
      token,
      {
        method: 'PUT',
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: [defaultHeaders],
        }),
      }
    );
    return {
      ...schema,
      headers: defaultHeaders,
      nameCol: 0,
      priceCol: 1,
      hppCol: 2,
      statusCol: 3,
    };
  }

  if (schema.statusCol === -1) {
    const nextCol = Math.max(
      schema.headers.length,
      schema.nameCol + 1,
      schema.priceCol + 1,
      schema.hppCol + 1
    );
    const colLetter = colIndexToLetter(nextCol);
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`${quoted}!${colLetter}1`)}?valueInputOption=RAW`,
      token,
      {
        method: 'PUT',
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: [['aktif']],
        }),
      }
    );
    const nextHeaders = [...schema.headers];
    nextHeaders[nextCol] = 'aktif';
    return {
      ...schema,
      headers: nextHeaders,
      statusCol: nextCol,
    };
  }

  return schema;
}

export async function appendPriceRow(
  token: string,
  spreadsheetId: string,
  schema: PriceSheetSchema,
  draft: PriceItemDraft
): Promise<void> {
  const readySchema = await ensurePriceSchemaColumns(token, spreadsheetId, schema);
  const width = Math.max(
    readySchema.headers.length,
    readySchema.nameCol + 1,
    readySchema.priceCol + 1,
    readySchema.hppCol + 1,
    readySchema.statusCol + 1
  );

  const row: (string | number | boolean)[] = Array.from(
    { length: width },
    () => ''
  );
  row[readySchema.nameCol] = draft.nama_item.trim().toUpperCase();
  row[readySchema.priceCol] = draft.harga;
  row[readySchema.hppCol] = draft.hpp;
  row[readySchema.statusCol] = draft.isActive
    ? readySchema.activeValue
    : readySchema.inactiveValue;

  const lastColLetter = colIndexToLetter(width - 1);
  const range = `${quoteSheetName(readySchema.sheetName)}!A:${lastColLetter}`;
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
        values: [row],
      }),
    }
  );
}

export async function updatePriceRow(
  token: string,
  spreadsheetId: string,
  schema: PriceSheetSchema,
  rowNumber: number,
  draft: PriceItemDraft
): Promise<void> {
  const readySchema = await ensurePriceSchemaColumns(token, spreadsheetId, schema);
  const quoted = quoteSheetName(readySchema.sheetName);

  const updates = [
    {
      range: `${quoted}!${colIndexToLetter(readySchema.nameCol)}${rowNumber}`,
      values: [[draft.nama_item.trim().toUpperCase()]],
    },
    {
      range: `${quoted}!${colIndexToLetter(readySchema.priceCol)}${rowNumber}`,
      values: [[draft.harga]],
    },
    {
      range: `${quoted}!${colIndexToLetter(readySchema.hppCol)}${rowNumber}`,
      values: [[draft.hpp]],
    },
    {
      range: `${quoted}!${colIndexToLetter(readySchema.statusCol)}${rowNumber}`,
      values: [
        [draft.isActive ? readySchema.activeValue : readySchema.inactiveValue],
      ],
    },
  ];

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: updates,
      }),
    }
  );
}

export async function setPriceItemActiveStatus(
  token: string,
  spreadsheetId: string,
  schema: PriceSheetSchema,
  rowNumber: number,
  isActive: boolean
): Promise<void> {
  const readySchema = await ensurePriceSchemaColumns(token, spreadsheetId, schema);
  const quoted = quoteSheetName(readySchema.sheetName);
  const colLetter = colIndexToLetter(readySchema.statusCol);

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${quoted}!${colLetter}${rowNumber}`
    )}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: [[isActive ? readySchema.activeValue : readySchema.inactiveValue]],
      }),
    }
  );
}

export async function deletePriceRow(
  token: string,
  spreadsheetId: string,
  sheetId: number,
  rowNumber: number
): Promise<void> {
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: rowNumber - 1,
                endIndex: rowNumber,
              },
            },
          },
        ],
      }),
    }
  );
}

export const STORE_SETTINGS_TAB_NAME = 'pengaturan_toko';

export function findStoreSettingsTab(
  conn: SheetConnection | null
): SheetTabInfo | null {
  if (!conn) return null;
  const exact = conn.availableSheets.find(
    (s) => s.title.trim().toLowerCase() === STORE_SETTINGS_TAB_NAME
  );
  if (exact) return exact;
  return (
    conn.availableSheets.find((s) =>
      ['pengaturan toko', 'store_settings', 'identitas_toko', 'pengaturan'].includes(
        s.title.trim().toLowerCase()
      )
    ) ?? null
  );
}

export async function createStoreSettingsTab(
  token: string,
  spreadsheetId: string
): Promise<SheetTabInfo> {
  try {
    const res = await sheetsFetch<{
      replies: Array<{
        addSheet?: { properties: { sheetId: number; title: string } };
      }>;
    }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: STORE_SETTINGS_TAB_NAME,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ],
      }),
    });

    const props = res.replies?.[0]?.addSheet?.properties ?? {
      sheetId: 0,
      title: STORE_SETTINGS_TAB_NAME,
    };

    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${props.title}'!A1:B1`)}?valueInputOption=RAW`,
      token,
      {
        method: 'PUT',
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: [['key', 'value']],
        }),
      }
    );

    return {
      sheetId: props.sheetId,
      title: props.title,
    };
  } catch (err) {
    if (err instanceof SheetsApiError && err.status === 400) {
      const freshMeta = await fetchSpreadsheetMetadata(token, spreadsheetId);
      const existing = findStoreSettingsTab(freshMeta);
      if (existing) return existing;
    }
    throw err;
  }
}

export async function readStoreSettingsSheet(
  token: string,
  spreadsheetId: string,
  tab: SheetTabInfo
): Promise<PaymentSettings | null> {
  const range = `${quoteSheetName(tab.title)}!A:B`;
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`,
    token
  );

  const rawRows = data.values ?? [];
  if (rawRows.length === 0) return null;

  const map = new Map<string, string>();
  rawRows.forEach((row, index) => {
    const key = String(row?.[0] ?? '').trim();
    const val = String(row?.[1] ?? '');
    if (!key) return;
    if (
      index === 0 &&
      key.toLowerCase() === 'key' &&
      val.trim().toLowerCase() === 'value'
    ) {
      return;
    }
    map.set(key, val);
  });

  const hasKnownKey =
    map.has('storeName') ||
    map.has('storeTagline') ||
    map.has('storeWhatsapp') ||
    map.has('bankInfo') ||
    map.has('preferStaticQris') ||
    map.has('qrisPayload') ||
    map.has('qrisImageDataUrl') ||
    map.has('qrisImageDataUrl_0');

  if (!hasKnownKey) return null;

  let rawQrisImage = map.get('qrisImageDataUrl') ?? '';
  if (!rawQrisImage && map.has('qrisImageDataUrl_0')) {
    const chunks: string[] = [];
    for (let idx = 0; idx < 25; idx++) {
      const chunk = map.get(`qrisImageDataUrl_${idx}`);
      if (chunk === undefined) break;
      chunks.push(chunk);
    }
    rawQrisImage = chunks.join('');
  }

  const preferRaw = (map.get('preferStaticQris') ?? '').trim().toLowerCase();
  const preferStaticQris =
    preferRaw === ''
      ? DEFAULT_PAYMENT_SETTINGS.preferStaticQris ?? true
      : !['false', '0', 'no', 'tidak'].includes(preferRaw);

  return {
    storeName: map.has('storeName')
      ? map.get('storeName')!.trim() || DEFAULT_PAYMENT_SETTINGS.storeName
      : DEFAULT_PAYMENT_SETTINGS.storeName,
    storeTagline: map.has('storeTagline')
      ? map.get('storeTagline')!
      : DEFAULT_PAYMENT_SETTINGS.storeTagline,
    storeWhatsapp: map.has('storeWhatsapp')
      ? map.get('storeWhatsapp')!.trim()
      : DEFAULT_PAYMENT_SETTINGS.storeWhatsapp,
    bankInfo: map.has('bankInfo')
      ? map.get('bankInfo')!
      : DEFAULT_PAYMENT_SETTINGS.bankInfo,
    qrisImageDataUrl: sanitizeSafeImageSrc(rawQrisImage),
    qrisPayload: (map.get('qrisPayload') ?? '').trim(),
    preferStaticQris,
  };
}

export async function saveStoreSettingsSheet(
  token: string,
  spreadsheetId: string,
  tabTitle: string,
  settings: PaymentSettings
): Promise<void> {
  const safeQrisImage = sanitizeSafeImageSrc(settings.qrisImageDataUrl);
  const rows: string[][] = [
    ['key', 'value'],
    [
      'storeName',
      (settings.storeName ?? '').trim() || DEFAULT_PAYMENT_SETTINGS.storeName,
    ],
    ['storeTagline', settings.storeTagline ?? ''],
    ['storeWhatsapp', (settings.storeWhatsapp ?? '').trim()],
    ['bankInfo', settings.bankInfo ?? ''],
    [
      'preferStaticQris',
      settings.preferStaticQris === false ? 'false' : 'true',
    ],
    ['qrisPayload', (settings.qrisPayload ?? '').trim()],
  ];

  const CHUNK_SIZE = 40_000;
  const MAX_QRIS_CHARS = 500_000;
  if (!safeQrisImage) {
    rows.push(['qrisImageDataUrl', '']);
  } else if (safeQrisImage.length <= CHUNK_SIZE) {
    rows.push(['qrisImageDataUrl', safeQrisImage]);
  } else if (safeQrisImage.length <= MAX_QRIS_CHARS) {
    for (
      let i = 0, chunkIdx = 0;
      i < safeQrisImage.length;
      i += CHUNK_SIZE, chunkIdx++
    ) {
      rows.push([
        `qrisImageDataUrl_${chunkIdx}`,
        safeQrisImage.slice(i, i + CHUNK_SIZE),
      ]);
    }
  } else {
    rows.push(['qrisImageDataUrl', '']);
  }

  rows.push(['updatedAt', new Date().toISOString()]);

  const quoted = quoteSheetName(tabTitle);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${quoted}!A:B`)}:clear`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${quoted}!A1:B${rows.length}`
    )}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );
}

