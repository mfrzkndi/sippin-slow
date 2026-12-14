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
  qrisImageDataUrl?: string;
  qrisPayload?: string;
  preferStaticQris?: boolean;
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
  qrisPayload?: string;
}

export type PriceStatusFormat = 'binary' | 'boolean' | 'label';

export interface PriceSheetSchema {
  sheetName: string;
  sheetId: number;
  headers: string[];
  nameCol: number;
  priceCol: number;
  hppCol: number;
  statusCol: number;
  statusFormat: PriceStatusFormat;
  activeValue: string | boolean | number;
  inactiveValue: string | boolean | number;
}

export interface PriceSheetItem {
  rowNumber: number;
  nama_item: string;
  harga: number;
  hpp: number;
  isActive: boolean;
  rawRow: (string | number | boolean)[];
}

export interface PriceSheetData {
  schema: PriceSheetSchema;
  items: PriceSheetItem[];
}

export interface PriceItemDraft {
  rowNumber?: number;
  nama_item: string;
  harga: number;
  hpp: number;
  isActive: boolean;
  rawRow?: (string | number | boolean)[];
}

export type FinanceType = 'IN' | 'OUT';

export interface FinanceEntry {
  rowNumber: number;
  id: number;
  tanggal: string; // YYYY-MM-DD
  tipe: FinanceType;
  kategori: string;
  deskripsi: string;
  nominal: number;
  metode: string;
  akun_kas: string;
  ref_order_id: string;
  catatan: string;
}

export interface FinanceDraft {
  id?: number;
  tanggal: string;
  tipe: FinanceType;
  kategori: string;
  deskripsi: string;
  nominal: number;
  metode: string;
  akun_kas: string;
  ref_order_id: string;
  catatan: string;
}

export interface FinanceSheetData {
  sheetName: string;
  sheetId: number;
  entries: FinanceEntry[];
}

export interface StockItem {
  rowNumber: number;
  id: number;
  kode: string;
  nama_item: string;
  kategori: string;
  satuan: string;
  stok_saat_ini: number;
  stok_minimum: number;
  harga_beli_satuan: number;
  supplier: string;
  update_terakhir: string;
}

export interface StockDraft {
  id?: number;
  kode: string;
  nama_item: string;
  kategori: string;
  satuan: string;
  stok_saat_ini: number;
  stok_minimum: number;
  harga_beli_satuan: number;
  supplier: string;
  update_terakhir?: string;
}

export interface StockSheetData {
  sheetName: string;
  sheetId: number;
  items: StockItem[];
}

export type StockMovementType = 'MASUK' | 'KELUAR' | 'OPNAME';

export interface StockMovement {
  rowNumber: number;
  id: number;
  tanggal: string; // YYYY-MM-DD
  stok_id: number;
  nama_item: string;
  tipe: StockMovementType;
  qty: number;
  stok_sesudah: number;
  total_biaya: number;
  keterangan: string;
}

export interface StockMovementDraft {
  tanggal: string;
  stok_id: number;
  nama_item: string;
  tipe: StockMovementType;
  qty: number;
  stok_sesudah: number;
  total_biaya: number;
  keterangan: string;
  recordExpense?: boolean;
  akun_kas?: string;
  metode?: string;
}

export interface StockMovementSheetData {
  sheetName: string;
  sheetId: number;
  movements: StockMovement[];
}

export type AdminRecordStatus = 'Belum Selesai' | 'Proses' | 'Selesai';

export interface AdminRecord {
  rowNumber: number;
  id: number;
  tanggal: string;
  jenis: string;
  judul: string;
  pihak_terkait: string;
  nominal: number;
  jatuh_tempo: string;
  status: AdminRecordStatus;
  catatan: string;
}

export interface AdminRecordDraft {
  id?: number;
  tanggal: string;
  jenis: string;
  judul: string;
  pihak_terkait: string;
  nominal: number;
  jatuh_tempo: string;
  status: AdminRecordStatus;
  catatan: string;
}

export interface AdminSheetData {
  sheetName: string;
  sheetId: number;
  records: AdminRecord[];
}

export interface BookkeepingTabsConfig {
  finance: string;
  stock: string;
  stockLog: string;
  admin: string;
}

export interface BookkeepingConnection {
  mode: 'same_sheet' | 'separate_spreadsheet';
  spreadsheetId: string;
  spreadsheetTitle: string;
  availableSheets: SheetTabInfo[];
  tabs: BookkeepingTabsConfig;
}

export interface BookkeepingBundle {
  finance: FinanceSheetData | null;
  stock: StockSheetData | null;
  stockLog: StockMovementSheetData | null;
  admin: AdminSheetData | null;
}
