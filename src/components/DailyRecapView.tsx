import React, { useMemo, useState } from 'react';
import { GroupedOrder } from '../types/order';
import { formatRupiah } from '../utils/orderUtils';

interface DailyRecapViewProps {
  orders: GroupedOrder[];
}

export const DailyRecapView: React.FC<DailyRecapViewProps> = ({ orders }) => {
  const activeOrders = useMemo(
    () => orders.filter((o) => !o.isDeleted),
    [orders]
  );

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const o of activeOrders) {
      if (o.dateIso) set.add(o.dateIso);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [activeOrders]);

  const [selectedDate, setSelectedDate] = useState<string>('ALL');

  const filtered = useMemo(() => {
    if (selectedDate === 'ALL') return activeOrders;
    return activeOrders.filter((o) => o.dateIso === selectedDate);
  }, [activeOrders, selectedDate]);

  const itemRecap = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of filtered) {
      for (const item of o.items) {
        const key = item.nama_item.toUpperCase();
        map.set(key, (map.get(key) ?? 0) + item.qty);
      }
    }
    return Array.from(map.entries())
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty);
  }, [filtered]);

  const stats = useMemo(() => {
    let totalItems = 0;
    let deliveryCount = 0;
    let pickupCount = 0;
    let totalFee = 0;
    let size250 = 0;
    let size1000 = 0;

    for (const o of filtered) {
      totalItems += o.totalDrinksQty;
      totalFee += o.deliveryFee;
      if (o.delivery === 'Delivery') deliveryCount += 1;
      else pickupCount += 1;

      for (const item of o.items) {
        const up = item.nama_item.toUpperCase();
        if (up.includes('1000ML')) size1000 += item.qty;
        else if (up.includes('250ML')) size250 += item.qty;
      }
    }

    return {
      orderCount: filtered.length,
      totalItems,
      deliveryCount,
      pickupCount,
      totalFee,
      size250,
      size1000,
    };
  }, [filtered]);

  const topCustomers = useMemo(() => {
    const map = new Map<string, { name: string; orders: number; items: number }>();
    for (const o of filtered) {
      const key = o.customer.trim().toLowerCase();
      if (!key) continue;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, {
          name: o.customer.trim(),
          orders: 1,
          items: o.totalDrinksQty,
        });
      } else {
        prev.orders += 1;
        prev.items += o.totalDrinksQty;
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.items - a.items)
      .slice(0, 10);
  }, [filtered]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Rekap Produksi &amp; Menu
          </h2>
          <p className="text-xs text-slate-500">
            Menghitung jumlah botol 250ML, 1000ML, dan metode pengiriman dari
            pesanan aktif (mengabaikan baris dengan isDeleted = 1)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="recap-date-select"
            className="text-xs font-medium text-slate-600"
          >
            Periode Tanggal:
          </label>
          <select
            id="recap-date-select"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="h-9 rounded-md border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            <option value="ALL">Semua Tanggal ({activeOrders.length} order)</option>
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <div className="text-xs text-slate-500">Order Aktif</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.orderCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.deliveryCount} Delivery · {stats.pickupCount} Ambil sendiri
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Botol 250ML</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.size250}
          </div>
          <div className="mt-1 text-xs text-slate-500">Kemasan reguler</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Botol 1000ML</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.size1000}
          </div>
          <div className="mt-1 text-xs text-slate-500">Kemasan 1 liter</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Ongkir Tercatat</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatRupiah(stats.totalFee)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Dari item DELIVERY FEE @1
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Item Breakdown Table */}
        <div className="rounded-lg border border-slate-200 bg-white lg:col-span-7">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Rincian Produksi per Menu
            </h3>
          </div>
          {itemRecap.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              Tidak ada item pada tanggal yang dipilih.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-5 py-2.5 font-medium">Nama Item</th>
                    <th className="px-5 py-2.5 text-right font-medium">
                      Total Qty
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {itemRecap.map((row) => (
                    <tr key={row.name} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-medium text-slate-800">
                        {row.name}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {row.qty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Customers */}
        <div className="rounded-lg border border-slate-200 bg-white lg:col-span-5">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Pelanggan Terbanyak
            </h3>
          </div>
          {topCustomers.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              Belum ada data pelanggan.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-5 py-2.5 font-medium">Customer</th>
                    <th className="px-4 py-2.5 text-right font-medium">Order</th>
                    <th className="px-5 py-2.5 text-right font-medium">
                      Total Item
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topCustomers.map((c) => (
                    <tr key={c.name} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-medium text-slate-800">
                        {c.name}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {c.orders}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {c.items}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
