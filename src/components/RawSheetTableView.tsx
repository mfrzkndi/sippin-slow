import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { OrderRow } from '../types/order';

interface RawSheetTableViewProps {
  rows: OrderRow[];
}

export const RawSheetTableView: React.FC<RawSheetTableViewProps> = ({
  rows,
}) => {
  const [query, setQuery] = useState('');
  const [showDeletedOnly, setShowDeletedOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...rows]
      .reverse()
      .filter((r) => {
        if (showDeletedOnly && r.isDeleted !== '1') return false;
        if (!q) return true;
        return (
          String(r.id).includes(q) ||
          r.customer.toLowerCase().includes(q) ||
          r.nama_item.toLowerCase().includes(q) ||
          r.alamat.toLowerCase().includes(q) ||
          r.nomor_whatsapp.toLowerCase().includes(q)
        );
      });
  }, [rows, query, showDeletedOnly]);

  const handleExportCsv = () => {
    const headers = [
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
    const escapeCell = (val: string | number) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const csv = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.tanggal,
          r.nama_item,
          r.qty,
          r.customer,
          r.notes,
          r.nomor_whatsapp,
          r.alamat,
          r.delivery,
          r.isDeleted,
        ]
          .map(escapeCell)
          .join(',')
      ),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sippinslow_orders_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Tabel Data Mentah Spreadsheet
          </h2>
          <p className="text-xs text-slate-500">
            Menampilkan 10 kolom persis seperti struktur baris di Google Sheets
            ({rows.length} baris)
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Unduh CSV
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari ID, item, customer, WA, atau alamat..."
            className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
        </div>
        <label className="flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={showDeletedOnly}
            onChange={(e) => setShowDeletedOnly(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300"
          />
          Hanya baris isDeleted = 1
        </label>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-500">
                <th className="px-3 py-2.5 font-medium">Baris</th>
                <th className="px-3 py-2.5 font-medium">id</th>
                <th className="px-3 py-2.5 font-medium">tanggal</th>
                <th className="px-3 py-2.5 font-medium">nama_item</th>
                <th className="px-3 py-2.5 text-right font-medium">qty</th>
                <th className="px-3 py-2.5 font-medium">customer</th>
                <th className="px-3 py-2.5 font-medium">notes</th>
                <th className="px-3 py-2.5 font-medium">nomor_whatsapp</th>
                <th className="px-3 py-2.5 font-medium">alamat</th>
                <th className="px-3 py-2.5 font-medium">delivery</th>
                <th className="px-3 py-2.5 text-center font-medium">
                  isDeleted
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="px-4 py-10 text-center text-xs text-slate-500"
                  >
                    Tidak ada baris yang cocok.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr
                    key={`${r.rowNumber}-${r.id}-${r.nama_item}`}
                    className={`hover:bg-slate-50 ${
                      r.isDeleted === '1' ? 'bg-red-50/40 text-slate-400' : ''
                    }`}
                  >
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-400 tabular-nums">
                      {r.rowNumber}
                    </td>
                    <td className="px-3 py-2 font-mono font-medium text-slate-900 tabular-nums">
                      {r.id}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap tabular-nums">
                      {r.tanggal}
                    </td>
                    <td className="px-3 py-2 font-medium whitespace-nowrap">
                      {r.nama_item}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {r.qty}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.customer}</td>
                    <td className="max-w-[200px] truncate px-3 py-2">
                      {r.notes || '-'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                      {r.nomor_whatsapp || '-'}
                    </td>
                    <td className="max-w-[220px] truncate px-3 py-2">
                      {r.alamat || '-'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.delivery}</td>
                    <td className="px-3 py-2 text-center font-mono">
                      {r.isDeleted || ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
