import {
  CustomerDirectoryEntry,
  DeliveryMethod,
  GroupedOrder,
  OrderDraft,
  OrderRow,
} from '../types/order';

export const DELIVERY_FEE_ITEM = 'DELIVERY FEE @1';

export const DEFAULT_MENU_ITEMS = [
  'ROASTED MILK TEA 250ML',
  'ROASTED MILK TEA 1000ML',
  'RICH CHOCO 250ML',
  'RICH CHOCO 1000ML',
  'AREN LATTE 250ML',
  'AREN LATTE 1000ML',
  'EARL GREY MILK TEA 250ML',
  'EARL GREY MILK TEA 1000ML',
  'BUTTERSCOTCH SEA SALT LATTE 250ML',
  'BUTTERSCOTCH SEA SALT LATTE 1000ML',
  'ES BATU',
];

export function stripDirectionalChars(value: string): string {
  return value.replace(/[\u202A-\u202E\u200E\u200F\uFEFF]/g, '').trim();
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (char === '\n' || char === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function parseIndonesianDate(tanggal: string): {
  dateIso: string;
  timestampMs: number;
} {
  const cleaned = stripDirectionalChars(tanggal);
  const match = cleaned.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/
  );
  if (!match) {
    return { dateIso: '', timestampMs: 0 };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const hour = Number(match[4] ?? 0);
  const minute = Number(match[5] ?? 0);

  const d = new Date(year, month - 1, day, hour, minute);
  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    dateIso: `${year}-${pad(month)}-${pad(day)}`,
    timestampMs: Number.isNaN(d.getTime()) ? 0 : d.getTime(),
  };
}

export function formatCurrentTanggal(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export function getTodayIso(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseSheetValues(rawValues: string[][]): {
  orderRows: OrderRow[];
  groupedOrders: GroupedOrder[];
  hasHeader: boolean;
} {
  if (!rawValues || rawValues.length === 0) {
    return { orderRows: [], groupedOrders: [], hasHeader: false };
  }

  const firstCell = stripDirectionalChars(String(rawValues[0]?.[0] ?? '')).toLowerCase();
  const hasHeader = firstCell === 'id';
  const startIndex = hasHeader ? 1 : 0;

  const orderRows: OrderRow[] = [];
  const orderMap = new Map<number, GroupedOrder>();

  for (let i = startIndex; i < rawValues.length; i++) {
    const cells = rawValues[i] ?? [];
    const idRaw = stripDirectionalChars(String(cells[0] ?? ''));
    const id = Number(idRaw);
    if (!idRaw || Number.isNaN(id)) continue;

    const rowNumber = i + 1; // 1-based row index in Google Sheet
    const tanggal = stripDirectionalChars(String(cells[1] ?? ''));
    const nama_item = stripDirectionalChars(String(cells[2] ?? ''));
    const qtyNum = Number(stripDirectionalChars(String(cells[3] ?? '0'))) || 0;
    const customer = stripDirectionalChars(String(cells[4] ?? ''));
    const notes = stripDirectionalChars(String(cells[5] ?? ''));
    const nomor_whatsapp = stripDirectionalChars(String(cells[6] ?? ''));
    const alamat = stripDirectionalChars(String(cells[7] ?? ''));
    const deliveryRaw = stripDirectionalChars(String(cells[8] ?? ''));
    const isDeletedRaw = stripDirectionalChars(String(cells[9] ?? ''));

    const row: OrderRow = {
      rowNumber,
      id,
      tanggal,
      nama_item,
      qty: qtyNum,
      customer,
      notes,
      nomor_whatsapp,
      alamat,
      delivery: deliveryRaw || 'Ambil sendiri',
      isDeleted: isDeletedRaw,
    };
    orderRows.push(row);

    const existing = orderMap.get(id);
    const isFee = nama_item.toUpperCase() === DELIVERY_FEE_ITEM;
    const isDeleted = isDeletedRaw === '1' || isDeletedRaw.toLowerCase() === 'true';

    if (!existing) {
      const parsedDate = parseIndonesianDate(tanggal);
      orderMap.set(id, {
        id,
        tanggal,
        dateIso: parsedDate.dateIso,
        timestampMs: parsedDate.timestampMs,
        customer,
        notes,
        nomor_whatsapp,
        alamat,
        delivery: deliveryRaw || 'Ambil sendiri',
        isDeleted,
        items: isFee ? [] : nama_item ? [{ nama_item, qty: qtyNum, rowNumber }] : [],
        deliveryFee: isFee ? qtyNum : 0,
        totalDrinksQty: isFee ? 0 : qtyNum,
        rowNumbers: [rowNumber],
      });
    } else {
      existing.rowNumbers.push(rowNumber);
      if (isDeleted) existing.isDeleted = true;
      if (!existing.notes && notes) existing.notes = notes;
      if (!existing.nomor_whatsapp && nomor_whatsapp) {
        existing.nomor_whatsapp = nomor_whatsapp;
      }
      if (!existing.alamat && alamat) existing.alamat = alamat;
      if (isFee) {
        existing.deliveryFee += qtyNum;
      } else if (nama_item) {
        existing.items.push({ nama_item, qty: qtyNum, rowNumber });
        existing.totalDrinksQty += qtyNum;
      }
    }
  }

  const groupedOrders = Array.from(orderMap.values()).sort((a, b) => {
    if (b.id !== a.id) return b.id - a.id;
    return b.timestampMs - a.timestampMs;
  });

  return { orderRows, groupedOrders, hasHeader };
}

export function buildRowsFromDraft(
  orderId: number,
  draft: OrderDraft
): (string | number)[][] {
  const rows: (string | number)[][] = [];
  const cleanPhone = stripDirectionalChars(draft.nomor_whatsapp);
  const cleanNotes = draft.notes.trim();
  const cleanCustomer = draft.customer.trim();
  const cleanAlamat = draft.alamat.trim() || '-';

  for (const item of draft.items) {
    if (!item.nama_item.trim() || item.qty <= 0) continue;
    rows.push([
      orderId,
      draft.tanggal.trim(),
      item.nama_item.trim().toUpperCase(),
      item.qty,
      cleanCustomer,
      cleanNotes,
      cleanPhone,
      cleanAlamat,
      draft.delivery,
      '',
    ]);
  }

  if (draft.delivery === 'Delivery' && draft.deliveryFee > 0) {
    rows.push([
      orderId,
      draft.tanggal.trim(),
      DELIVERY_FEE_ITEM,
      draft.deliveryFee,
      cleanCustomer,
      cleanNotes,
      cleanPhone,
      cleanAlamat,
      draft.delivery,
      '',
    ]);
  }

  return rows;
}

export function buildMenuCatalog(orders: GroupedOrder[]): Array<{
  name: string;
  count: number;
}> {
  const counts = new Map<string, number>();
  for (const name of DEFAULT_MENU_ITEMS) {
    counts.set(name, 0);
  }

  for (const order of orders) {
    if (order.isDeleted) continue;
    for (const item of order.items) {
      const normalized = item.nama_item.trim().toUpperCase();
      if (!normalized || normalized === DELIVERY_FEE_ITEM) continue;
      counts.set(normalized, (counts.get(normalized) ?? 0) + item.qty);
    }
  }

  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      const aDefault = DEFAULT_MENU_ITEMS.includes(a.name);
      const bDefault = DEFAULT_MENU_ITEMS.includes(b.name);
      if (aDefault && !bDefault) return -1;
      if (!aDefault && bDefault) return 1;
      return b.count - a.count;
    });
}

export function buildCustomerDirectory(
  orders: GroupedOrder[]
): CustomerDirectoryEntry[] {
  const map = new Map<string, CustomerDirectoryEntry>();

  // Sort oldest to newest so latest phone/address wins
  const chronological = [...orders].sort((a, b) => a.id - b.id);

  for (const order of chronological) {
    if (order.isDeleted) continue;
    const rawName = order.customer.trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    const existing = map.get(key);
    const cleanAddr = order.alamat === '-' ? '' : order.alamat;
    const delivery: DeliveryMethod =
      order.delivery === 'Delivery' ? 'Delivery' : 'Ambil sendiri';

    if (!existing) {
      map.set(key, {
        name: rawName,
        nomor_whatsapp: order.nomor_whatsapp,
        alamat: cleanAddr,
        delivery,
        orderCount: 1,
        lastOrderDate: order.tanggal,
      });
    } else {
      existing.name = rawName;
      existing.orderCount += 1;
      existing.lastOrderDate = order.tanggal;
      existing.delivery = delivery;
      if (order.nomor_whatsapp) existing.nomor_whatsapp = order.nomor_whatsapp;
      if (cleanAddr) existing.alamat = cleanAddr;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.orderCount - a.orderCount);
}

export function formatWhatsAppUrl(phone: string): string | null {
  const digits = stripDirectionalChars(phone).replace(/[^0-9]/g, '');
  if (digits.length < 8) return null;
  if (digits.startsWith('0')) {
    return `https://wa.me/62${digits.slice(1)}`;
  }
  if (digits.startsWith('62')) {
    return `https://wa.me/${digits}`;
  }
  return `https://wa.me/${digits}`;
}

export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export function formatReceiptText(order: GroupedOrder): string {
  const lines = [
    `*SippinSlow Order #${order.id}*`,
    `Tanggal: ${order.tanggal}`,
    `Customer: ${order.customer}`,
    `Metode: ${order.delivery}`,
    ...(order.alamat && order.alamat !== '-' ? [`Alamat: ${order.alamat}`] : []),
    '',
    '*Pesanan:*',
    ...order.items.map((i) => `- ${i.nama_item} x${i.qty}`),
  ];
  if (order.deliveryFee > 0) {
    lines.push(`- Ongkir: ${formatRupiah(order.deliveryFee)}`);
  }
  if (order.notes && order.notes !== '-') {
    lines.push('', `Catatan: ${order.notes}`);
  }
  return lines.join('\n');
}

export function escapeCsvCell(
  val: string | number | null | undefined
): string {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '';
  }
  const raw = String(val ?? '');
  const isPlainNumber = /^-?\d+(?:\.\d+)?$/.test(raw.trim());
  const neutralized =
    !isPlainNumber && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

