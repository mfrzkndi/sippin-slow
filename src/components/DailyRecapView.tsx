import React, { useMemo, useState } from 'react';
import { Calendar, RotateCcw } from 'lucide-react';
import {
  GroupedOrder,
  MenuPriceMap,
  PriceSheetData,
} from '../types/order';
import { getUnitPriceForItem } from '../utils/invoiceUtils';
import {
  DELIVERY_FEE_ITEM,
  formatRupiah,
  getTodayIso,
} from '../utils/orderUtils';

interface DailyRecapViewProps {
  orders: GroupedOrder[];
  menuPrices: MenuPriceMap;
  priceSheetData: PriceSheetData | null;
}

type TrendMetric = 'orders' | 'qty' | 'liters' | 'omzet' | 'laba';
type BestSellerSort = 'qty' | 'omzet';

interface DailyPoint {
  dateIso: string;
  label: string;
  orders: number;
  qty: number;
  liters: number;
  omzet: number;
  hpp: number;
  laba: number;
}

function isExcludedRecapItem(namaItem: string): boolean {
  const up = namaItem.trim().toUpperCase();
  if (!up) return true;
  if (up === DELIVERY_FEE_ITEM || up.startsWith('DELIVERY FEE')) return true;
  if (up === 'ES BATU' || up.includes('ES BATU')) return true;
  return false;
}

function getItemLiters(namaItem: string): number {
  const up = namaItem.trim().toUpperCase();
  const mlMatch = up.match(/(\d+(?:[.,]\d+)?)\s*ML\b/);
  if (mlMatch?.[1]) {
    const ml = Number(mlMatch[1].replace(',', '.'));
    return Number.isFinite(ml) && ml > 0 ? ml / 1000 : 0.25;
  }
  const lMatch = up.match(/(\d+(?:[.,]\d+)?)\s*L\b/);
  if (lMatch?.[1]) {
    const liters = Number(lMatch[1].replace(',', '.'));
    return Number.isFinite(liters) && liters > 0 ? liters : 1;
  }
  return 0.25;
}

function formatShortDate(dateIso: string): string {
  const parts = dateIso.split('-');
  if (parts.length !== 3) return dateIso;
  return `${parts[2]}/${parts[1]}`;
}

function formatLiters(liters: number): string {
  const rounded = Math.round(liters * 100) / 100;
  return rounded.toLocaleString('id-ID', {
    minimumFractionDigits: rounded % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  });
}

function formatCompactRupiah(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const jt = (abs / 1_000_000).toLocaleString('id-ID', {
      maximumFractionDigits: 1,
    });
    return `${sign}Rp ${jt}jt`;
  }
  if (abs >= 1_000) {
    const rb = Math.round(abs / 1_000).toLocaleString('id-ID');
    return `${sign}Rp ${rb}rb`;
  }
  return `${sign}Rp ${Math.round(abs)}`;
}

function shiftIsoDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return getTodayIso(dt);
}

export const DailyRecapView: React.FC<DailyRecapViewProps> = ({
  orders,
  menuPrices,
  priceSheetData,
}) => {
  const activeOrders = useMemo(
    () => orders.filter((o) => !o.isDeleted),
    [orders]
  );

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('omzet');
  const [selectedItemFilter, setSelectedItemFilter] = useState<string>('ALL');
  const [bestSellerSort, setBestSellerSort] = useState<BestSellerSort>('qty');
  const [hoveredSalesIdx, setHoveredSalesIdx] = useState<number | null>(null);
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);

  const hppMap = useMemo(() => {
    const map = new Map<string, number>();
    if (priceSheetData) {
      for (const item of priceSheetData.items) {
        const key = item.nama_item.trim().toUpperCase();
        if (key) {
          map.set(key, item.hpp);
        }
      }
    }
    return map;
  }, [priceSheetData]);

  const dateBounds = useMemo(() => {
    let min = '';
    let max = '';
    for (const o of activeOrders) {
      if (!o.dateIso) continue;
      if (!min || o.dateIso < min) min = o.dateIso;
      if (!max || o.dateIso > max) max = o.dateIso;
    }
    return { min, max };
  }, [activeOrders]);

  const normalizedRange = useMemo(() => {
    if (startDate && endDate && startDate > endDate) {
      return { from: endDate, to: startDate };
    }
    return { from: startDate, to: endDate };
  }, [startDate, endDate]);

  const filteredOrders = useMemo(() => {
    const { from, to } = normalizedRange;
    return activeOrders.filter((o) => {
      if (!o.dateIso && (from || to)) return false;
      if (from && o.dateIso < from) return false;
      if (to && o.dateIso > to) return false;
      return true;
    });
  }, [activeOrders, normalizedRange]);

  const availableItemsForFilter = useMemo(() => {
    const qtyByItem = new Map<string, number>();
    for (const o of filteredOrders) {
      for (const item of o.items) {
        if (isExcludedRecapItem(item.nama_item)) continue;
        const key = item.nama_item.trim().toUpperCase();
        qtyByItem.set(key, (qtyByItem.get(key) ?? 0) + item.qty);
      }
    }
    return Array.from(qtyByItem.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }, [filteredOrders]);

  const activeItemFilter = useMemo(() => {
    if (selectedItemFilter === 'ALL') return 'ALL';
    return availableItemsForFilter.includes(selectedItemFilter)
      ? selectedItemFilter
      : 'ALL';
  }, [selectedItemFilter, availableItemsForFilter]);

  // Core production recap (STRICTLY excludes Es Batu & Delivery Fee @1)
  const recapData = useMemo(() => {
    const itemMap = new Map<
      string,
      {
        name: string;
        qty: number;
        liters: number;
        omzet: number;
        hpp: number;
        laba: number;
      }
    >();
    const dailyMap = new Map<string, DailyPoint>();
    const customerMap = new Map<
      string,
      { name: string; orders: number; qty: number; omzet: number }
    >();

    let orderCount = 0;
    let deliveryCount = 0;
    let pickupCount = 0;
    let totalQty = 0;
    let totalLiters = 0;
    let size250 = 0;
    let size1000 = 0;
    let totalOmzet = 0;
    let totalHpp = 0;
    const missingHppSet = new Set<string>();

    for (const o of filteredOrders) {
      const drinkItems = o.items.filter(
        (item) => !isExcludedRecapItem(item.nama_item)
      );
      if (drinkItems.length === 0) continue;

      orderCount += 1;
      if (o.delivery === 'Delivery') deliveryCount += 1;
      else pickupCount += 1;

      let orderQty = 0;
      let orderLiters = 0;
      let orderOmzet = 0;
      let orderHpp = 0;

      for (const item of drinkItems) {
        const key = item.nama_item.trim().toUpperCase();
        const unitPrice = getUnitPriceForItem(key, menuPrices);
        const unitHpp = hppMap.get(key) ?? 0;
        if (!hppMap.has(key) || unitHpp === 0) {
          missingHppSet.add(key);
        }

        const itemLiters = item.qty * getItemLiters(key);
        const itemOmzet = item.qty * unitPrice;
        const itemHpp = item.qty * unitHpp;
        const itemLaba = itemOmzet - itemHpp;

        orderQty += item.qty;
        orderLiters += itemLiters;
        orderOmzet += itemOmzet;
        orderHpp += itemHpp;

        if (key.includes('1000ML')) size1000 += item.qty;
        else if (key.includes('250ML')) size250 += item.qty;

        const prevItem = itemMap.get(key);
        if (!prevItem) {
          itemMap.set(key, {
            name: key,
            qty: item.qty,
            liters: itemLiters,
            omzet: itemOmzet,
            hpp: itemHpp,
            laba: itemLaba,
          });
        } else {
          prevItem.qty += item.qty;
          prevItem.liters += itemLiters;
          prevItem.omzet += itemOmzet;
          prevItem.hpp += itemHpp;
          prevItem.laba += itemLaba;
        }
      }

      totalQty += orderQty;
      totalLiters += orderLiters;
      totalOmzet += orderOmzet;
      totalHpp += orderHpp;

      if (o.dateIso) {
        const prevDay = dailyMap.get(o.dateIso);
        const orderLaba = orderOmzet - orderHpp;
        if (!prevDay) {
          dailyMap.set(o.dateIso, {
            dateIso: o.dateIso,
            label: formatShortDate(o.dateIso),
            orders: 1,
            qty: orderQty,
            liters: orderLiters,
            omzet: orderOmzet,
            hpp: orderHpp,
            laba: orderLaba,
          });
        } else {
          prevDay.orders += 1;
          prevDay.qty += orderQty;
          prevDay.liters += orderLiters;
          prevDay.omzet += orderOmzet;
          prevDay.hpp += orderHpp;
          prevDay.laba += orderLaba;
        }
      }

      const custKey = o.customer.trim().toLowerCase();
      if (custKey) {
        const prevCust = customerMap.get(custKey);
        if (!prevCust) {
          customerMap.set(custKey, {
            name: o.customer.trim(),
            orders: 1,
            qty: orderQty,
            omzet: orderOmzet,
          });
        } else {
          prevCust.orders += 1;
          prevCust.qty += orderQty;
          prevCust.omzet += orderOmzet;
        }
      }
    }

    const totalLaba = totalOmzet - totalHpp;
    const marginPercent =
      totalOmzet > 0 ? Math.round((totalLaba / totalOmzet) * 100) : 0;

    const itemRecap = Array.from(itemMap.values()).sort((a, b) => b.qty - a.qty);
    const dailySeries = Array.from(dailyMap.values()).sort((a, b) =>
      a.dateIso.localeCompare(b.dateIso)
    );
    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);

    return {
      stats: {
        orderCount,
        deliveryCount,
        pickupCount,
        totalQty,
        totalLiters,
        size250,
        size1000,
        totalOmzet,
        totalHpp,
        totalLaba,
        marginPercent,
        missingHppCount: missingHppSet.size,
      },
      itemRecap,
      dailySeries,
      topCustomers,
    };
  }, [filteredOrders, menuPrices, hppMap]);

  // Daily series for interactive Trend chart (respects activeItemFilter!)
  const trendSeries = useMemo(() => {
    const dailyMap = new Map<string, DailyPoint>();

    for (const o of filteredOrders) {
      if (!o.dateIso) continue;
      const matchingItems = o.items.filter((item) => {
        if (isExcludedRecapItem(item.nama_item)) return false;
        if (activeItemFilter === 'ALL') return true;
        return item.nama_item.trim().toUpperCase() === activeItemFilter;
      });
      if (matchingItems.length === 0) continue;

      let qty = 0;
      let liters = 0;
      let omzet = 0;
      let hpp = 0;
      for (const item of matchingItems) {
        const key = item.nama_item.trim().toUpperCase();
        qty += item.qty;
        liters += item.qty * getItemLiters(key);
        omzet += item.qty * getUnitPriceForItem(key, menuPrices);
        hpp += item.qty * (hppMap.get(key) ?? 0);
      }
      const laba = omzet - hpp;

      const prev = dailyMap.get(o.dateIso);
      if (!prev) {
        dailyMap.set(o.dateIso, {
          dateIso: o.dateIso,
          label: formatShortDate(o.dateIso),
          orders: 1,
          qty,
          liters,
          omzet,
          hpp,
          laba,
        });
      } else {
        prev.orders += 1;
        prev.qty += qty;
        prev.liters += liters;
        prev.omzet += omzet;
        prev.hpp += hpp;
        prev.laba += laba;
      }
    }

    return Array.from(dailyMap.values()).sort((a, b) =>
      a.dateIso.localeCompare(b.dateIso)
    );
  }, [filteredOrders, activeItemFilter, menuPrices, hppMap]);

  const bestSellingItems = useMemo(() => {
    const sorted = [...recapData.itemRecap].sort((a, b) =>
      bestSellerSort === 'omzet' ? b.omzet - a.omzet : b.qty - a.qty
    );
    return sorted.slice(0, 8);
  }, [recapData.itemRecap, bestSellerSort]);

  const todayIso = getTodayIso();
  const hasDateFilter = Boolean(startDate || endDate);

  const applyDatePreset = (preset: 'all' | 'today' | '7d' | '30d' | 'month') => {
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const anchor = dateBounds.max || todayIso;
    if (preset === 'today') {
      setStartDate(todayIso);
      setEndDate(todayIso);
    } else if (preset === '7d') {
      setStartDate(shiftIsoDays(anchor, -6));
      setEndDate(anchor);
    } else if (preset === '30d') {
      setStartDate(shiftIsoDays(anchor, -29));
      setEndDate(anchor);
    } else if (preset === 'month') {
      setStartDate(`${todayIso.slice(0, 7)}-01`);
      setEndDate(todayIso);
    }
  };

  // Sales chart geometry
  const salesMaxVal = useMemo(() => {
    let max = 100000;
    for (const d of recapData.dailySeries) {
      if (d.omzet > max) max = d.omzet;
      if (d.laba > max) max = d.laba;
    }
    return max * 1.12;
  }, [recapData.dailySeries]);

  // Trend chart geometry
  const getTrendValue = (d: DailyPoint): number => {
    switch (trendMetric) {
      case 'orders':
        return d.orders;
      case 'qty':
        return d.qty;
      case 'liters':
        return d.liters;
      case 'omzet':
        return d.omzet;
      case 'laba':
        return d.laba;
    }
  };

  const formatTrendValue = (val: number): string => {
    switch (trendMetric) {
      case 'orders':
        return `${Math.round(val)} order`;
      case 'qty':
        return `${Math.round(val)} pcs`;
      case 'liters':
        return `${formatLiters(val)} L`;
      case 'omzet':
      case 'laba':
        return formatRupiah(Math.round(val));
    }
  };

  const formatTrendAxis = (val: number): string => {
    switch (trendMetric) {
      case 'orders':
      case 'qty':
        return String(Math.round(val));
      case 'liters':
        return `${formatLiters(val)}L`;
      case 'omzet':
      case 'laba':
        return formatCompactRupiah(val);
    }
  };

  const trendBounds = useMemo(() => {
    let min = 0;
    let max = trendMetric === 'omzet' || trendMetric === 'laba' ? 50000 : 4;
    for (const d of trendSeries) {
      const v = getTrendValue(d);
      if (v > max) max = v;
      if (v < min) min = v;
    }
    const padMax = max > 0 ? max * 1.15 : 1;
    const padMin = min < 0 ? min * 1.15 : 0;
    return { min: padMin, max: padMax };
  }, [trendSeries, trendMetric]);

  const trendMetricLabels: Array<{ key: TrendMetric; label: string }> = [
    { key: 'orders', label: 'Orderan' },
    { key: 'qty', label: 'Qty' },
    { key: 'liters', label: 'Liter' },
    { key: 'omzet', label: 'Omzet' },
    { key: 'laba', label: 'Laba Bersih' },
  ];

  const { stats } = recapData;
  const maxBestSellerVal =
    bestSellingItems.length > 0
      ? bestSellerSort === 'omzet'
        ? Math.max(...bestSellingItems.map((i) => i.omzet), 1)
        : Math.max(...bestSellingItems.map((i) => i.qty), 1)
      : 1;

  const activeSalesHover =
    hoveredSalesIdx !== null ? recapData.dailySeries[hoveredSalesIdx] : null;
  const activeTrendHover =
    hoveredTrendIdx !== null ? trendSeries[hoveredTrendIdx] : null;

  return (
    <div className="space-y-6">
      {/* Header & Date Range Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Rekap Produksi &amp; Penjualan
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Seluruh metrik, grafik, omzet, dan laba bersih dihitung dari pesanan
            aktif (tidak termasuk Es Batu &amp; Delivery Fee @1)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-white p-1">
            {(
              [
                ['all', 'Semua'],
                ['today', 'Hari Ini'],
                ['7d', '7 Hari'],
                ['30d', '30 Hari'],
                ['month', 'Bulan Ini'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyDatePreset(key)}
                className="h-7 rounded px-2.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-1">
            <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <label htmlFor="recap-date-from" className="sr-only">
              Tanggal mulai
            </label>
            <input
              id="recap-date-from"
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-7 bg-transparent font-mono text-xs text-slate-900 focus:outline-none"
            />
            <span className="text-xs text-slate-400">–</span>
            <label htmlFor="recap-date-to" className="sr-only">
              Tanggal akhir
            </label>
            <input
              id="recap-date-to"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-7 bg-transparent font-mono text-xs text-slate-900 focus:outline-none"
            />
            {hasDateFilter && (
              <button
                type="button"
                onClick={() => applyDatePreset('all')}
                title="Reset rentang tanggal"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI & Financial Summary Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:grid-cols-5 lg:divide-x lg:divide-y-0">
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
          <div className="text-xs text-slate-500">Total Botol / Qty</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.totalQty}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            250ML: {stats.size250} · 1000ML: {stats.size1000}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Total Volume</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatLiters(stats.totalLiters)} L
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Minuman bersih (excl. Es Batu)
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Estimasi Omzet</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatRupiah(stats.totalOmzet)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Excl. Es Batu &amp; Ongkir
          </div>
        </div>

        <div className="col-span-2 p-4 lg:col-span-1">
          <div className="text-xs text-slate-500">Estimasi Laba Bersih</div>
          <div
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              stats.totalLaba < 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {formatRupiah(stats.totalLaba)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Margin {stats.marginPercent}% · HPP {formatCompactRupiah(stats.totalHpp)}
            {stats.missingHppCount > 0 && ` (${stats.missingHppCount} item tanpa HPP)`}
          </div>
        </div>
      </div>

      {/* Row 1 Charts: Grafik Penjualan & Grafik Item Terlaris */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Grafik Penjualan (Omzet & Laba Bersih per Hari) */}
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Grafik Penjualan Harian
              </h3>
              <p className="text-[11px] text-slate-500">
                Perbandingan estimasi omzet dan laba bersih per tanggal
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-800" />
                Omzet
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                Laba Bersih
              </span>
            </div>
          </div>

          <div className="flex-1 p-5">
            {recapData.dailySeries.length === 0 ? (
              <div className="flex h-60 flex-col items-center justify-center text-center text-xs text-slate-500">
                <p>Tidak ada data penjualan pada rentang tanggal ini.</p>
                {hasDateFilter && (
                  <button
                    type="button"
                    onClick={() => applyDatePreset('all')}
                    className="mt-2 font-medium text-slate-900 underline"
                  >
                    Tampilkan semua tanggal
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="relative h-60 w-full">
                  <svg
                    viewBox="0 0 640 220"
                    className="h-full w-full overflow-visible"
                    role="img"
                    aria-label="Grafik Penjualan Harian"
                  >
                    {/* Y-Axis Gridlines */}
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                      const y = 185 - ratio * 165;
                      const val = salesMaxVal * ratio;
                      return (
                        <g key={ratio}>
                          <line
                            x1={58}
                            y1={y}
                            x2={628}
                            y2={y}
                            stroke="#E2E8F0"
                            strokeDasharray={ratio === 0 ? undefined : '3 3'}
                            strokeWidth={1}
                          />
                          <text
                            x={50}
                            y={y + 3.5}
                            textAnchor="end"
                            className="fill-slate-400 font-mono text-[10px]"
                          >
                            {formatCompactRupiah(val)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Bars per day */}
                    {recapData.dailySeries.map((day, idx) => {
                      const count = recapData.dailySeries.length;
                      const plotW = 570;
                      const slotW = plotW / count;
                      const groupW = Math.min(34, Math.max(8, slotW * 0.72));
                      const barW = Math.max(3, (groupW - 2) / 2);
                      const cx = 58 + slotW * (idx + 0.5);

                      const omzetH = Math.max(
                        2,
                        (Math.max(0, day.omzet) / salesMaxVal) * 165
                      );
                      const labaH = Math.max(
                        2,
                        (Math.max(0, day.laba) / salesMaxVal) * 165
                      );

                      const labelStep = Math.max(1, Math.ceil(count / 7));
                      const showLabel =
                        idx % labelStep === 0 || idx === count - 1;
                      const isHovered = hoveredSalesIdx === idx;

                      return (
                        <g
                          key={day.dateIso}
                          onMouseEnter={() => setHoveredSalesIdx(idx)}
                          onMouseLeave={() => setHoveredSalesIdx(null)}
                          className="cursor-pointer"
                        >
                          {isHovered && (
                            <rect
                              x={cx - slotW / 2}
                              y={15}
                              width={slotW}
                              height={170}
                              fill="#F8FAFC"
                            />
                          )}
                          <rect
                            x={cx - groupW / 2}
                            y={185 - omzetH}
                            width={barW}
                            height={omzetH}
                            rx={2}
                            fill={isHovered ? '#0F172A' : '#334155'}
                          />
                          <rect
                            x={cx - groupW / 2 + barW + 2}
                            y={185 - labaH}
                            width={barW}
                            height={labaH}
                            rx={2}
                            fill={isHovered ? '#047857' : '#10B981'}
                          />
                          {showLabel && (
                            <text
                              x={cx}
                              y={204}
                              textAnchor="middle"
                              className="fill-slate-500 font-mono text-[10px]"
                            >
                              {day.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Live Hover Readout Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                  {activeSalesHover ? (
                    <>
                      <span className="font-mono font-semibold text-slate-900">
                        {activeSalesHover.dateIso} · {activeSalesHover.orders}{' '}
                        order ({activeSalesHover.qty} item)
                      </span>
                      <span className="font-mono tabular-nums">
                        Omzet:{' '}
                        <strong className="text-slate-900">
                          {formatRupiah(activeSalesHover.omzet)}
                        </strong>{' '}
                        · Laba:{' '}
                        <strong className="text-emerald-700">
                          {formatRupiah(activeSalesHover.laba)}
                        </strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        Arahkan kursor ke batang grafik untuk rincian harian
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {recapData.dailySeries.length} hari tercatat
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Grafik Item Terlaris */}
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Item Terlaris
              </h3>
              <p className="text-[11px] text-slate-500">
                Peringkat produk minuman (excl. Es Batu)
              </p>
            </div>
            <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setBestSellerSort('qty')}
                className={`rounded px-2 py-1 font-medium transition-colors ${
                  bestSellerSort === 'qty'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Qty
              </button>
              <button
                type="button"
                onClick={() => setBestSellerSort('omzet')}
                className={`rounded px-2 py-1 font-medium transition-colors ${
                  bestSellerSort === 'omzet'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Omzet
              </button>
            </div>
          </div>

          <div className="flex-1 p-5">
            {bestSellingItems.length === 0 ? (
              <div className="flex h-60 items-center justify-center text-xs text-slate-500">
                Belum ada item terjual pada periode ini.
              </div>
            ) : (
              <div className="space-y-3">
                {bestSellingItems.map((item, idx) => {
                  const metricVal =
                    bestSellerSort === 'omzet' ? item.omzet : item.qty;
                  const pct = Math.max(
                    4,
                    Math.round((metricVal / maxBestSellerVal) * 100)
                  );
                  return (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-slate-800">
                          <span className="mr-1.5 font-mono text-[11px] text-slate-400">
                            {idx + 1}.
                          </span>
                          {item.name}
                        </span>
                        <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                          <strong className="text-slate-900">
                            {item.qty} pcs
                          </strong>{' '}
                          · {formatCompactRupiah(item.omzet)}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            idx === 0 ? 'bg-emerald-600' : 'bg-slate-800'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Row 2 Chart: Grafik Trend Harian (Metric Selector + Item Filter) */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Grafik Trend Harian
            </h3>
            <p className="text-[11px] text-slate-500">
              Pilih kategori metrik dan filter item tertentu untuk memantau
              performa harian
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1">
              {trendMetricLabels.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setTrendMetric(m.key)}
                  className={`h-7 rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    trendMetric === m.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <select
              value={activeItemFilter}
              onChange={(e) => setSelectedItemFilter(e.target.value)}
              aria-label="Filter item untuk grafik trend"
              className="h-9 max-w-[240px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
            >
              <option value="ALL">Semua Item (Excl. Es Batu &amp; Ongkir)</option>
              {availableItemsForFilter.map((itemName) => (
                <option key={itemName} value={itemName}>
                  {itemName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-5">
          {trendSeries.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-slate-500">
              Tidak ada data trend untuk filter dan rentang tanggal yang dipilih.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative h-60 w-full">
                <svg
                  viewBox="0 0 920 220"
                  className="h-full w-full overflow-visible"
                  role="img"
                  aria-label="Grafik Trend Harian"
                >
                  {/* Gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = 185 - ratio * 160;
                    const range = trendBounds.max - trendBounds.min || 1;
                    const val = trendBounds.min + ratio * range;
                    return (
                      <g key={ratio}>
                        <line
                          x1={64}
                          y1={y}
                          x2={902}
                          y2={y}
                          stroke="#E2E8F0"
                          strokeDasharray={ratio === 0 ? undefined : '3 3'}
                          strokeWidth={1}
                        />
                        <text
                          x={56}
                          y={y + 3.5}
                          textAnchor="end"
                          className="fill-slate-400 font-mono text-[10px]"
                        >
                          {formatTrendAxis(val)}
                        </text>
                      </g>
                    );
                  })}

                  {(() => {
                    const count = trendSeries.length;
                    const range = trendBounds.max - trendBounds.min || 1;
                    const plotLeft = 64;
                    const plotW = 838;
                    const zeroY =
                      185 - ((0 - trendBounds.min) / range) * 160;

                    const coords = trendSeries.map((day, idx) => {
                      const val = getTrendValue(day);
                      const x =
                        count === 1
                          ? plotLeft + plotW / 2
                          : plotLeft + (idx / (count - 1)) * plotW;
                      const y =
                        185 - ((val - trendBounds.min) / range) * 160;
                      return { x, y, val, day, idx };
                    });

                    const linePath = coords
                      .map(
                        (c, idx) =>
                          `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`
                      )
                      .join(' ');

                    const areaPath =
                      coords.length > 1
                        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`
                        : '';

                    const labelStep = Math.max(1, Math.ceil(count / 9));

                    return (
                      <>
                        {areaPath && (
                          <path d={areaPath} fill="#047857" fillOpacity={0.08} />
                        )}
                        {coords.length > 1 && (
                          <path
                            d={linePath}
                            fill="none"
                            stroke="#047857"
                            strokeWidth={2.25}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                        )}
                        {coords.map(({ x, y, day, idx }) => {
                          const isHovered = hoveredTrendIdx === idx;
                          const showLabel =
                            idx % labelStep === 0 || idx === count - 1;
                          return (
                            <g
                              key={day.dateIso}
                              onMouseEnter={() => setHoveredTrendIdx(idx)}
                              onMouseLeave={() => setHoveredTrendIdx(null)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={x - Math.max(10, plotW / Math.max(1, count) / 2)}
                                y={15}
                                width={Math.max(20, plotW / Math.max(1, count))}
                                height={175}
                                fill="transparent"
                              />
                              {isHovered && (
                                <line
                                  x1={x}
                                  y1={20}
                                  x2={x}
                                  y2={185}
                                  stroke="#94A3B8"
                                  strokeDasharray="3 3"
                                  strokeWidth={1}
                                />
                              )}
                              <circle
                                cx={x}
                                cy={y}
                                r={isHovered ? 5.5 : count > 20 ? 3 : 4}
                                fill={isHovered ? '#0F172A' : '#047857'}
                                stroke="#FFFFFF"
                                strokeWidth={1.5}
                              />
                              {showLabel && (
                                <text
                                  x={x}
                                  y={204}
                                  textAnchor="middle"
                                  className="fill-slate-500 font-mono text-[10px]"
                                >
                                  {day.label}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                {activeTrendHover ? (
                  <>
                    <span className="font-mono font-semibold text-slate-900">
                      {activeTrendHover.dateIso}
                      {activeItemFilter !== 'ALL'
                        ? ` · ${activeItemFilter}`
                        : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      <strong className="text-emerald-700">
                        {formatTrendValue(getTrendValue(activeTrendHover))}
                      </strong>{' '}
                      · {activeTrendHover.orders} order · {activeTrendHover.qty}{' '}
                      qty · {formatLiters(activeTrendHover.liters)} L ·{' '}
                      {formatRupiah(activeTrendHover.omzet)}
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      Menampilkan tren{' '}
                      <strong>
                        {
                          trendMetricLabels.find((m) => m.key === trendMetric)
                            ?.label
                        }
                      </strong>{' '}
                      untuk{' '}
                      <strong>
                        {activeItemFilter === 'ALL'
                          ? 'Semua Item Minuman'
                          : activeItemFilter}
                      </strong>
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {trendSeries.length} hari data
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Tables: Item Breakdown & Top Customers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Item Breakdown Table */}
        <div className="rounded-lg border border-slate-200 bg-white lg:col-span-7">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Rincian Produksi per Menu
            </h3>
          </div>
          {recapData.itemRecap.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              Tidak ada item minuman pada rentang tanggal yang dipilih.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-5 py-2.5 font-medium">Nama Item</th>
                    <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Volume
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Est. Omzet
                    </th>
                    <th className="px-5 py-2.5 text-right font-medium">
                      Est. Laba
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recapData.itemRecap.map((row) => (
                    <tr key={row.name} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-medium text-slate-800">
                        {row.name}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {row.qty}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {formatLiters(row.liters)} L
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-800 tabular-nums">
                        {formatRupiah(row.omzet)}
                      </td>
                      <td
                        className={`px-5 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          row.laba < 0 ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatRupiah(row.laba)}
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
          {recapData.topCustomers.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500">
              Belum ada data pelanggan pada rentang tanggal ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-5 py-2.5 font-medium">Customer</th>
                    <th className="px-3 py-2.5 text-right font-medium">Order</th>
                    <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                    <th className="px-5 py-2.5 text-right font-medium">
                      Est. Belanja
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recapData.topCustomers.map((c) => (
                    <tr key={c.name} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-medium text-slate-800">
                        {c.name}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {c.orders}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {c.qty}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-slate-800 tabular-nums">
                        {formatRupiah(c.omzet)}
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
