import {
  GroupedOrder,
  InvoiceItemPayload,
  InvoicePayload,
  MenuPriceMap,
  PaymentSettings,
  PaymentStatus,
} from '../types/order';
import { formatRupiah } from './orderUtils';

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
      bankInfo: parsed.bankInfo?.trim()
        ? parsed.bankInfo
        : DEFAULT_PAYMENT_SETTINGS.bankInfo,
    };
  } catch {
    return { ...DEFAULT_PAYMENT_SETTINGS };
  }
}

export function savePaymentSettings(settings: PaymentSettings): void {
  localStorage.setItem(STORAGE_PAYMENT_KEY, JSON.stringify(settings));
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
  }
): InvoicePayload {
  const showPrices = options?.showPrices ?? true;
  const paymentStatus = options?.paymentStatus ?? 'BELUM_LUNAS';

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
    qrisPayload: paymentSettings.qrisPayload || undefined,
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

function compactTanggal(tanggal: string): string {
  const m = tanggal.trim().match(/^(\d{2})\/(\d{2})\/20(\d{2})\s+(\d{2}):(\d{2})$/);
  if (!m) return tanggal;
  return `${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}`;
}

function expandTanggal(compact: string): string {
  const m = compact.match(/^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (!m) return compact;
  return `${m[1]}/${m[2]}/20${m[3]} ${m[4]}:${m[5]}`;
}

export function encodeInvoicePayload(payload: InvoicePayload): string {
  const flags =
    (payload.showPrices ? 1 : 0) |
    (payload.paymentStatus === 'LUNAS' ? 2 : 0);

  const deliveryCode =
    payload.delivery === 'Delivery'
      ? 1
      : payload.delivery === 'Ambil sendiri'
        ? 0
        : payload.delivery;

  const compactItems = payload.items.map((item) => {
    const dictIdx = INVOICE_MENU_DICT.indexOf(item.name.trim().toUpperCase());
    const nameToken = dictIdx >= 0 ? dictIdx : item.name;
    return item.unitPrice > 0
      ? [nameToken, item.qty, item.unitPrice]
      : [nameToken, item.qty];
  });

  const tuple: unknown[] = [
    payload.id,
    compactTanggal(payload.tanggal),
    payload.customer,
    payload.nomor_whatsapp,
    payload.alamat === '-' ? '' : payload.alamat,
    deliveryCode,
    payload.notes === '-' ? '' : payload.notes,
    payload.deliveryFee,
    flags,
    compactItems,
  ];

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

  if (
    customStoreName ||
    customTagline ||
    payload.storeWhatsapp ||
    customBankInfo ||
    qrisPayload
  ) {
    tuple.push(
      customStoreName,
      customTagline,
      payload.storeWhatsapp,
      customBankInfo
    );
    if (qrisPayload) {
      tuple.push(qrisPayload);
    }
  }

  const json = JSON.stringify(tuple);
  const bytes = new TextEncoder().encode(json);
  // Prefix '2' indicates compact Base62 tuple format (alphanumeric only, WhatsApp-safe).
  return '2' + bytesToBase62(bytes);
}

export function decodeInvoicePayload(encoded: string): InvoicePayload | null {
  try {
    const trimmed = encoded.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('2')) {
      const bytes = base62ToBytes(trimmed.slice(1));
      const json = new TextDecoder().decode(bytes);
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
