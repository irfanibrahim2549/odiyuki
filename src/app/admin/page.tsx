"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  MessageCircle,
  Package,
  Plus,
  XCircle,
} from "lucide-react";
import { MobileShell } from "@/components/MobileShell";
import { AdminAuthGuard } from "@/components/admin/AdminAuthGuard";
import { AdminTopBar } from "@/components/admin/AdminNavDrawer";
import { WhatsAppSettingsSheet } from "@/components/admin/WhatsAppSettingsSheet";
import {
  fetchCategories,
  fetchProducts,
  fetchStoreSettings,
} from "@/lib/catalog-service";
import { formatOrderDate, formatRupiah } from "@/lib/format";
import {
  fetchAdminOrders,
  subscribeToAdminOrders,
} from "@/lib/order-service";
import { DEFAULT_STORE_SETTINGS } from "@/lib/whatsapp";
import type {
  AdminOrder,
  Category,
  OrderStatus,
  Product,
  StoreSettings,
} from "@/types";

export default function AdminDashboardPage() {
  return (
    <AdminAuthGuard>
      <AdminDashboardContent />
    </AdminAuthGuard>
  );
}

function OrderStatusPill({ status }: { status: OrderStatus }) {
  if (status === "confirmed") {
    return (
      <span className="bg-[#edfcf5] text-[#059669] font-bold text-[10px] px-[8px] py-[2px] rounded-full">
        Dikonfirmasi
      </span>
    );
  }
  if (status === "cancelled") {
    return (
      <span className="bg-[#fef2f2] text-[#dc2626] font-bold text-[10px] px-[8px] py-[2px] rounded-full">
        Dibatalkan
      </span>
    );
  }
  return (
    <span className="bg-[#fef3c7] text-[#b45309] font-bold text-[10px] px-[8px] py-[2px] rounded-full">
      Menunggu
    </span>
  );
}

function AdminDashboardContent() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );
  const [isLoading, setIsLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [isWaSheetOpen, setIsWaSheetOpen] = useState(false);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const [prods, cats, settings] = await Promise.all([
          fetchProducts(),
          fetchCategories(),
          fetchStoreSettings(),
        ]);
        if (!active) return;
        setProducts(prods);
        setCategories(cats);
        setStoreSettings(settings);
      } catch {
        // ignore
      }

      try {
        const ords = await fetchAdminOrders();
        if (!active) return;
        setOrders(ords);
        setOrdersError(null);
      } catch (err) {
        if (!active) return;
        setOrdersError(
          err instanceof Error
            ? err.message
            : "Gagal memuat daftar pesanan. Pastikan migrasi SQL tabel orders sudah dijalankan."
        );
      } finally {
        if (active) setIsLoading(false);
      }
    }

    init();

    const unsubscribe = subscribeToAdminOrders(() => {
      fetchAdminOrders()
        .then((ords) => {
          if (!active) return;
          setOrders(ords);
          setOrdersError(null);
        })
        .catch(() => {});
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const stats = useMemo(() => {
    const pending = orders.filter((o) => o.status === "pending");
    const confirmed = orders.filter((o) => o.status === "confirmed");
    const cancelled = orders.filter((o) => o.status === "cancelled");
    const confirmedRevenue = confirmed.reduce(
      (sum, o) => sum + o.total_amount,
      0
    );
    const pendingRevenue = pending.reduce((sum, o) => sum + o.total_amount, 0);
    const readyProducts = products.filter((p) => p.is_available).length;
    const soldOutProducts = products.length - readyProducts;

    return {
      pendingCount: pending.length,
      confirmedCount: confirmed.length,
      cancelledCount: cancelled.length,
      confirmedRevenue,
      pendingRevenue,
      readyProducts,
      soldOutProducts,
    };
  }, [orders, products]);

  const recentOrders = useMemo(() => orders.slice(0, 5), [orders]);

  return (
    <MobileShell className="bg-[#f9fafb]">
      <AdminTopBar
        title="Dashboard Admin"
        subtitle="Ringkasan pesanan & katalog Odiyuki Craft"
        pendingOrdersCount={stats.pendingCount}
        onOpenWaSettings={() => setIsWaSheetOpen(true)}
      />

      <main className="flex-1 px-[16px] py-[14px] flex flex-col gap-[14px] pb-[28px]">
        {/* Banner WA Owner Aktif */}
        <button
          type="button"
          onClick={() => setIsWaSheetOpen(true)}
          className="w-full bg-[#edfcf5] hover:bg-[#d1fae5]/75 border border-[#a7f3d0]/80 rounded-[14px] px-[12px] py-[9px] flex items-center justify-between gap-[8px] cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-[8px] min-w-0">
            <MessageCircle className="w-[16px] h-[16px] text-[#059669] shrink-0" />
            <span className="text-[12px] text-[#065f46] truncate">
              WA Owner:{" "}
              <strong className="font-bold">
                {storeSettings.owner_wa_display}
              </strong>
            </span>
          </div>
          <span className="text-[11px] font-bold text-[#059669] shrink-0">
            Ubah Nomor
          </span>
        </button>

        {ordersError && (
          <div className="bg-[#fef2f2] border border-[#fecaca] text-[#dc2626] rounded-[14px] px-[12px] py-[10px] text-[12px]">
            <p className="font-bold">Data pesanan belum tersedia</p>
            <p className="text-[11px] mt-[2px] opacity-90">{ordersError}</p>
          </div>
        )}

        {/* KPI Cards 2x2 */}
        {isLoading ? (
          <div className="grid grid-cols-2 gap-[10px]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-[104px] bg-white border border-[#e5e7eb] rounded-[18px] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <section className="grid grid-cols-2 gap-[10px]">
            {/* Pending Orders */}
            <Link
              href="/admin/orders?status=pending"
              className="bg-white border border-[#fde68a] hover:border-[#f59e0b] rounded-[18px] p-[13px] flex flex-col justify-between gap-[8px] shadow-[0px_1px_4px_rgba(0,0,0,0.03)] transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="w-[32px] h-[32px] rounded-[10px] bg-[#fef3c7] text-[#d97706] flex items-center justify-center">
                  <Clock className="w-[17px] h-[17px]" />
                </span>
                <ChevronRight className="w-[16px] h-[16px] text-[#9ca3af]" />
              </div>
              <div>
                <p className="font-bold text-[22px] leading-[26px] text-[#1f2937]">
                  {stats.pendingCount}
                </p>
                <p className="font-semibold text-[11px] text-[#b45309] mt-[2px]">
                  Menunggu Konfirmasi
                </p>
                <p className="text-[10.5px] text-[#9ca3af] truncate">
                  {formatRupiah(stats.pendingRevenue)}
                </p>
              </div>
            </Link>

            {/* Confirmed Orders */}
            <Link
              href="/admin/orders?status=confirmed"
              className="bg-white border border-[#a7f3d0] hover:border-[#10b981] rounded-[18px] p-[13px] flex flex-col justify-between gap-[8px] shadow-[0px_1px_4px_rgba(0,0,0,0.03)] transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="w-[32px] h-[32px] rounded-[10px] bg-[#d1fae5] text-[#059669] flex items-center justify-center">
                  <CheckCircle2 className="w-[17px] h-[17px]" />
                </span>
                <ChevronRight className="w-[16px] h-[16px] text-[#9ca3af]" />
              </div>
              <div>
                <p className="font-bold text-[22px] leading-[26px] text-[#1f2937]">
                  {stats.confirmedCount}
                </p>
                <p className="font-semibold text-[11px] text-[#059669] mt-[2px]">
                  Terkonfirmasi
                </p>
                <p className="text-[10.5px] font-semibold text-[#065f46] truncate">
                  {formatRupiah(stats.confirmedRevenue)}
                </p>
              </div>
            </Link>

            {/* Cancelled Orders */}
            <Link
              href="/admin/orders?status=cancelled"
              className="bg-white border border-[#e5e7eb] hover:border-[#ef4444] rounded-[18px] p-[13px] flex flex-col justify-between gap-[8px] shadow-[0px_1px_4px_rgba(0,0,0,0.03)] transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="w-[32px] h-[32px] rounded-[10px] bg-[#fee2e2] text-[#dc2626] flex items-center justify-center">
                  <XCircle className="w-[17px] h-[17px]" />
                </span>
                <ChevronRight className="w-[16px] h-[16px] text-[#9ca3af]" />
              </div>
              <div>
                <p className="font-bold text-[22px] leading-[26px] text-[#1f2937]">
                  {stats.cancelledCount}
                </p>
                <p className="font-semibold text-[11px] text-[#dc2626] mt-[2px]">
                  Dibatalkan
                </p>
                <p className="text-[10.5px] text-[#9ca3af]">
                  Dari {orders.length} total order
                </p>
              </div>
            </Link>

            {/* Products Summary */}
            <Link
              href="/admin/products"
              className="bg-white border border-[#e5e7eb] hover:border-[#ec4899] rounded-[18px] p-[13px] flex flex-col justify-between gap-[8px] shadow-[0px_1px_4px_rgba(0,0,0,0.03)] transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="w-[32px] h-[32px] rounded-[10px] bg-[#fce7f3] text-[#ec4899] flex items-center justify-center">
                  <Package className="w-[17px] h-[17px]" />
                </span>
                <ChevronRight className="w-[16px] h-[16px] text-[#9ca3af]" />
              </div>
              <div>
                <p className="font-bold text-[22px] leading-[26px] text-[#1f2937]">
                  {products.length}
                </p>
                <p className="font-semibold text-[11px] text-[#ec4899] mt-[2px]">
                  Katalog ({categories.length} Kategori)
                </p>
                <p className="text-[10.5px] text-[#9ca3af] truncate">
                  {stats.readyProducts} Ready • {stats.soldOutProducts} Habis
                </p>
              </div>
            </Link>
          </section>
        )}

        {/* Quick Actions */}
        <section className="flex flex-col gap-[8px]">
          <h2 className="font-bold text-[12px] uppercase tracking-wide text-[#9ca3af]">
            Aksi Cepat
          </h2>
          <div className="grid grid-cols-3 gap-[8px]">
            <Link
              href="/admin/orders"
              className="bg-[#222222] hover:bg-[#111111] text-white rounded-[16px] p-[12px] flex flex-col items-center justify-center gap-[6px] text-center transition-colors"
            >
              <ClipboardList className="w-[19px] h-[19px]" />
              <span className="font-bold text-[11.5px] leading-[14px]">
                Lihat Pesanan
              </span>
            </Link>
            <Link
              href="/admin/product/new"
              className="bg-[#ec4899] hover:bg-[#db2777] text-white rounded-[16px] p-[12px] flex flex-col items-center justify-center gap-[6px] text-center transition-colors"
            >
              <Plus className="w-[19px] h-[19px]" />
              <span className="font-bold text-[11.5px] leading-[14px]">
                Tambah Produk
              </span>
            </Link>
            <Link
              href="/admin/products"
              className="bg-white border border-[#e5e7eb] hover:border-[#ec4899] text-[#1f2937] rounded-[16px] p-[12px] flex flex-col items-center justify-center gap-[6px] text-center transition-colors"
            >
              <Package className="w-[19px] h-[19px] text-[#ec4899]" />
              <span className="font-bold text-[11.5px] leading-[14px]">
                Kelola Katalog
              </span>
            </Link>
          </div>
        </section>

        {/* Pesanan Terbaru */}
        <section className="flex flex-col gap-[8px]">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-[12px] uppercase tracking-wide text-[#9ca3af]">
              Pesanan Terbaru
            </h2>
            <Link
              href="/admin/orders"
              className="text-[12px] font-bold text-[#ec4899] hover:underline"
            >
              Lihat Semua →
            </Link>
          </div>

          {isLoading ? (
            <div className="flex flex-col gap-[8px]">
              <div className="h-[74px] bg-white rounded-[16px] border border-[#e5e7eb] animate-pulse" />
              <div className="h-[74px] bg-white rounded-[16px] border border-[#e5e7eb] animate-pulse" />
            </div>
          ) : recentOrders.length === 0 ? (
            <div className="bg-white border border-[#e5e7eb] rounded-[18px] p-[24px] text-center flex flex-col items-center gap-[6px]">
              <ClipboardList className="w-[26px] h-[26px] text-[#d1d5db]" />
              <p className="font-bold text-[14px] text-[#1f2937]">
                Belum ada pesanan masuk
              </p>
              <p className="text-[12px] text-[#9ca3af] max-w-[260px]">
                Pesanan yang dibuat pembeli melalui web katalog akan otomatis
                muncul di sini secara real-time.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-[8px]">
              {recentOrders.map((order) => (
                <Link
                  key={order.id}
                  href={`/admin/orders?search=${encodeURIComponent(
                    order.order_code
                  )}`}
                  className="bg-white border border-[#e5e7eb] hover:border-[#ec4899] rounded-[16px] p-[12px] flex flex-col gap-[6px] transition-colors"
                >
                  <div className="flex items-center justify-between gap-[8px]">
                    <div className="flex items-center gap-[6px] min-w-0">
                      <span className="font-bold text-[12px] text-[#ec4899]">
                        #{order.order_code}
                      </span>
                      <OrderStatusPill status={order.status} />
                    </div>
                    <span className="text-[10.5px] text-[#9ca3af] shrink-0">
                      {formatOrderDate(order.created_at)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-[8px]">
                    <div className="min-w-0">
                      <p className="font-semibold text-[13px] text-[#1f2937] truncate">
                        {order.buyer_name}
                      </p>
                      <p className="text-[11px] text-[#9ca3af] truncate">
                        {order.total_qty} pcs • {order.buyer_phone}
                      </p>
                    </div>
                    <span className="font-bold text-[13px] text-[#1f2937] shrink-0">
                      {formatRupiah(order.total_amount)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      <WhatsAppSettingsSheet
        isOpen={isWaSheetOpen}
        currentSettings={storeSettings}
        onClose={() => setIsWaSheetOpen(false)}
        onSaved={(nextSettings) => setStoreSettings(nextSettings)}
      />
    </MobileShell>
  );
}
