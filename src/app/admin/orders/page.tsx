"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Ban,
  Calendar,
  Download,
  FileDown,
  MessageCircle,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { MobileShell } from "@/components/MobileShell";
import { HiddenReceiptTemplate } from "@/components/HiddenReceiptTemplate";
import { AdminAuthGuard } from "@/components/admin/AdminAuthGuard";
import { AdminTopBar } from "@/components/admin/AdminNavDrawer";
import { WhatsAppSettingsSheet } from "@/components/admin/WhatsAppSettingsSheet";
import { fetchStoreSettings } from "@/lib/catalog-service";
import { formatOrderDate, formatRupiah } from "@/lib/format";
import {
  cancelAdminOrder,
  fetchAdminOrders,
  restoreAdminOrderToPending,
  setOrderConfirmation,
  subscribeToAdminOrders,
} from "@/lib/order-service";
import { exportOrdersToPdf } from "@/lib/orders-pdf";
import { generateReceiptPngBlob } from "@/lib/receipt-export";
import {
  buildBuyerWhatsAppUrl,
  DEFAULT_STORE_SETTINGS,
  triggerDownloadBlob,
} from "@/lib/whatsapp";
import type {
  AdminOrder,
  OrderNote,
  OrderStatus,
  StoreSettings,
} from "@/types";

type StatusFilter = "all" | OrderStatus;
type DateFilter = "all" | "today" | "7d" | "month" | "custom";

const QUICK_CANCEL_REASONS = [
  "Stok produk sedang habis",
  "Pembeli tidak melakukan konfirmasi",
  "Dibatalkan atas permintaan pembeli",
  "Pesanan duplikat",
];

function OrdersPageSkeleton() {
  return (
    <MobileShell className="bg-[#f9fafb] p-[16px] gap-[12px]">
      <div className="h-[44px] w-[200px] bg-[#e5e7eb]/60 rounded-[14px] animate-pulse" />
      <div className="h-[40px] w-full bg-[#e5e7eb]/60 rounded-[14px] animate-pulse" />
      <div className="h-[150px] w-full bg-white rounded-[18px] border border-[#e5e7eb] animate-pulse" />
      <div className="h-[150px] w-full bg-white rounded-[18px] border border-[#e5e7eb] animate-pulse" />
    </MobileShell>
  );
}

function AdminOrderStatusBadge({ status }: { status: OrderStatus }) {
  if (status === "confirmed") {
    return (
      <span className="bg-[#edfcf5] text-[#059669] font-bold text-[10px] px-[8px] py-[2px] rounded-full whitespace-nowrap">
        Dikonfirmasi
      </span>
    );
  }
  if (status === "cancelled") {
    return (
      <span className="bg-[#fef2f2] text-[#dc2626] font-bold text-[10px] px-[8px] py-[2px] rounded-full whitespace-nowrap">
        Dibatalkan
      </span>
    );
  }
  return (
    <span className="bg-[#fef3c7] text-[#b45309] font-bold text-[10px] px-[8px] py-[2px] rounded-full whitespace-nowrap">
      Menunggu Konfirmasi
    </span>
  );
}

function toOrderNote(order: AdminOrder): OrderNote {
  return {
    orderId: order.order_code,
    createdAt: order.created_at,
    buyerInfo: {
      name: order.buyer_name,
      phone: order.buyer_phone,
      address: order.buyer_address,
      notes: order.buyer_notes,
    },
    items: order.items,
    totalAmount: order.total_amount,
    totalQty: order.total_qty,
    status: order.status,
    cancelReason: order.cancel_reason,
    confirmedAt: order.confirmed_at,
    cancelledAt: order.cancelled_at,
  };
}

function AdminOrdersContent() {
  const searchParams = useSearchParams();
  const initialStatusParam = searchParams.get("status");
  const initialSearchParam = searchParams.get("search") || "";

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialSearchParam);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    initialStatusParam === "pending" ||
      initialStatusParam === "confirmed" ||
      initialStatusParam === "cancelled"
      ? initialStatusParam
      : "all"
  );
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<AdminOrder | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const [isWaSheetOpen, setIsWaSheetOpen] = useState(false);

  // Untuk download struk PNG per pesanan dari admin
  const [exportReceiptOrder, setExportReceiptOrder] =
    useState<OrderNote | null>(null);
  const [downloadingOrderId, setDownloadingOrderId] = useState<string | null>(
    null
  );
  const receiptRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const data = await fetchAdminOrders();
        if (!active) return;
        setOrders(data);
        setErrorMsg(null);
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Gagal memuat daftar pesanan. Pastikan migrasi SQL tabel orders sudah dijalankan."
        );
      } finally {
        if (active) setIsLoading(false);
      }
    }

    init();

    fetchStoreSettings()
      .then((s) => {
        if (active) setStoreSettings(s);
      })
      .catch(() => {});

    const unsubscribe = subscribeToAdminOrders(() => {
      fetchAdminOrders()
        .then((data) => {
          if (!active) return;
          setOrders(data);
          setErrorMsg(null);
        })
        .catch(() => {});
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const counts = useMemo(() => {
    let pending = 0;
    let confirmed = 0;
    let cancelled = 0;
    for (const o of orders) {
      if (o.status === "pending") pending++;
      else if (o.status === "confirmed") confirmed++;
      else if (o.status === "cancelled") cancelled++;
    }
    return { all: orders.length, pending, confirmed, cancelled };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const startOf7Days = new Date(startOfToday);
    startOf7Days.setDate(startOf7Days.getDate() - 6);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const customStartDate = customFrom
      ? new Date(`${customFrom}T00:00:00`)
      : null;
    const customEndDate = customTo ? new Date(`${customTo}T23:59:59.999`) : null;

    return orders.filter((order) => {
      if (statusFilter !== "all" && order.status !== statusFilter) {
        return false;
      }

      if (dateFilter !== "all") {
        const orderDate = new Date(order.created_at);
        if (!Number.isNaN(orderDate.getTime())) {
          if (dateFilter === "today" && orderDate < startOfToday) return false;
          if (dateFilter === "7d" && orderDate < startOf7Days) return false;
          if (dateFilter === "month" && orderDate < startOfMonth) return false;
          if (dateFilter === "custom") {
            if (customStartDate && orderDate < customStartDate) return false;
            if (customEndDate && orderDate > customEndDate) return false;
          }
        }
      }

      if (q) {
        const matchesMeta =
          order.order_code.toLowerCase().includes(q) ||
          order.buyer_name.toLowerCase().includes(q) ||
          order.buyer_phone.toLowerCase().includes(q) ||
          order.buyer_address.toLowerCase().includes(q) ||
          order.buyer_notes.toLowerCase().includes(q);
        const matchesItem = order.items.some(
          (i) =>
            i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)
        );
        if (!matchesMeta && !matchesItem) return false;
      }

      return true;
    });
  }, [orders, statusFilter, dateFilter, customFrom, customTo, searchQuery]);

  const filteredSummary = useMemo(() => {
    const activeTotal = filteredOrders
      .filter((o) => o.status !== "cancelled")
      .reduce((sum, o) => sum + o.total_amount, 0);
    return { count: filteredOrders.length, activeTotal };
  }, [filteredOrders]);

  const handleToggleConfirm = async (order: AdminOrder) => {
    if (updatingOrderId) return;
    const nextConfirmed = order.status !== "confirmed";
    const prevOrders = orders;

    setUpdatingOrderId(order.id);
    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id
          ? {
              ...o,
              status: nextConfirmed ? "confirmed" : "pending",
              cancel_reason: null,
              confirmed_at: nextConfirmed ? new Date().toISOString() : null,
              cancelled_at: null,
            }
          : o
      )
    );

    try {
      const updated = await setOrderConfirmation(order.id, nextConfirmed);
      setOrders((prev) =>
        prev.map((o) => (o.id === updated.id ? updated : o))
      );
      showToast(
        nextConfirmed
          ? `Pesanan #${order.order_code} dikonfirmasi!`
          : `Pesanan #${order.order_code} dikembalikan ke Menunggu.`
      );
    } catch (err) {
      setOrders(prevOrders);
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memperbarui status pesanan."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || isCancelling) return;

    if (!cancelReason.trim()) {
      setCancelError("Mohon tulis alasan pembatalan pesanan.");
      return;
    }

    setCancelError(null);
    setIsCancelling(true);
    try {
      const updated = await cancelAdminOrder(cancelTarget.id, cancelReason);
      setOrders((prev) =>
        prev.map((o) => (o.id === updated.id ? updated : o))
      );
      showToast(`Pesanan #${cancelTarget.order_code} dibatalkan.`);
      setCancelTarget(null);
      setCancelReason("");
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Gagal membatalkan pesanan."
      );
    } finally {
      setIsCancelling(false);
    }
  };

  const handleRestoreOrder = async (order: AdminOrder) => {
    if (updatingOrderId) return;
    setUpdatingOrderId(order.id);
    try {
      const updated = await restoreAdminOrderToPending(order.id);
      setOrders((prev) =>
        prev.map((o) => (o.id === updated.id ? updated : o))
      );
      showToast(`Pesanan #${order.order_code} dipulihkan ke Menunggu.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memulihkan pesanan."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleExportPdf = () => {
    if (filteredOrders.length === 0) return;

    const statusLabelMap: Record<StatusFilter, string> = {
      all: "Semua Status",
      pending: "Menunggu Konfirmasi",
      confirmed: "Dikonfirmasi",
      cancelled: "Dibatalkan",
    };

    const dateLabelMap: Record<DateFilter, string> = {
      all: "Semua Waktu",
      today: "Hari Ini",
      "7d": "7 Hari Terakhir",
      month: "Bulan Ini",
      custom: `${customFrom || "..."} s/d ${customTo || "..."}`,
    };

    const parts = [statusLabelMap[statusFilter], dateLabelMap[dateFilter]];
    if (searchQuery.trim()) {
      parts.push(`Cari: "${searchQuery.trim()}"`);
    }

    exportOrdersToPdf({
      orders: filteredOrders,
      filterSummary: parts.join(" • "),
    });
    showToast(`Export PDF berhasil (${filteredOrders.length} pesanan).`);
  };

  const handleDownloadOrderReceipt = async (order: AdminOrder) => {
    if (downloadingOrderId) return;
    setDownloadingOrderId(order.id);
    setExportReceiptOrder(toOrderNote(order));
    try {
      await new Promise((resolve) => setTimeout(resolve, 140));
      if (!receiptRef.current) {
        throw new Error("Template struk belum siap.");
      }
      const blob = await generateReceiptPngBlob(receiptRef.current);
      triggerDownloadBlob(blob, `Order-Notes-${order.order_code}.png`);
      showToast(`Struk #${order.order_code} berhasil diunduh.`);
    } catch {
      setErrorMsg("Gagal mengunduh struk PNG pesanan.");
    } finally {
      setDownloadingOrderId(null);
    }
  };

  return (
    <MobileShell className="bg-[#f9fafb]">
      <AdminTopBar
        title="Pesanan Masuk"
        subtitle={`${counts.all} total • ${counts.pending} menunggu konfirmasi`}
        pendingOrdersCount={counts.pending}
        onOpenWaSettings={() => setIsWaSheetOpen(true)}
        rightSlot={
          <button
            type="button"
            disabled={filteredOrders.length === 0}
            onClick={handleExportPdf}
            className="h-[34px] px-[12px] rounded-full bg-[#222222] hover:bg-[#111111] disabled:bg-[#e5e7eb] disabled:text-[#9ca3af] text-white font-semibold text-[12px] flex items-center gap-[5px] cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            <FileDown className="w-[14px] h-[14px]" />
            <span>Export PDF</span>
          </button>
        }
      >
        {/* Search Input */}
        <div className="relative flex items-center">
          <Search className="w-[16px] h-[16px] text-[#9ca3af] absolute left-[12px] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, WA, #ORD-..., atau produk/SKU..."
            className="w-full bg-[#f6f6f6] border border-transparent focus:border-[#ec4899] focus:bg-white focus:outline-none pl-[36px] pr-[34px] py-[9px] rounded-[14px] text-[13px] text-[#1f2937] placeholder:text-[#9ca3af] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Hapus pencarian"
              className="absolute right-[10px] text-[#9ca3af] hover:text-[#1f2937] cursor-pointer"
            >
              <X className="w-[15px] h-[15px]" />
            </button>
          )}
        </div>

        {/* Status Filter Pills */}
        <div className="flex items-center gap-[6px] overflow-x-auto no-scrollbar">
          {(
            [
              { id: "all", label: `Semua (${counts.all})` },
              { id: "pending", label: `Menunggu (${counts.pending})` },
              { id: "confirmed", label: `Dikonfirmasi (${counts.confirmed})` },
              { id: "cancelled", label: `Dibatalkan (${counts.cancelled})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-[11px] py-[6px] rounded-full text-[11.5px] whitespace-nowrap cursor-pointer transition-colors ${
                statusFilter === tab.id
                  ? "bg-[#ec4899] text-white font-semibold"
                  : "bg-[#f3f4f6] text-[#1f2937] font-medium hover:bg-[#e5e7eb]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Date Filter Row */}
        <div className="flex flex-col gap-[8px]">
          <div className="flex items-center gap-[6px] overflow-x-auto no-scrollbar">
            <Calendar className="w-[14px] h-[14px] text-[#9ca3af] shrink-0" />
            {(
              [
                { id: "all", label: "Semua Waktu" },
                { id: "today", label: "Hari Ini" },
                { id: "7d", label: "7 Hari" },
                { id: "month", label: "Bulan Ini" },
                { id: "custom", label: "Pilih Tanggal" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateFilter(opt.id)}
                className={`px-[10px] py-[4px] rounded-full text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                  dateFilter === opt.id
                    ? "bg-[#222222] text-white font-semibold"
                    : "bg-[#f9fafb] border border-[#e5e7eb] text-[#6b7280] font-medium"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {dateFilter === "custom" && (
            <div className="grid grid-cols-2 gap-[8px]">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="Dari tanggal"
                className="bg-[#f9fafb] border border-[#e5e7eb] focus:border-[#ec4899] focus:outline-none rounded-[10px] px-[10px] py-[6px] text-[12px] text-[#1f2937]"
              />
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="Sampai tanggal"
                className="bg-[#f9fafb] border border-[#e5e7eb] focus:border-[#ec4899] focus:outline-none rounded-[10px] px-[10px] py-[6px] text-[12px] text-[#1f2937]"
              />
            </div>
          )}
        </div>
      </AdminTopBar>

      {/* Main Orders List */}
      <main className="flex-1 px-[16px] pt-[12px] pb-[28px] flex flex-col gap-[10px]">
        {toastMsg && (
          <div className="bg-[#edfcf5] border border-[#a7f3d0] text-[#065f46] rounded-[12px] px-[12px] py-[8px] text-[12px] font-semibold">
            {toastMsg}
          </div>
        )}

        {errorMsg && (
          <div className="bg-[#fef2f2] border border-[#fecaca] text-[#dc2626] rounded-[14px] px-[12px] py-[10px] text-[12px]">
            {errorMsg}
          </div>
        )}

        {!isLoading && filteredOrders.length > 0 && (
          <div className="flex items-center justify-between text-[11.5px] text-[#6b7280] px-[2px]">
            <span>
              Menampilkan{" "}
              <strong className="text-[#1f2937]">{filteredSummary.count}</strong>{" "}
              pesanan
            </span>
            <span>
              Nilai aktif:{" "}
              <strong className="text-[#ec4899]">
                {formatRupiah(filteredSummary.activeTotal)}
              </strong>
            </span>
          </div>
        )}

        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="bg-white rounded-[18px] p-[14px] h-[160px] animate-pulse border border-[#e5e7eb]"
            />
          ))
        ) : filteredOrders.length === 0 ? (
          <div className="py-[56px] text-center flex flex-col items-center gap-[8px]">
            <p className="font-bold text-[15px] text-[#1f2937]">
              Tidak ada pesanan ditemukan
            </p>
            <p className="text-[12px] text-[#9ca3af] max-w-[260px]">
              Coba ubah filter status/tanggal atau tunggu pesanan baru masuk dari
              katalog.
            </p>
          </div>
        ) : (
          filteredOrders.map((order) => {
            const isConfirmed = order.status === "confirmed";
            const isCancelled = order.status === "cancelled";
            const isBusy = updatingOrderId === order.id;

            const waGreeting = `Halo Kak ${order.buyer_name}, terkait pesanan #${order.order_code} di Odiyuki Craft:`;
            const buyerWaHref = buildBuyerWhatsAppUrl(
              order.buyer_phone,
              waGreeting
            );

            return (
              <article
                key={order.id}
                className={`bg-white rounded-[18px] p-[14px] flex flex-col gap-[10px] shadow-[0px_1px_4px_rgba(0,0,0,0.03)] border ${
                  isConfirmed
                    ? "border-[#a7f3d0]"
                    : isCancelled
                    ? "border-[#fecaca]"
                    : "border-[#fde68a]"
                }`}
              >
                {/* Header Row */}
                <div className="flex items-start justify-between gap-[8px]">
                  <div className="flex flex-col gap-[3px] min-w-0">
                    <div className="flex items-center gap-[6px] flex-wrap">
                      <span className="font-bold text-[12.5px] text-[#ec4899]">
                        #{order.order_code}
                      </span>
                      <AdminOrderStatusBadge status={order.status} />
                    </div>
                    <span className="text-[11px] text-[#9ca3af]">
                      {formatOrderDate(order.created_at)}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={downloadingOrderId === order.id}
                    onClick={() => handleDownloadOrderReceipt(order)}
                    title="Download Struk PNG"
                    className="h-[28px] px-[9px] rounded-full bg-[#f6f6f6] hover:bg-[#fce7f3] text-[#4b5563] hover:text-[#ec4899] font-semibold text-[11px] flex items-center gap-[4px] cursor-pointer transition-colors shrink-0"
                  >
                    <Download className="w-[12px] h-[12px]" />
                    <span>
                      {downloadingOrderId === order.id ? "..." : "Struk"}
                    </span>
                  </button>
                </div>

                {/* Buyer Info */}
                <div className="flex items-start justify-between gap-[10px] bg-[#f9fafb] rounded-[12px] px-[10px] py-[8px]">
                  <div className="min-w-0 flex flex-col gap-[2px]">
                    <p className="font-bold text-[13px] text-[#1f2937] truncate">
                      {order.buyer_name}
                    </p>
                    <p className="text-[11.5px] text-[#6b7280]">
                      WA: {order.buyer_phone}
                    </p>
                    {order.buyer_address && (
                      <p className="text-[11px] text-[#6b7280] break-words">
                        Alamat: {order.buyer_address}
                      </p>
                    )}
                    {order.buyer_notes && (
                      <p className="text-[11px] text-[#6b7280] break-words">
                        Catatan: {order.buyer_notes}
                      </p>
                    )}
                  </div>
                  <a
                    href={buyerWaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-[30px] px-[10px] rounded-full bg-[#edfcf5] hover:bg-[#d1fae5] text-[#059669] font-bold text-[11px] flex items-center gap-[4px] shrink-0 transition-colors"
                  >
                    <MessageCircle className="w-[13px] h-[13px]" />
                    <span>Chat</span>
                  </a>
                </div>

                {/* Itemized List */}
                <div className="flex flex-col gap-[6px]">
                  {order.items.map((item, idx) => (
                    <div
                      key={`${order.id}-${item.productId}-${idx}`}
                      className="flex items-start justify-between gap-[8px] text-[12px]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1f2937] leading-[16px]">
                          • {item.name}
                        </p>
                        <p className="text-[11px] text-[#9ca3af] pl-[9px]">
                          [{item.sku}] • {item.qty}x @{" "}
                          {formatRupiah(item.price)}
                        </p>
                      </div>
                      <span className="font-bold text-[#1f2937] whitespace-nowrap shrink-0">
                        {formatRupiah(item.price * item.qty)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Total */}
                <div className="pt-[8px] border-t border-dashed border-[#e5e7eb] flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-[#6b7280]">
                    Total ({order.total_qty} pcs)
                  </span>
                  <span className="font-bold text-[15px] text-[#ec4899]">
                    {formatRupiah(order.total_amount)}
                  </span>
                </div>

                {/* Cancel Reason Box */}
                {isCancelled && (
                  <div className="bg-[#fef2f2] border border-[#fecaca] rounded-[12px] px-[10px] py-[8px]">
                    <p className="font-bold text-[10.5px] uppercase tracking-wide text-[#dc2626]">
                      Alasan Pembatalan
                    </p>
                    <p className="text-[12px] text-[#7f1d1d] mt-[2px] break-words">
                      {order.cancel_reason || "-"}
                    </p>
                  </div>
                )}

                {/* Controls: Toggle Konfirmasi & Batalkan */}
                <div className="pt-[8px] border-t border-[#f3f4f6] flex items-center justify-between gap-[10px]">
                  {!isCancelled ? (
                    <>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isConfirmed}
                        disabled={isBusy}
                        onClick={() => handleToggleConfirm(order)}
                        className="flex items-center gap-[8px] cursor-pointer disabled:opacity-60"
                      >
                        <span
                          className={`w-[42px] h-[24px] rounded-full p-[3px] transition-colors flex items-center shrink-0 ${
                            isConfirmed ? "bg-[#10b981]" : "bg-[#d1d5db]"
                          }`}
                        >
                          <span
                            className={`w-[18px] h-[18px] rounded-full bg-white shadow-sm transition-transform ${
                              isConfirmed
                                ? "translate-x-[18px]"
                                : "translate-x-0"
                            }`}
                          />
                        </span>
                        <span
                          className={`text-[12px] font-bold ${
                            isConfirmed ? "text-[#059669]" : "text-[#4b5563]"
                          }`}
                        >
                          {isConfirmed
                            ? "Pesanan Dikonfirmasi"
                            : "Konfirmasi Pesanan"}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setCancelTarget(order);
                          setCancelReason("");
                          setCancelError(null);
                        }}
                        className="h-[32px] px-[10px] rounded-[10px] bg-[#fef2f2] hover:bg-[#fee2e2] text-[#dc2626] font-bold text-[11.5px] flex items-center gap-[4px] cursor-pointer transition-colors shrink-0"
                      >
                        <Ban className="w-[13px] h-[13px]" />
                        <span>Batalkan</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRestoreOrder(order)}
                      className="w-full h-[36px] rounded-[12px] bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#1f2937] font-bold text-[12px] flex items-center justify-center gap-[6px] cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-[14px] h-[14px]" />
                      <span>Pulihkan ke Menunggu Konfirmasi</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </main>

      {/* Bottom Sheet Alasan Pembatalan */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#121726]/55">
          <div className="w-full max-w-[480px] bg-white rounded-t-[24px] px-[16px] pt-[12px] pb-[24px] shadow-[0px_-8px_32px_rgba(0,0,0,0.18)] flex flex-col gap-[14px]">
            <div className="w-[40px] h-[4px] bg-[#e5e7eb] rounded-full mx-auto" />

            <div className="flex items-start justify-between gap-[8px]">
              <div>
                <h2 className="font-bold text-[17px] leading-[22px] text-[#1f2937]">
                  Batalkan Pesanan #{cancelTarget.order_code}
                </h2>
                <p className="text-[12px] text-[#9ca3af] mt-[2px]">
                  Alasan ini akan tampil real-time di halaman pesanan{" "}
                  <strong className="text-[#1f2937]">
                    {cancelTarget.buyer_name}
                  </strong>
                  .
                </p>
              </div>
              <button
                type="button"
                disabled={isCancelling}
                onClick={() => setCancelTarget(null)}
                aria-label="Tutup"
                className="w-[32px] h-[32px] rounded-full bg-[#f6f6f6] flex items-center justify-center cursor-pointer"
              >
                <X className="w-[16px] h-[16px] text-[#1f2937]" />
              </button>
            </div>

            {/* Quick Chips Alasan */}
            <div className="flex flex-wrap gap-[6px]">
              {QUICK_CANCEL_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setCancelReason(preset);
                    setCancelError(null);
                  }}
                  className={`px-[10px] py-[6px] rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                    cancelReason === preset
                      ? "bg-[#dc2626] text-white"
                      : "bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#374151]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <form
              onSubmit={handleConfirmCancel}
              className="flex flex-col gap-[12px]"
            >
              <div className="flex flex-col gap-[6px]">
                <label
                  htmlFor="cancel-reason-input"
                  className="font-semibold text-[12px] text-[#1f2937]"
                >
                  Alasan Pembatalan *
                </label>
                <textarea
                  id="cancel-reason-input"
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => {
                    setCancelReason(e.target.value);
                    if (cancelError) setCancelError(null);
                  }}
                  placeholder="Contoh: Maaf Kak, stok Moonlight Sonata sedang habis."
                  className="bg-[#f9fafb] border border-[#e5e7eb] focus:border-[#dc2626] focus:outline-none px-[12px] py-[10px] rounded-[14px] text-[13px] text-[#1f2937] placeholder:text-[#9ca3af] resize-none"
                />
                {cancelError && (
                  <p className="text-[11px] font-semibold text-[#dc2626]">
                    {cancelError}
                  </p>
                )}
              </div>

              <div className="flex gap-[10px]">
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => setCancelTarget(null)}
                  className="flex-1 h-[44px] bg-[#f3f4f6] text-[#1f2937] font-bold text-[13px] rounded-[14px] cursor-pointer"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={isCancelling}
                  className="flex-1 h-[44px] bg-[#dc2626] hover:bg-[#b91c1c] disabled:opacity-70 text-white font-bold text-[13px] rounded-[14px] cursor-pointer"
                >
                  {isCancelling ? "Memproses..." : "Batalkan Pesanan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <WhatsAppSettingsSheet
        isOpen={isWaSheetOpen}
        currentSettings={storeSettings}
        onClose={() => setIsWaSheetOpen(false)}
        onSaved={(nextSettings) => setStoreSettings(nextSettings)}
      />

      <HiddenReceiptTemplate
        order={exportReceiptOrder}
        receiptRef={receiptRef}
      />
    </MobileShell>
  );
}

export default function AdminOrdersPage() {
  return (
    <AdminAuthGuard>
      <Suspense fallback={<OrdersPageSkeleton />}>
        <AdminOrdersContent />
      </Suspense>
    </AdminAuthGuard>
  );
}
