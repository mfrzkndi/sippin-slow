import {
  GroupedOrder,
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

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  storeName: 'SippinSlow',
  storeTagline: 'Crafted Cold Brew & Milk Tea',
  storeWhatsapp: '',
  bankInfo: '',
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
    return {
      ...DEFAULT_PAYMENT_SETTINGS,
      ...(JSON.parse(raw) as Partial<PaymentSettings>),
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
  };
}

export function encodeInvoicePayload(payload: InvoicePayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function decodeInvoicePayload(encoded: string): InvoicePayload | null {
  try {
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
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
  url.searchParams.set('invoice', token);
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

  if (payload.bankInfo.trim() && payload.paymentStatus !== 'LUNAS') {
    lines.push('', '*Informasi Pembayaran:*', payload.bankInfo.trim());
  }

  lines.push('', `Lihat invoice lengkap di link berikut:`, shareUrl);

  return lines.join('\n');
}
