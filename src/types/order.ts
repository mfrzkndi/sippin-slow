export type DeliveryMethod = 'Delivery' | 'Ambil sendiri';

export interface OrderRow {
  rowNumber: number; // 1-based row index in Google Sheets (2+ for data rows)
  id: number;
  tanggal: string;
  nama_item: string;
  qty: number;
  customer: string;
  notes: string;
  nomor_whatsapp: string;
  alamat: string;
  delivery: string;
  isDeleted: string;
}

export interface OrderLineItem {
  nama_item: string;
  qty: number;
  rowNumber?: number;
}

export interface GroupedOrder {
  id: number;
  tanggal: string;
  dateIso: string; // YYYY-MM-DD
  timestampMs: number;
  customer: string;
  notes: string;
  nomor_whatsapp: string;
  alamat: string;
  delivery: DeliveryMethod | string;
  isDeleted: boolean;
  items: OrderLineItem[];
  deliveryFee: number;
  totalDrinksQty: number;
  rowNumbers: number[];
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount?: number;
}

export interface SheetConnection {
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetName: string;
  sheetId: number;
  availableSheets: SheetTabInfo[];
}

export interface CustomerDirectoryEntry {
  name: string;
  nomor_whatsapp: string;
  alamat: string;
  delivery: DeliveryMethod;
  orderCount: number;
  lastOrderDate: string;
}

export interface OrderDraft {
  id?: number;
  tanggal: string;
  customer: string;
  nomor_whatsapp: string;
  alamat: string;
  delivery: DeliveryMethod;
  notes: string;
  items: OrderLineItem[];
  deliveryFee: number;
}

export interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  variant: 'primary' | 'danger';
  details: string[];
  onConfirm: () => Promise<void>;
}

export type PaymentStatus = 'BELUM_LUNAS' | 'LUNAS';

export type MenuPriceMap = Record<string, number>;

export interface PaymentSettings {
  storeName: string;
  storeTagline: string;
  storeWhatsapp: string;
  bankInfo: string;
}

export interface InvoiceItemPayload {
  name: string;
  qty: number;
  unitPrice: number;
}

export interface InvoicePayload {
  v: 1;
  id: number;
  tanggal: string;
  customer: string;
  nomor_whatsapp: string;
  alamat: string;
  delivery: string;
  notes: string;
  items: InvoiceItemPayload[];
  deliveryFee: number;
  showPrices: boolean;
  paymentStatus: PaymentStatus;
  storeName: string;
  storeTagline: string;
  storeWhatsapp: string;
  bankInfo: string;
}

