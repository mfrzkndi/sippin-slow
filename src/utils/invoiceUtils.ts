import { deflateSync, inflateSync } from 'fflate';
import {
  GroupedOrder,
  InvoiceItemPayload,
  InvoicePayload,
  MenuPriceMap,
  PaymentSettings,
  PaymentStatus,
} from '../types/order';
import { formatRupiah } from './orderUtils';
import { sanitizeSafeImageSrc } from './qrisUtils';

const STORAGE_PRICES_KEY = 'sippinslow_menu_prices_v1';
const STORAGE_PAYMENT_KEY = 'sippinslow_payment_settings_v1';

export const DEFAULT_MENU_PRICES: MenuPriceMap = {
  'ROASTED MILK TEA 250ML': 18000,
  'ROASTED MILK TEA 1000ML': 65000,
  'ROASTED MILKTEA 250ML': 18000,
  'ROASTED MILK TEA': 18000,
  'RICH CHOCO 250ML': 18000,
  'RICH CHOCO 1000ML': 65000,
  'RICH CHOCO': 18000,
  'AREN LATTE 250ML': 18000,
  'AREN LATTE 1000ML': 65000,
  'EARL GREY MILK TEA 250ML': 18000,
  'EARL GREY MILK TEA 1000ML': 65000,
  'EARL GREY MILK TEA': 18000,
  'BUTTERSCOTCH SEA SALT LATTE 250ML': 20000,
  'BUTTERSCOTCH SEA SALT LATTE 1000ML': 72000,
  'BSS 250ML': 20000,
  'ES BATU': 2000,
};

const INVOICE_MENU_DICT = [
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

const BASE62_ALPHABET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  storeName: 'SippinSlow',
  storeTagline: 'Crafted Cold Brew & Milk Tea',
  storeWhatsapp: '',
  bankInfo: 'Transfer Bank Jago 103951912025 a.n. Rizka Ayu Prastiwi',
  qrisImageDataUrl: '',
  qrisPayload: '',
  preferStaticQris: true,
};

export function loadMenuPrices(): MenuPriceMap {
  try {
    const raw = localStorage.getItem(STORAGE_PRICES_KEY);
    if (!raw) return { ...DEFAULT_MENU_PRICES };
    return { ...DEFAULT_MENU_PRICES, ...(JSON.parse(raw) as MenuPriceMap) };
  } catch {
    return { ...DEFAULT_MENU_PRICES };
  }
}

export function saveMenuPrices(prices: MenuPriceMap): void {
  localStorage.setItem(STORAGE_PRICES_KEY, JSON.stringify(prices));
}

export function loadPaymentSettings(): PaymentSettings {
  try {
    const raw = localStorage.getItem(STORAGE_PAYMENT_KEY);
    if (!raw) return { ...DEFAULT_PAYMENT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PaymentSettings>;
    return {
      ...DEFAULT_PAYMENT_SETTINGS,
      ...parsed,
      qrisImageDataUrl: sanitizeSafeImageSrc(parsed.qrisImageDataUrl),
      bankInfo: parsed.bankInfo?.trim()
        ? parsed.bankInfo
        : DEFAULT_PAYMENT_SETTINGS.bankInfo,
    };
  } catch {
    return { ...DEFAULT_PAYMENT_SETTINGS };
  }
}

export function savePaymentSettings(settings: PaymentSettings): void {
  localStorage.setItem(
    STORAGE_PAYMENT_KEY,
    JSON.stringify({
      ...settings,
      qrisImageDataUrl: sanitizeSafeImageSrc(settings.qrisImageDataUrl),
    })
  );
}

export function getUnitPriceForItem(
  itemName: string,
  prices: MenuPriceMap
): number {
  const normalized = itemName.trim().toUpperCase();
  if (prices[normalized] !== undefined) return prices[normalized];
  if (normalized.includes('1000ML')) return 65000;
  if (normalized.includes('250ML')) return 18000;
  if (normalized.includes('ES BATU')) return 2000;
  return 0;
}

export function buildInvoicePayloadFromOrder(
  order: GroupedOrder,
  prices: MenuPriceMap,
  paymentSettings: PaymentSettings,
  options?: {
    showPrices?: boolean;
    paymentStatus?: PaymentStatus;
    overrideItemPrices?: Record<string, number>;
    includeQris?: boolean;
  }
): InvoicePayload {
  const showPrices = options?.showPrices ?? true;
  const paymentStatus = options?.paymentStatus ?? 'BELUM_LUNAS';
  const includeQris =
    options?.includeQris ?? !paymentSettings.preferStaticQris;

  return {
    v: 1,
    id: order.id,
    tanggal: order.tanggal,
    customer: order.customer,
    nomor_whatsapp: order.nomor_whatsapp,
    alamat: order.alamat,
    delivery: order.delivery,
    notes: order.notes,
    items: order.items.map((item) => {
      const key = item.nama_item.trim().toUpperCase();
      const unitPrice =
        options?.overrideItemPrices?.[key] ?? getUnitPriceForItem(key, prices);
      return {
        name: item.nama_item,
        qty: item.qty,
        unitPrice,
      };
    }),
    deliveryFee: order.deliveryFee,
    showPrices,
    paymentStatus,
    storeName: paymentSettings.storeName || 'SippinSlow',
    storeTagline:
      paymentSettings.storeTagline || 'Crafted Cold Brew & Milk Tea',
    storeWhatsapp: paymentSettings.storeWhatsapp || '',
    bankInfo: paymentSettings.bankInfo || '',
    qrisPayload: includeQris
      ? paymentSettings.qrisPayload || undefined
      : undefined,
  };
}

function bytesToBase62(bytes: Uint8Array): string {
  let num = 1n;
  for (let i = 0; i < bytes.length; i++) {
    num = (num << 8n) | BigInt(bytes[i]);
  }
  let out = '';
  while (num > 0n) {
    const rem = Number(num % 62n);
    out = BASE62_ALPHABET[rem] + out;
    num = num / 62n;
  }
  return out;
}

function base62ToBytes(str: string): Uint8Array {
  let num = 0n;
  for (let i = 0; i < str.length; i++) {
    const idx = BASE62_ALPHABET.indexOf(str[i]);
    if (idx === -1) throw new Error('Invalid base62 character');
    num = num * 62n + BigInt(idx);
  }
  const rawBytes: number[] = [];
  while (num > 0n) {
    rawBytes.push(Number(num & 0xffn));
    num = num >> 8n;
  }
  rawBytes.reverse();
  if (rawBytes.length === 0 || rawBytes[0] !== 1) {
    throw new Error('Invalid sentinel byte');
  }
  return new Uint8Array(rawBytes.slice(1));
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const BASE_2024_UTC_MS = Date.UTC(2024, 0, 1, 0, 0, 0);

function writeVarint(out: number[], value: number): void {
  let n = Math.max(0, Math.floor(value));
  while (n >= 0x80) {
    out.push((n % 128) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

function readVarint(bytes: Uint8Array, pos: { i: number }): number {
  let result = 0;
  let multiplier = 1;
  while (true) {
    if (pos.i >= bytes.length) throw new Error('Unexpected EOF reading varint');
    const b = bytes[pos.i++];
    result += (b & 0x7f) * multiplier;
    if ((b & 0x80) === 0) break;
    multiplier *= 128;
  }
  return result;
}

function writeStr(out: number[], value: string): void {
  const encoded = textEncoder.encode(value);
  writeVarint(out, encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    out.push(encoded[i]);
  }
}

function readStr(bytes: Uint8Array, pos: { i: number }): string {
  const len = readVarint(bytes, pos);
  if (pos.i + len > bytes.length) throw new Error('Unexpected EOF reading str');
  const slice = bytes.subarray(pos.i, pos.i + len);
  pos.i += len;
  return textDecoder.decode(slice);
}

function writeScaledPrice(out: number[], price: number): void {
  const clean = Math.max(0, Math.round(price));
  if (clean % 1000 === 0) {
    writeVarint(out, (clean / 1000) * 2);
  } else {
    writeVarint(out, clean * 2 + 1);
  }
}

function readScaledPrice(bytes: Uint8Array, pos: { i: number }): number {
  const v = readVarint(bytes, pos);
  return v % 2 === 0 ? (v / 2) * 1000 : (v - 1) / 2;
}

function tryEncodeCompactTimestamp(tanggal: string): number | null {
  const m = tanggal.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  if (year < 2024 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const diffMs = Date.UTC(year, month - 1, day, hour, minute, 0) - BASE_2024_UTC_MS;
  if (diffMs < 0 || diffMs % 60000 !== 0) return null;
  return diffMs / 60000;
}

function decodeCompactTimestamp(minutes: number): string {
  const d = new Date(BASE_2024_UTC_MS + minutes * 60000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function expandTanggal(compact: string): string {
  const m = compact.match(/^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (!m) return compact;
  return `${m[1]}/${m[2]}/20${m[3]} ${m[4]}:${m[5]}`;
}

export function encodeInvoicePayload(payload: InvoicePayload): string {
  const customStoreName =
    payload.storeName !== DEFAULT_PAYMENT_SETTINGS.storeName
      ? payload.storeName
      : '';
  const customTagline =
    payload.storeTagline !== DEFAULT_PAYMENT_SETTINGS.storeTagline
      ? payload.storeTagline
      : '';
  const customBankInfo =
    payload.bankInfo !== DEFAULT_PAYMENT_SETTINGS.bankInfo
      ? payload.bankInfo
      : '';
  const qrisPayload = payload.qrisPayload?.trim() || '';
  const cleanNotes = payload.notes === '-' ? '' : payload.notes.trim();
  const cleanAlamat = payload.alamat === '-' ? '' : payload.alamat.trim();

  const isDelivery = payload.delivery === 'Delivery';
  const isCustomDelivery =
    payload.delivery !== 'Delivery' && payload.delivery !== 'Ambil sendiri';
  const hasStoreOverrides = Boolean(
    customStoreName || customTagline || payload.storeWhatsapp || customBankInfo
  );
  const compactMinutes = tryEncodeCompactTimestamp(payload.tanggal);

  const flags =
    (payload.showPrices ? 1 : 0) |
    (payload.paymentStatus === 'LUNAS' ? 2 : 0) |
    (isDelivery ? 4 : 0) |
    (isCustomDelivery ? 8 : 0) |
    (cleanNotes ? 16 : 0) |
    (hasStoreOverrides ? 32 : 0) |
    (qrisPayload ? 64 : 0) |
    (compactMinutes !== null ? 128 : 0);

  const out: number[] = [flags];
  writeVarint(out, payload.id);

  if (compactMinutes !== null) {
    writeVarint(out, compactMinutes);
  } else {
    writeStr(out, payload.tanggal);
  }

  writeStr(out, payload.customer);
  writeStr(out, payload.nomor_whatsapp);
  writeStr(out, cleanAlamat);
  writeScaledPrice(out, payload.deliveryFee);

  if (isCustomDelivery) {
    writeStr(out, payload.delivery);
  }
  if (cleanNotes) {
    writeStr(out, cleanNotes);
  }

  writeVarint(out, payload.items.length);
  for (const item of payload.items) {
    const dictIdx = INVOICE_MENU_DICT.indexOf(item.name.trim().toUpperCase());
    if (dictIdx >= 0) {
      writeVarint(out, dictIdx * 2);
    } else {
      const nameBytes = textEncoder.encode(item.name);
      writeVarint(out, nameBytes.length * 2 + 1);
      for (let i = 0; i < nameBytes.length; i++) {
        out.push(nameBytes[i]);
      }
    }
    writeVarint(out, item.qty);
    writeScaledPrice(out, item.unitPrice);
  }

  if (hasStoreOverrides) {
    writeStr(out, customStoreName);
    writeStr(out, customTagline);
    writeStr(out, payload.storeWhatsapp);
    writeStr(out, customBankInfo);
  }

  if (qrisPayload) {
    writeStr(out, qrisPayload);
  }

  const rawBytes = new Uint8Array(out);
  const compressed = deflateSync(rawBytes, { level: 9 });
  const useCompressed = compressed.length < rawBytes.length;
  const chosen = useCompressed ? compressed : rawBytes;
  const envelope = new Uint8Array(chosen.length + 1);
  envelope[0] = useCompressed ? 1 : 0;
  envelope.set(chosen, 1);

  // Prefix '3' indicates compact binary (+ deflate when smaller) Base62 format.
  return '3' + bytesToBase62(envelope);
}

export function decodeInvoicePayload(encoded: string): InvoicePayload | null {
  try {
    const trimmed = encoded.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('3')) {
      const envelope = base62ToBytes(trimmed.slice(1));
      if (envelope.length < 2) return null;
      const isCompressed = envelope[0] === 1;
      const bytes = isCompressed
        ? inflateSync(envelope.subarray(1))
        : envelope.subarray(1);

      const pos = { i: 0 };
      const flags = bytes[pos.i++];
      const showPrices = (flags & 1) === 1;
      const paymentStatus: PaymentStatus =
        (flags & 2) === 2 ? 'LUNAS' : 'BELUM_LUNAS';
      const isDelivery = (flags & 4) === 4;
      const isCustomDelivery = (flags & 8) === 8;
      const hasNotes = (flags & 16) === 16;
      const hasStoreOverrides = (flags & 32) === 32;
      const hasQrisPayload = (flags & 64) === 64;
      const hasCompactDate = (flags & 128) === 128;

      const id = readVarint(bytes, pos);
      if (!Number.isFinite(id) || id <= 0) return null;

      const tanggal = hasCompactDate
        ? decodeCompactTimestamp(readVarint(bytes, pos))
        : readStr(bytes, pos);
      const customer = readStr(bytes, pos);
      const nomor_whatsapp = readStr(bytes, pos);
      const alamat = readStr(bytes, pos) || '-';
      const deliveryFee = readScaledPrice(bytes, pos);
      const delivery = isCustomDelivery
        ? readStr(bytes, pos)
        : isDelivery
          ? 'Delivery'
          : 'Ambil sendiri';
      const notes = hasNotes ? readStr(bytes, pos) : '';

      const itemCount = readVarint(bytes, pos);
      const items: InvoiceItemPayload[] = [];
      for (let idx = 0; idx < itemCount; idx++) {
        const nameTag = readVarint(bytes, pos);
        let name = '';
        if (nameTag % 2 === 0) {
          const dictIdx = nameTag / 2;
          name = INVOICE_MENU_DICT[dictIdx] ?? '';
        } else {
          const nameLen = (nameTag - 1) / 2;
          if (pos.i + nameLen > bytes.length) {
            throw new Error('Unexpected EOF reading item name');
          }
          name = textDecoder.decode(bytes.subarray(pos.i, pos.i + nameLen));
          pos.i += nameLen;
        }
        const qty = readVarint(bytes, pos);
        const unitPrice = readScaledPrice(bytes, pos);
        items.push({ name, qty, unitPrice });
      }

      if (items.length === 0) return null;

      let storeName = DEFAULT_PAYMENT_SETTINGS.storeName;
      let storeTagline = DEFAULT_PAYMENT_SETTINGS.storeTagline;
      let storeWhatsapp = '';
      let bankInfo = DEFAULT_PAYMENT_SETTINGS.bankInfo;

      if (hasStoreOverrides) {
        storeName = readStr(bytes, pos) || DEFAULT_PAYMENT_SETTINGS.storeName;
        storeTagline =
          readStr(bytes, pos) || DEFAULT_PAYMENT_SETTINGS.storeTagline;
        storeWhatsapp = readStr(bytes, pos);
        bankInfo = readStr(bytes, pos) || DEFAULT_PAYMENT_SETTINGS.bankInfo;
      }

      const qrisPayload = hasQrisPayload
        ? readStr(bytes, pos).trim() || undefined
        : undefined;

      return {
        v: 1,
        id,
        tanggal,
        customer,
        nomor_whatsapp,
        alamat,
        delivery,
        notes,
        items,
        deliveryFee,
        showPrices,
        paymentStatus,
        storeName,
        storeTagline,
        storeWhatsapp,
        bankInfo,
        qrisPayload,
      };
    }

    if (trimmed.startsWith('2')) {
      const bytes = base62ToBytes(trimmed.slice(1));
      const json = textDecoder.decode(bytes);
      const tuple = JSON.parse(json) as unknown[];
      if (!Array.isArray(tuple) || tuple.length < 10) return null;

      const id = Math.floor(Number(tuple[0]));
      if (!Number.isFinite(id) || id <= 0) return null;
      const tanggal = expandTanggal(String(tuple[1] ?? ''));
      const customer = String(tuple[2] ?? '');
      const nomor_whatsapp = String(tuple[3] ?? '');
      const alamat = String(tuple[4] ?? '') || '-';
      const deliveryRaw = tuple[5];
      const delivery =
        deliveryRaw === 1
          ? 'Delivery'
          : deliveryRaw === 0
            ? 'Ambil sendiri'
            : String(deliveryRaw ?? 'Ambil sendiri');
      const notes = String(tuple[6] ?? '');
      const rawFee = Number(tuple[7]);
      const deliveryFee =
        Number.isFinite(rawFee) && rawFee > 0 ? rawFee : 0;
      const flags = Number(tuple[8]) || 0;
      const showPrices = (flags & 1) === 1;
      const paymentStatus: PaymentStatus =
        (flags & 2) === 2 ? 'LUNAS' : 'BELUM_LUNAS';

      const rawItems = Array.isArray(tuple[9]) ? tuple[9] : [];
      const items: InvoiceItemPayload[] = rawItems.map((entry: unknown) => {
        const arr = Array.isArray(entry) ? entry : [];
        const nameToken = arr[0];
        const name =
          typeof nameToken === 'number' && INVOICE_MENU_DICT[nameToken]
            ? INVOICE_MENU_DICT[nameToken]
            : String(nameToken ?? '');
        const rawQty = Number(arr[1]);
        const rawPrice = Number(arr[2]);
        return {
          name,
          qty: Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0,
          unitPrice: Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 0,
        };
      });

      const storeName =
        String(tuple[10] ?? '') || DEFAULT_PAYMENT_SETTINGS.storeName;
      const storeTagline =
        String(tuple[11] ?? '') || DEFAULT_PAYMENT_SETTINGS.storeTagline;
      const storeWhatsapp = String(tuple[12] ?? '');
      const bankInfo =
        tuple.length > 13
          ? String(tuple[13] ?? '') || DEFAULT_PAYMENT_SETTINGS.bankInfo
          : DEFAULT_PAYMENT_SETTINGS.bankInfo;
      const qrisPayload =
        tuple.length > 14 ? String(tuple[14] ?? '').trim() || undefined : undefined;

      if (items.length === 0) return null;

      return {
        v: 1,
        id,
        tanggal,
        customer,
        nomor_whatsapp,
        alamat,
        delivery,
        notes,
        items,
        deliveryFee,
        showPrices,
        paymentStatus,
        storeName,
        storeTagline,
        storeWhatsapp,
        bankInfo,
        qrisPayload,
      };
    }

    // Backward-compatible v1 Base64URL decoder
    const base64 = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as InvoicePayload;
    if (!parsed || parsed.v !== 1 || !parsed.id || !Array.isArray(parsed.items)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildInvoiceShareUrl(payload: InvoicePayload): string {
  const token = encodeInvoicePayload(payload);
  const url = new URL(window.location.href);
  url.pathname = url.pathname.replace(/index\.html$/, '');
  url.search = '';
  url.hash = '';
  url.searchParams.set('i', token);
  return url.toString();
}

export function calculateInvoiceTotals(payload: InvoicePayload): {
  subtotal: number;
  deliveryFee: number;
  grandTotal: number;
} {
  const subtotal = payload.items.reduce(
    (sum, item) => sum + item.qty * item.unitPrice,
    0
  );
  const deliveryFee = payload.deliveryFee || 0;
  return {
    subtotal,
    deliveryFee,
    grandTotal: subtotal + deliveryFee,
  };
}

export function formatInvoiceNumber(id: number): string {
  return `INV-${String(id).padStart(4, '0')}`;
}

export function buildInvoiceCaption(
  payload: InvoicePayload,
  shareUrl: string
): string {
  const invCode = formatInvoiceNumber(payload.id);
  const totals = calculateInvoiceTotals(payload);
  const statusLabel =
    payload.paymentStatus === 'LUNAS' ? 'Lunas' : 'Menunggu Pembayaran';

  const lines: string[] = [
    `Halo Kak *${payload.customer}*, terima kasih sudah order di *${payload.storeName}*!`,
    '',
    `Berikut rincian invoice pesanan kakak (*${invCode}*):`,
    `Tanggal: ${payload.tanggal}`,
    `Metode: ${payload.delivery}`,
  ];

  if (payload.alamat && payload.alamat !== '-') {
    lines.push(`Alamat: ${payload.alamat}`);
  }

  lines.push('', '*Rincian Pesanan:*');
  for (const item of payload.items) {
    if (payload.showPrices && item.unitPrice > 0) {
      lines.push(
        `• ${item.name} x${item.qty} — ${formatRupiah(item.qty * item.unitPrice)}`
      );
    } else {
      lines.push(`• ${item.name} x${item.qty}`);
    }
  }

  if (payload.deliveryFee > 0) {
    lines.push(`• Ongkir: ${formatRupiah(payload.deliveryFee)}`);
  }

  if (payload.showPrices && totals.grandTotal > 0) {
    lines.push('', `*Total Tagihan: ${formatRupiah(totals.grandTotal)}*`);
    lines.push(`Status: ${statusLabel}`);
  }

  if (payload.notes && payload.notes !== '-') {
    lines.push(`Catatan: ${payload.notes}`);
  }

  lines.push('', `Lihat invoice lengkap di link berikut:`, shareUrl);

  if (payload.bankInfo.trim() && payload.paymentStatus !== 'LUNAS') {
    lines.push('', '*PEMBAYARAN*', payload.bankInfo.trim());
  }

  return lines.join('\n');
}
