import {
  AdminRecord,
  AdminRecordDraft,
  AdminRecordStatus,
  AdminSheetData,
  BookkeepingBundle,
  BookkeepingConnection,
  BookkeepingTabsConfig,
  FinanceDraft,
  FinanceEntry,
  FinanceSheetData,
  FinanceType,
  SheetTabInfo,
  StockDraft,
  StockItem,
  StockMovement,
  StockMovementDraft,
  StockMovementSheetData,
  StockMovementType,
  StockSheetData,
} from '../types/order';
import { getTodayIso } from '../utils/orderUtils';
import { SheetsApiError, fetchSpreadsheetMetadata } from './googleSheets';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const DEFAULT_BOOKKEEPING_TABS: BookkeepingTabsConfig = {
  finance: 'keuangan',
  stock: 'stok',
  stockLog: 'mutasi_stok',
  admin: 'administrasi',
};

export const FINANCE_HEADERS = [
  'id',
  'tanggal',
  'tipe',
  'kategori',
  'deskripsi',
  'nominal',
  'metode',
  'akun_kas',
  'ref_order_id',
  'catatan',
];

export const STOCK_HEADERS = [
  'id',
  'kode',
  'nama_item',
  'kategori',
  'satuan',
  'stok_saat_ini',
  'stok_minimum',
  'harga_beli_satuan',
  'supplier',
  'update_terakhir',
];

export const STOCK_LOG_HEADERS = [
  'id',
  'tanggal',
  'stok_id',
  'nama_item',
  'tipe',
  'qty',
  'stok_sesudah',
  'total_biaya',
  'keterangan',
];

export const ADMIN_HEADERS = [
  'id',
  'tanggal',
  'jenis',
  'judul',
  'pihak_terkait',
  'nominal',
  'jatuh_tempo',
  'status',
  'catatan',
];

async function sheetsReq<T>(
  url: string,
  token: string,
  init?: RequestInit
): Promise<T> {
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
      // ignore json parse failure
    }
    throw new SheetsApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

function quoteSheetName(sheetName: string): string {
  return `'${sheetName.replace(/'/g, "''")}'`;
}

function normalizeDateCell(raw: unknown): string {
  const val = String(raw ?? '').trim();
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  const dmy = val.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const ymd = val.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  return val.slice(0, 10);
}

function parseNum(raw: unknown, allowDecimal = false): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const str = String(raw ?? '').trim();
  if (!str) return 0;
  if (allowDecimal) {
    const cleaned = str.replace(/[^\d.,-]/g, '').replace(',', '.');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  const cleanDigits = str.replace(/[^\d-]/g, '');
  const n = Number(cleanDigits);
  return Number.isFinite(n) ? n : 0;
}

export function detectBookkeepingTabsInSheets(
  availableSheets: SheetTabInfo[]
): Partial<BookkeepingTabsConfig> {
  const findByTitle = (candidates: string[]) => {
    for (const c of candidates) {
      const match = availableSheets.find(
        (s) => s.title.trim().toLowerCase() === c
      );
      if (match) return match.title;
    }
    return undefined;
  };

  return {
    finance: findByTitle(['keuangan', 'kas', 'finance', 'arus_kas']),
    stock: findByTitle(['stok', 'stock', 'inventaris', 'bahan_baku']),
    stockLog: findByTitle(['mutasi_stok', 'riwayat_stok', 'stock_log']),
    admin: findByTitle(['administrasi', 'admin', 'dokumen']),
  };
}

export function hasAnyBookkeepingTab(availableSheets: SheetTabInfo[]): boolean {
  const detected = detectBookkeepingTabsInSheets(availableSheets);
  return Boolean(
    detected.finance || detected.stock || detected.stockLog || detected.admin
  );
}

export async function createSeparateBookkeepingSpreadsheet(
  token: string,
  title: string
): Promise<BookkeepingConnection> {
  const tabs = DEFAULT_BOOKKEEPING_TABS;
  const created = await sheetsReq<{
    spreadsheetId: string;
    properties: { title: string };
    sheets: Array<{ properties: { sheetId: number; title: string } }>;
  }>(SHEETS_API_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: title.trim() || 'SippinSlow Pembukuan & Stok' },
      sheets: [
        {
          properties: {
            title: tabs.finance,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: tabs.stock,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: tabs.stockLog,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: tabs.admin,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const availableSheets: SheetTabInfo[] = (created.sheets ?? []).map((s) => ({
    sheetId: s.properties.sheetId,
    title: s.properties.title,
  }));

  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      created.spreadsheetId
    )}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `${quoteSheetName(tabs.finance)}!A1:J1`,
            values: [FINANCE_HEADERS],
          },
          {
            range: `${quoteSheetName(tabs.stock)}!A1:J1`,
            values: [STOCK_HEADERS],
          },
          {
            range: `${quoteSheetName(tabs.stockLog)}!A1:I1`,
            values: [STOCK_LOG_HEADERS],
          },
          {
            range: `${quoteSheetName(tabs.admin)}!A1:I1`,
            values: [ADMIN_HEADERS],
          },
        ],
      }),
    }
  );

  return {
    mode: 'separate_spreadsheet',
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties.title,
    availableSheets,
    tabs: { ...tabs },
  };
}

export async function ensureBookkeepingTabsInSpreadsheet(
  token: string,
  spreadsheetId: string,
  spreadsheetTitle: string,
  currentTabs: SheetTabInfo[],
  mode: 'same_sheet' | 'separate_spreadsheet' = 'same_sheet',
  preferredTabs: BookkeepingTabsConfig = DEFAULT_BOOKKEEPING_TABS
): Promise<BookkeepingConnection> {
  const existingTitles = new Map(
    currentTabs.map((t) => [t.title.trim().toLowerCase(), t])
  );

  const requiredDefs: Array<{ title: string; headers: string[]; endCol: string }> =
    [
      { title: preferredTabs.finance, headers: FINANCE_HEADERS, endCol: 'J' },
      { title: preferredTabs.stock, headers: STOCK_HEADERS, endCol: 'J' },
      {
        title: preferredTabs.stockLog,
        headers: STOCK_LOG_HEADERS,
        endCol: 'I',
      },
      { title: preferredTabs.admin, headers: ADMIN_HEADERS, endCol: 'I' },
    ];

  const missingDefs = requiredDefs.filter(
    (d) => !existingTitles.has(d.title.trim().toLowerCase())
  );

  let updatedSheets = [...currentTabs];

  if (missingDefs.length > 0) {
    const res = await sheetsReq<{
      replies: Array<{
        addSheet?: { properties: { sheetId: number; title: string } };
      }>;
    }>(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingDefs.map((d) => ({
            addSheet: {
              properties: {
                title: d.title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );

    const addedTabs: SheetTabInfo[] = (res.replies ?? [])
      .map((r) => r.addSheet?.properties)
      .filter((p): p is { sheetId: number; title: string } => Boolean(p))
      .map((p) => ({ sheetId: p.sheetId, title: p.title }));

    updatedSheets = [...updatedSheets, ...addedTabs];

    await sheetsReq(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: missingDefs.map((d) => ({
            range: `${quoteSheetName(d.title)}!A1:${d.endCol}1`,
            values: [d.headers],
          })),
        }),
      }
    );
  }

  return {
    mode,
    spreadsheetId,
    spreadsheetTitle,
    availableSheets: updatedSheets,
    tabs: { ...preferredTabs },
  };
}

async function readRangeValues(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  endCol: string
): Promise<string[][]> {
  const range = `${quoteSheetName(sheetName)}!A:${endCol}`;
  const data = await sheetsReq<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`,
    token
  );
  return data.values ?? [];
}

function parseFinanceRows(
  rows: string[][],
  sheetName: string,
  sheetId: number
): FinanceSheetData {
  const entries: FinanceEntry[] = [];
  const startIdx =
    rows[0]?.[0]?.trim().toLowerCase() === 'id' ||
    rows[0]?.[2]?.trim().toLowerCase() === 'tipe'
      ? 1
      : 0;

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const deskripsi = String(r[4] ?? '').trim();
    const nominal = Math.max(0, parseNum(r[5], false));
    if (!deskripsi && nominal === 0) continue;

    const rawTipe = String(r[2] ?? '').trim().toUpperCase();
    const tipe: FinanceType = rawTipe === 'OUT' || rawTipe === 'KELUAR' ? 'OUT' : 'IN';

    entries.push({
      rowNumber: i + 1,
      id: parseNum(r[0], false) || i,
      tanggal: normalizeDateCell(r[1]) || getTodayIso(),
      tipe,
      kategori: String(r[3] ?? '').trim() || (tipe === 'IN' ? 'Penjualan' : 'Operasional'),
      deskripsi,
      nominal,
      metode: String(r[6] ?? '').trim() || 'Transfer Bank',
      akun_kas: String(r[7] ?? '').trim() || 'Bank Jago',
      ref_order_id: String(r[8] ?? '').trim(),
      catatan: String(r[9] ?? '').trim(),
    });
  }

  entries.sort((a, b) => {
    const d = b.tanggal.localeCompare(a.tanggal);
    return d !== 0 ? d : b.id - a.id;
  });

  return { sheetName, sheetId, entries };
}

function parseStockRows(
  rows: string[][],
  sheetName: string,
  sheetId: number
): StockSheetData {
  const items: StockItem[] = [];
  const startIdx =
    rows[0]?.[0]?.trim().toLowerCase() === 'id' ||
    rows[0]?.[2]?.trim().toLowerCase() === 'nama_item'
      ? 1
      : 0;

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const nama_item = String(r[2] ?? '').trim();
    if (!nama_item) continue;

    items.push({
      rowNumber: i + 1,
      id: parseNum(r[0], false) || i,
      kode: String(r[1] ?? '').trim(),
      nama_item,
      kategori: String(r[3] ?? '').trim() || 'Bahan Baku',
      satuan: String(r[4] ?? '').trim() || 'pcs',
      stok_saat_ini: Math.max(0, parseNum(r[5], true)),
      stok_minimum: Math.max(0, parseNum(r[6], true)),
      harga_beli_satuan: Math.max(0, parseNum(r[7], false)),
      supplier: String(r[8] ?? '').trim(),
      update_terakhir: normalizeDateCell(r[9]),
    });
  }

  return { sheetName, sheetId, items };
}

function parseStockLogRows(
  rows: string[][],
  sheetName: string,
  sheetId: number
): StockMovementSheetData {
  const movements: StockMovement[] = [];
  const startIdx =
    rows[0]?.[0]?.trim().toLowerCase() === 'id' ||
    rows[0]?.[4]?.trim().toLowerCase() === 'tipe'
      ? 1
      : 0;

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const nama_item = String(r[3] ?? '').trim();
    if (!nama_item) continue;

    const rawTipe = String(r[4] ?? '').trim().toUpperCase();
    const tipe: StockMovementType =
      rawTipe === 'KELUAR' ? 'KELUAR' : rawTipe === 'OPNAME' ? 'OPNAME' : 'MASUK';

    movements.push({
      rowNumber: i + 1,
      id: parseNum(r[0], false) || i,
      tanggal: normalizeDateCell(r[1]) || getTodayIso(),
      stok_id: parseNum(r[2], false),
      nama_item,
      tipe,
      qty: parseNum(r[5], true),
      stok_sesudah: Math.max(0, parseNum(r[6], true)),
      total_biaya: Math.max(0, parseNum(r[7], false)),
      keterangan: String(r[8] ?? '').trim(),
    });
  }

  movements.sort((a, b) => {
    const d = b.tanggal.localeCompare(a.tanggal);
    return d !== 0 ? d : b.id - a.id;
  });

  return { sheetName, sheetId, movements };
}

function parseAdminRows(
  rows: string[][],
  sheetName: string,
  sheetId: number
): AdminSheetData {
  const records: AdminRecord[] = [];
  const startIdx =
    rows[0]?.[0]?.trim().toLowerCase() === 'id' ||
    rows[0]?.[3]?.trim().toLowerCase() === 'judul'
      ? 1
      : 0;

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const judul = String(r[3] ?? '').trim();
    if (!judul) continue;

    const rawStatus = String(r[7] ?? '').trim().toLowerCase();
    let status: AdminRecordStatus = 'Belum Selesai';
    if (rawStatus === 'selesai' || rawStatus === 'done' || rawStatus === 'lunas') {
      status = 'Selesai';
    } else if (rawStatus === 'proses' || rawStatus === 'progress') {
      status = 'Proses';
    }

    records.push({
      rowNumber: i + 1,
      id: parseNum(r[0], false) || i,
      tanggal: normalizeDateCell(r[1]) || getTodayIso(),
      jenis: String(r[2] ?? '').trim() || 'Tugas / Checklist',
      judul,
      pihak_terkait: String(r[4] ?? '').trim(),
      nominal: Math.max(0, parseNum(r[5], false)),
      jatuh_tempo: normalizeDateCell(r[6]),
      status,
      catatan: String(r[8] ?? '').trim(),
    });
  }

  records.sort((a, b) => {
    if (a.status === 'Selesai' && b.status !== 'Selesai') return 1;
    if (a.status !== 'Selesai' && b.status === 'Selesai') return -1;
    return b.id - a.id;
  });

  return { sheetName, sheetId, records };
}

export async function readBookkeepingBundle(
  token: string,
  conn: BookkeepingConnection
): Promise<{
  bundle: BookkeepingBundle;
  refreshedConnection: BookkeepingConnection;
}> {
  const meta = await fetchSpreadsheetMetadata(token, conn.spreadsheetId);
  const availableSheets = meta.availableSheets;

  const findTab = (name: string) =>
    availableSheets.find(
      (s) => s.title.trim().toLowerCase() === name.trim().toLowerCase()
    ) ?? null;

  const financeTab = findTab(conn.tabs.finance);
  const stockTab = findTab(conn.tabs.stock);
  const stockLogTab = findTab(conn.tabs.stockLog);
  const adminTab = findTab(conn.tabs.admin);

  const [financeRows, stockRows, stockLogRows, adminRows] = await Promise.all([
    financeTab
      ? readRangeValues(token, conn.spreadsheetId, financeTab.title, 'J')
      : Promise.resolve(null),
    stockTab
      ? readRangeValues(token, conn.spreadsheetId, stockTab.title, 'J')
      : Promise.resolve(null),
    stockLogTab
      ? readRangeValues(token, conn.spreadsheetId, stockLogTab.title, 'I')
      : Promise.resolve(null),
    adminTab
      ? readRangeValues(token, conn.spreadsheetId, adminTab.title, 'I')
      : Promise.resolve(null),
  ]);

  return {
    bundle: {
      finance:
        financeTab && financeRows
          ? parseFinanceRows(financeRows, financeTab.title, financeTab.sheetId)
          : null,
      stock:
        stockTab && stockRows
          ? parseStockRows(stockRows, stockTab.title, stockTab.sheetId)
          : null,
      stockLog:
        stockLogTab && stockLogRows
          ? parseStockLogRows(
              stockLogRows,
              stockLogTab.title,
              stockLogTab.sheetId
            )
          : null,
      admin:
        adminTab && adminRows
          ? parseAdminRows(adminRows, adminTab.title, adminTab.sheetId)
          : null,
    },
    refreshedConnection: {
      ...conn,
      spreadsheetTitle: meta.spreadsheetTitle,
      availableSheets,
    },
  };
}

export async function appendFinanceRows(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  nextIdStart: number,
  drafts: FinanceDraft[]
): Promise<void> {
  const values = drafts.map((d, idx) => [
    d.id ?? nextIdStart + idx,
    d.tanggal,
    d.tipe,
    d.kategori.trim(),
    d.deskripsi.trim(),
    Math.max(0, Math.round(d.nominal)),
    d.metode.trim(),
    d.akun_kas.trim(),
    d.ref_order_id.trim(),
    d.catatan.trim(),
  ]);

  const range = `${quoteSheetName(sheetName)}!A:J`;
  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ majorDimension: 'ROWS', values }),
    }
  );
}

export async function updateFinanceRow(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  rowNumber: number,
  entryId: number,
  draft: FinanceDraft
): Promise<void> {
  const row = [
    entryId,
    draft.tanggal,
    draft.tipe,
    draft.kategori.trim(),
    draft.deskripsi.trim(),
    Math.max(0, Math.round(draft.nominal)),
    draft.metode.trim(),
    draft.akun_kas.trim(),
    draft.ref_order_id.trim(),
    draft.catatan.trim(),
  ];

  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${quoteSheetName(sheetName)}!A${rowNumber}:J${rowNumber}`
    )}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ majorDimension: 'ROWS', values: [row] }),
    }
  );
}

export async function appendStockRows(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  nextIdStart: number,
  drafts: StockDraft[]
): Promise<void> {
  const today = getTodayIso();
  const values = drafts.map((d, idx) => [
    d.id ?? nextIdStart + idx,
    d.kode.trim().toUpperCase(),
    d.nama_item.trim(),
    d.kategori.trim(),
    d.satuan.trim() || 'pcs',
    Math.max(0, d.stok_saat_ini),
    Math.max(0, d.stok_minimum),
    Math.max(0, Math.round(d.harga_beli_satuan)),
    d.supplier.trim(),
    d.update_terakhir || today,
  ]);

  const range = `${quoteSheetName(sheetName)}!A:J`;
  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ majorDimension: 'ROWS', values }),
    }
  );
}

export async function updateStockRow(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  rowNumber: number,
  itemId: number,
  draft: StockDraft
): Promise<void> {
  const row = [
    itemId,
    draft.kode.trim().toUpperCase(),
    draft.nama_item.trim(),
    draft.kategori.trim(),
    draft.satuan.trim() || 'pcs',
    Math.max(0, draft.stok_saat_ini),
    Math.max(0, draft.stok_minimum),
    Math.max(0, Math.round(draft.harga_beli_satuan)),
    draft.supplier.trim(),
    draft.update_terakhir || getTodayIso(),
  ];

  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${quoteSheetName(sheetName)}!A${rowNumber}:J${rowNumber}`
    )}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ majorDimension: 'ROWS', values: [row] }),
    }
  );
}

export async function updateStockQtyAndDate(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  rowNumber: number,
  nextQty: number,
  dateIso: string
): Promise<void> {
  const quoted = quoteSheetName(sheetName);
  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `${quoted}!F${rowNumber}`,
            values: [[Math.max(0, nextQty)]],
          },
          {
            range: `${quoted}!J${rowNumber}`,
            values: [[dateIso]],
          },
        ],
      }),
    }
  );
}

export async function appendStockLogRows(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  nextIdStart: number,
  drafts: StockMovementDraft[]
): Promise<void> {
  const values = drafts.map((d, idx) => [
    nextIdStart + idx,
    d.tanggal,
    d.stok_id,
    d.nama_item,
    d.tipe,
    d.qty,
    Math.max(0, d.stok_sesudah),
    Math.max(0, Math.round(d.total_biaya)),
    d.keterangan.trim(),
  ]);

  const range = `${quoteSheetName(sheetName)}!A:I`;
  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ majorDimension: 'ROWS', values }),
    }
  );
}

export async function appendAdminRows(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  nextIdStart: number,
  drafts: AdminRecordDraft[]
): Promise<void> {
  const values = drafts.map((d, idx) => [
    d.id ?? nextIdStart + idx,
    d.tanggal,
    d.jenis.trim(),
    d.judul.trim(),
    d.pihak_terkait.trim(),
    Math.max(0, Math.round(d.nominal)),
    d.jatuh_tempo.trim(),
    d.status,
    d.catatan.trim(),
  ]);

  const range = `${quoteSheetName(sheetName)}!A:I`;
  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ majorDimension: 'ROWS', values }),
    }
  );
}

export async function updateAdminRow(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  rowNumber: number,
  recordId: number,
  draft: AdminRecordDraft
): Promise<void> {
  const row = [
    recordId,
    draft.tanggal,
    draft.jenis.trim(),
    draft.judul.trim(),
    draft.pihak_terkait.trim(),
    Math.max(0, Math.round(draft.nominal)),
    draft.jatuh_tempo.trim(),
    draft.status,
    draft.catatan.trim(),
  ];

  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${quoteSheetName(sheetName)}!A${rowNumber}:I${rowNumber}`
    )}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ majorDimension: 'ROWS', values: [row] }),
    }
  );
}

export async function setAdminRecordStatus(
  token: string,
  spreadsheetId: string,
  sheetName: string,
  rowNumber: number,
  status: AdminRecordStatus
): Promise<void> {
  await sheetsReq(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${quoteSheetName(sheetName)}!H${rowNumber}`
    )}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ majorDimension: 'ROWS', values: [[status]] }),
    }
  );
}

export async function deleteBookkeepingRow(
  token: string,
  spreadsheetId: string,
  sheetId: number,
  rowNumber: number
): Promise<void> {
  await sheetsReq(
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

export const STARTER_SIPPINSLOW_STOCK: StockDraft[] = [
  {
    kode: 'KMS-250',
    nama_item: 'Botol Plastik 250ML + Tutup',
    kategori: 'Kemasan',
    satuan: 'pcs',
    stok_saat_ini: 100,
    stok_minimum: 30,
    harga_beli_satuan: 1200,
    supplier: 'Toko Kemasan',
  },
  {
    kode: 'KMS-1000',
    nama_item: 'Botol Plastik 1000ML + Tutup',
    kategori: 'Kemasan',
    satuan: 'pcs',
    stok_saat_ini: 40,
    stok_minimum: 15,
    harga_beli_satuan: 3200,
    supplier: 'Toko Kemasan',
  },
  {
    kode: 'KMS-STK',
    nama_item: 'Stiker Label SippinSlow',
    kategori: 'Kemasan',
    satuan: 'pcs',
    stok_saat_ini: 150,
    stok_minimum: 40,
    harga_beli_satuan: 350,
    supplier: 'Percetakan Label',
  },
  {
    kode: 'BHN-TEH1',
    nama_item: 'Daun Teh Roasted (Oolong/Black)',
    kategori: 'Bahan Baku',
    satuan: 'gram',
    stok_saat_ini: 1000,
    stok_minimum: 250,
    harga_beli_satuan: 180,
    supplier: 'Supplier Teh',
  },
  {
    kode: 'BHN-SUSU',
    nama_item: 'Susu UHT Full Cream 1L',
    kategori: 'Bahan Baku',
    satuan: 'kotak',
    stok_saat_ini: 12,
    stok_minimum: 4,
    harga_beli_satuan: 18500,
    supplier: 'Grosir Susu',
  },
  {
    kode: 'BHN-AREN',
    nama_item: 'Gula Aren Cair Premium',
    kategori: 'Bahan Baku',
    satuan: 'ml',
    stok_saat_ini: 2000,
    stok_minimum: 500,
    harga_beli_satuan: 45,
    supplier: 'Supplier Gula Aren',
  },
  {
    kode: 'BHN-CHOC',
    nama_item: 'Bubuk Coklat Premium',
    kategori: 'Bahan Baku',
    satuan: 'gram',
    stok_saat_ini: 1000,
    stok_minimum: 250,
    harga_beli_satuan: 140,
    supplier: 'Toko Bahan Kue',
  },
];
