// URL atau ID Google Sheets SippinSlow agar spreadsheet otomatis dimuat
// begitu admin berhasil login di perangkat mana pun.
// Diambil otomatis dari Secret `sippinslow_order` atau VITE_DEFAULT_SPREADSHEET_ID.
export const DEFAULT_SPREADSHEET_INPUT =
  (typeof __SIPPINSLOW_SHEET_INPUT__ !== 'undefined' &&
  __SIPPINSLOW_SHEET_INPUT__
    ? __SIPPINSLOW_SHEET_INPUT__.trim()
    : '') ||
  (import.meta.env.VITE_DEFAULT_SPREADSHEET_ID as string | undefined)?.trim() ||
  '';

export const DEFAULT_SHEET_TAB =
  (typeof __SIPPINSLOW_SHEET_TAB__ !== 'undefined' && __SIPPINSLOW_SHEET_TAB__
    ? __SIPPINSLOW_SHEET_TAB__.trim()
    : '') ||
  (import.meta.env.VITE_DEFAULT_SHEET_TAB as string | undefined)?.trim() ||
  '';
