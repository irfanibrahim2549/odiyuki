"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  MessageCircle,
  XCircle,
} from "lucide-react";
import { MobileShell } from "@/components/MobileShell";
import { ReceiptCard } from "@/components/ReceiptCard";
import { HiddenReceiptTemplate } from "@/components/HiddenReceiptTemplate";
import { fetchStoreSettings } from "@/lib/catalog-service";
import { formatOrderDate } from "@/lib/format";
import {
  fetchOrderStatusByCode,
  subscribeToOrderStatus,
} from "@/lib/order-service";
import {
  generateReceiptPngBlob,
  openWhatsAppOrderConfirmation,
} from "@/lib/receipt-export";
import { DEFAULT_STORE_SETTINGS, triggerDownloadBlob } from "@/lib/whatsapp";
import { useVisitorStore } from "@/store/useVisitorStore";
import type { OrderStatus, StoreSettings } from "@/types";

function OrderReceiptSkeleton() {
  return (
    <MobileShell className="bg-[#f6f6f6]">
      <div className="bg-white px-[16px] pt-[14px] pb-[12px] flex items-center gap-[12px]">
        <div className="w-[38px] h-[38px] rounded-full bg-[#f3f4f6] animate-pulse" />
        <div className="h-[24px] w-[190px] bg-[#f3f4f6] rounded animate-pulse" />
      </div>
      <div className="p-[16px] flex flex-col gap-[12px]">
        <div className="h-[132px] bg-white rounded-[20px] animate-pulse" />
        <div className="h-[360px] bg-white rounded-[20px] animate-pulse" />
      </div>
    </MobileShell>
  );
}

function OrderReceiptPreviewContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const orderId = searchParams.get("id");
  const justCreated = searchParams.get("justCreated") === "1";
  const autoCopied = searchParams.get("copied") === "1";

  const savedOrders = useVisitorStore((s) => s.savedOrders);
  const hasHydrated = useVisitorStore((s) => s.hasHydrated);
  const updateOrderStatus = useVisitorStore((s) => s.updateOrderStatus);

  const receiptRef = useRef<HTMLDivElement | null>(null);
  const [isProcessing, setIsProcessing] = useState<"wa" | "download" | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );

  const order = useMemo(
    () =>
      orderId ? savedOrders.find((o) => o.orderId === orderId) || null : null,
    [savedOrders, orderId]
  );

  const [liveStatus, setLiveStatus] = useState<{
    status: OrderStatus;
    cancelReason: string | null;
    confirmedAt: string | null;
    cancelledAt: string | null;
  } | null>(null);

  const effectiveStatus: OrderStatus =
    liveStatus?.status || order?.status || "pending";
  const effectiveCancelReason =
    liveStatus !== null
      ? liveStatus.cancelReason
      : order?.cancelReason || null;
  const effectiveConfirmedAt =
    liveStatus !== null ? liveStatus.confirmedAt : order?.confirmedAt || null;
  const effectiveCancelledAt =
    liveStatus !== null ? liveStatus.cancelledAt : order?.cancelledAt || null;

  // Muat nomor WA Owner aktif
  useEffect(() => {
    let active = true;
    fetchStoreSettings()
      .then((settings) => {
        if (active) setStoreSettings(settings);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Sinkronisasi status order (initial fetch + Supabase Realtime + refresh saat tab aktif kembali)
  useEffect(() => {
    if (!orderId) return;
    let active = true;

    const applySnapshot = (snapshot: {
      status: OrderStatus;
      cancel_reason: string | null;
      confirmed_at: string | null;
      cancelled_at: string | null;
    }) => {
      if (!active) return;
      setLiveStatus({
        status: snapshot.status,
        cancelReason: snapshot.cancel_reason,
        confirmedAt: snapshot.confirmed_at,
        cancelledAt: snapshot.cancelled_at,
      });
      updateOrderStatus(orderId, {
        status: snapshot.status,
        cancelReason: snapshot.cancel_reason,
        confirmedAt: snapshot.confirmed_at,
        cancelledAt: snapshot.cancelled_at,
      });
    };

    const syncNow = () => {
      fetchOrderStatusByCode(orderId)
        .then((snap) => {
          if (snap) applySnapshot(snap);
        })
        .catch(() => {});
    };

    syncNow();
    const unsubscribe = subscribeToOrderStatus(orderId, applySnapshot);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncNow();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      unsubscribe();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [orderId, updateOrderStatus]);

  const handleConfirmWhatsApp = async () => {
    if (!order || isProcessing) return;
    setIsProcessing("wa");
    setStatusMessage(null);
    try {
      const result = await openWhatsAppOrderConfirmation(
        order,
        storeSettings.owner_wa_phone,
        receiptRef.current
      );
      if (result.copiedImage) {
        setStatusMessage(
          "Chat WhatsApp dibuka! Gambar struk juga disalin — tekan Ctrl+V di chat jika perlu."
        );
      } else {
        setStatusMessage(
          "Chat WhatsApp dibuka! Jangan lupa lampirkan gambar struk yang sudah terunduh."
        );
      }
      setTimeout(() => setStatusMessage(null), 4500);
    } catch {
      setStatusMessage("Gagal membuka WhatsApp. Silakan coba lagi.");
    } finally {
      setIsProcessing(null);
    }
  };

  const handleDownload = async () => {
    if (!order || !receiptRef.current || isProcessing) return;
    setIsProcessing("download");
    setStatusMessage(null);
    try {
      const blob = await generateReceiptPngBlob(receiptRef.current);
      triggerDownloadBlob(blob, `Order-Notes-${order.orderId}.png`);
      setStatusMessage("Gambar struk berhasil diunduh.");
      setTimeout(() => setStatusMessage(null), 2500);
    } catch {
      setStatusMessage("Gagal mengunduh gambar struk.");
    } finally {
      setIsProcessing(null);
    }
  };

  const pageTitle =
    effectiveStatus === "confirmed"
      ? "Pesanan Dikonfirmasi"
      : effectiveStatus === "cancelled"
      ? "Pesanan Dibatalkan"
      : "Menunggu Konfirmasi";

  if (!hasHydrated) {
    return <OrderReceiptSkeleton />;
  }

  if (!order) {
    return (
      <MobileShell>
        <header className="flex items-center gap-[12px] px-[16px] pt-[14px] pb-[12px]">
          <button
            type="button"
            onClick={() => router.push("/orders")}
            className="bg-[#f6f6f6] flex items-center justify-center rounded-full w-[38px] h-[38px] cursor-pointer"
          >
            <img
              src="/assets/icons/back.svg"
              alt="Kembali"
              width={20}
              height={20}
              className="w-[20px] h-[20px]"
            />
          </button>
          <h1 className="font-bold text-[20px] leading-[28px] text-[#1f2937]">
            Detail Pesanan
          </h1>
        </header>
        <main className="flex-1 flex flex-col items-center justify-center text-center px-[24px] gap-[12px]">
          <p className="font-bold text-[16px] text-[#1f2937]">
            Struk pesanan tidak ditemukan
          </p>
          <Link
            href="/orders"
            className="bg-[#ec4899] text-white font-bold text-[14px] px-[20px] py-[12px] rounded-[16px]"
          >
            Kembali ke Riwayat
          </Link>
        </main>
      </MobileShell>
    );
  }

  return (
    <MobileShell className="bg-[#f6f6f6]">
      <header className="sticky top-0 z-20 bg-white border-b border-[#f3f4f6] flex items-center justify-between gap-[12px] px-[16px] pt-[14px] pb-[12px]">
        <div className="flex items-center gap-[12px] min-w-0">
          <button
            type="button"
            onClick={() => router.push("/orders")}
            aria-label="Kembali ke riwayat"
            className="bg-[#f6f6f6] hover:bg-[#eeeeee] flex items-center justify-center rounded-full w-[38px] h-[38px] cursor-pointer transition-colors shrink-0"
          >
            <img
              src="/assets/icons/back.svg"
              alt="Kembali"
              width={20}
              height={20}
              className="w-[20px] h-[20px]"
            />
          </button>
          <h1 className="font-bold text-[19px] leading-[26px] text-[#1f2937] truncate">
            {pageTitle}
          </h1>
        </div>

        <span
          className={`inline-flex items-center gap-[5px] px-[9px] py-[4px] rounded-full text-[10px] font-bold shrink-0 ${
            effectiveStatus === "confirmed"
              ? "bg-[#edfcf5] text-[#059669]"
              : effectiveStatus === "cancelled"
              ? "bg-[#fef2f2] text-[#dc2626]"
              : "bg-[#fef3c7] text-[#b45309]"
          }`}
        >
          <span
            className={`w-[6px] h-[6px] rounded-full ${
              effectiveStatus === "confirmed"
                ? "bg-[#10b981]"
                : effectiveStatus === "cancelled"
                ? "bg-[#ef4444]"
                : "bg-[#f59e0b] animate-pulse"
            }`}
          />
          {effectiveStatus === "confirmed"
            ? "Sukses"
            : effectiveStatus === "cancelled"
            ? "Dibatalkan"
            : "Pending"}
        </span>
      </header>

      <main className="flex-1 px-[16px] py-[14px] flex flex-col gap-[12px]">
        {/* Hero Status Card */}
        {effectiveStatus === "pending" && (
          <section className="bg-white border border-[#fde68a] rounded-[20px] p-[16px] flex flex-col items-center text-center gap-[10px] shadow-[0px_2px_8px_rgba(245,158,11,0.08)]">
            <div className="w-[54px] h-[54px] rounded-full bg-[#fef3c7] text-[#d97706] flex items-center justify-center">
              <Clock className="w-[28px] h-[28px]" />
            </div>
            <div className="flex flex-col gap-[3px]">
              <h2 className="font-bold text-[18px] leading-[24px] text-[#1f2937]">
                Menunggu Konfirmasi
              </h2>
              <p className="text-[12px] leading-[17px] text-[#6b7280]">
                Status halaman ini akan berubah otomatis setelah admin
                mengonfirmasi pesananmu.
              </p>
            </div>

            {/* Highlight Pesan Penting */}
            <div className="w-full bg-[#fffbeb] border border-[#fcd34d] rounded-[14px] p-[12px] text-left flex items-start gap-[10px]">
              <AlertTriangle className="w-[18px] h-[18px] text-[#d97706] shrink-0 mt-[1px]" />
              <div className="flex flex-col gap-[4px]">
                <p className="font-bold text-[12px] leading-[16px] text-[#92400e]">
                  Penting: Konfirmasi Pesanan ke WhatsApp
                </p>
                <p className="text-[11.5px] leading-[16px] text-[#92400e]/90">
                  Pesananmu <strong>belum diproses</strong> sebelum kamu
                  mengirim konfirmasi ke WhatsApp Admin (
                  <strong>{storeSettings.owner_wa_display}</strong>).
                  {justCreated
                    ? autoCopied
                      ? " Gambar struk sudah otomatis terunduh & disalin ke clipboard — langsung klik tombol di bawah lalu tempel (Ctrl+V) atau lampirkan struknya."
                      : " Gambar struk sudah otomatis terunduh — klik tombol di bawah lalu lampirkan gambar struk di chat WhatsApp."
                    : " Klik tombol Konfirmasi ke WhatsApp di bawah dan lampirkan gambar struk pesananmu."}
                </p>
              </div>
            </div>
          </section>
        )}

        {effectiveStatus === "confirmed" && (
          <section className="bg-white border border-[#a7f3d0] rounded-[20px] p-[16px] flex flex-col items-center text-center gap-[8px] shadow-[0px_2px_8px_rgba(16,185,129,0.08)]">
            <div className="w-[54px] h-[54px] rounded-full bg-[#d1fae5] text-[#059669] flex items-center justify-center">
              <CheckCircle2 className="w-[28px] h-[28px]" />
            </div>
            <div className="flex flex-col gap-[3px]">
              <h2 className="font-bold text-[18px] leading-[24px] text-[#065f46]">
                Pesanan Dikonfirmasi!
              </h2>
              <p className="text-[12px] leading-[17px] text-[#047857]">
                Terima kasih! Admin sudah mengonfirmasi pesananmu
                {effectiveConfirmedAt
                  ? ` pada ${formatOrderDate(effectiveConfirmedAt)}.`
                  : " dan sedang memprosesnya."}
              </p>
            </div>
          </section>
        )}

        {effectiveStatus === "cancelled" && (
          <section className="bg-white border border-[#fecaca] rounded-[20px] p-[16px] flex flex-col items-center text-center gap-[10px] shadow-[0px_2px_8px_rgba(239,68,68,0.08)]">
            <div className="w-[54px] h-[54px] rounded-full bg-[#fee2e2] text-[#dc2626] flex items-center justify-center">
              <XCircle className="w-[28px] h-[28px]" />
            </div>
            <div className="flex flex-col gap-[3px]">
              <h2 className="font-bold text-[18px] leading-[24px] text-[#991b1b]">
                Pesanan Dibatalkan
              </h2>
              {effectiveCancelledAt && (
                <p className="text-[11px] text-[#9ca3af]">
                  Dibatalkan pada {formatOrderDate(effectiveCancelledAt)}
                </p>
              )}
            </div>

            <div className="w-full bg-[#fef2f2] border border-[#fecaca] rounded-[14px] p-[12px] text-left">
              <p className="font-bold text-[11px] uppercase tracking-wide text-[#dc2626]">
                Alasan Pembatalan
              </p>
              <p className="text-[12.5px] leading-[18px] text-[#7f1d1d] mt-[3px] break-words">
                {effectiveCancelReason || "Pesanan dibatalkan oleh admin."}
              </p>
            </div>
          </section>
        )}

        {/* Struk Order Notes */}
        <ReceiptCard order={order} />

        {statusMessage && (
          <div className="bg-[#edfcf5] border border-[#a7f3d0] text-[#065f46] text-[12px] font-semibold text-center px-[12px] py-[9px] rounded-[12px]">
            {statusMessage}
          </div>
        )}
      </main>

      {/* Sticky Bottom CTA */}
      <footer className="sticky bottom-0 z-20 bg-white px-[16px] pt-[12px] pb-[14px] shadow-[0px_-4px_16px_0px_rgba(0,0,0,0.08)] flex flex-col gap-[8px]">
        {effectiveStatus === "pending" ? (
          <>
            <button
              type="button"
              disabled={Boolean(isProcessing)}
              onClick={handleConfirmWhatsApp}
              className="w-full h-[48px] bg-[#16a34a] hover:bg-[#15803d] disabled:opacity-70 text-white font-bold text-[14px] leading-[20px] rounded-[16px] flex items-center justify-center gap-[8px] cursor-pointer transition-colors"
            >
              <MessageCircle className="w-[18px] h-[18px]" />
              <span>
                {isProcessing === "wa"
                  ? "Membuka WhatsApp..."
                  : "Konfirmasi ke WhatsApp"}
              </span>
            </button>
            <button
              type="button"
              disabled={Boolean(isProcessing)}
              onClick={handleDownload}
              className="w-full h-[44px] bg-[#fce7f3] hover:bg-[#fbcfe8] disabled:opacity-70 text-[#ec4899] font-bold text-[13px] leading-[20px] rounded-[16px] flex items-center justify-center gap-[7px] cursor-pointer transition-colors"
            >
              <Download className="w-[16px] h-[16px]" />
              <span>
                {isProcessing === "download"
                  ? "Mengunduh PNG..."
                  : "Download Ulang Gambar Struk"}
              </span>
            </button>
          </>
        ) : effectiveStatus === "confirmed" ? (
          <>
            <button
              type="button"
              disabled={Boolean(isProcessing)}
              onClick={handleDownload}
              className="w-full h-[48px] bg-[#ec4899] hover:bg-[#db2777] disabled:opacity-70 text-white font-bold text-[14px] leading-[20px] rounded-[16px] flex items-center justify-center gap-[8px] cursor-pointer transition-colors"
            >
              <Download className="w-[17px] h-[17px]" />
              <span>
                {isProcessing === "download"
                  ? "Mengunduh PNG..."
                  : "Download Gambar Struk"}
              </span>
            </button>
            <button
              type="button"
              disabled={Boolean(isProcessing)}
              onClick={handleConfirmWhatsApp}
              className="w-full h-[44px] bg-[#edfcf5] hover:bg-[#d1fae5] disabled:opacity-70 text-[#059669] font-bold text-[13px] leading-[20px] rounded-[16px] flex items-center justify-center gap-[7px] cursor-pointer transition-colors"
            >
              <MessageCircle className="w-[16px] h-[16px]" />
              <span>Hubungi Admin di WhatsApp</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={Boolean(isProcessing)}
              onClick={handleConfirmWhatsApp}
              className="w-full h-[48px] bg-[#222222] hover:bg-[#111111] disabled:opacity-70 text-white font-bold text-[14px] leading-[20px] rounded-[16px] flex items-center justify-center gap-[8px] cursor-pointer transition-colors"
            >
              <MessageCircle className="w-[17px] h-[17px]" />
              <span>Hubungi Admin di WhatsApp</span>
            </button>
            <Link
              href="/"
              className="w-full h-[44px] bg-[#fce7f3] hover:bg-[#fbcfe8] text-[#ec4899] font-bold text-[13px] leading-[20px] rounded-[16px] flex items-center justify-center transition-colors"
            >
              Belanja Lagi di Katalog
            </Link>
          </>
        )}
      </footer>

      <HiddenReceiptTemplate order={order} receiptRef={receiptRef} />
    </MobileShell>
  );
}

export default function OrderReceiptPreviewPage() {
  return (
    <Suspense fallback={<OrderReceiptSkeleton />}>
      <OrderReceiptPreviewContent />
    </Suspense>
  );
}
