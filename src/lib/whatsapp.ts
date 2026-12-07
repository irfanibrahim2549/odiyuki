import type { OrderNote, StoreSettings } from "@/types";
import { formatRupiah } from "./format";

export const OWNER_WA_PHONE =
  process.env.NEXT_PUBLIC_OWNER_WA_PHONE?.trim() || "6281298765432";

export const OWNER_WA_DISPLAY =
  process.env.NEXT_PUBLIC_OWNER_WA_DISPLAY?.trim() || "0812-9876-5432";

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  owner_wa_phone: OWNER_WA_PHONE,
  owner_wa_display: OWNER_WA_DISPLAY,
};

export function normalizeWhatsAppInput(rawInput: string): StoreSettings {
  const digitsOnly = rawInput.replace(/[^0-9]/g, "");
  if (digitsOnly.length < 9 || digitsOnly.length > 15) {
    throw new Error("Nomor WhatsApp harus terdiri dari 9–15 digit angka.");
  }

  let waPhone = digitsOnly;
  if (waPhone.startsWith("0")) {
    waPhone = `62${waPhone.slice(1)}`;
  } else if (!waPhone.startsWith("62") && waPhone.startsWith("8")) {
    waPhone = `62${waPhone}`;
  }

  const localDigits = waPhone.startsWith("62")
    ? `0${waPhone.slice(2)}`
    : waPhone;
  const formattedLocal = localDigits.replace(
    /^(\d{4})(\d{4})(\d+)$/,
    "$1-$2-$3"
  );

  return {
    owner_wa_phone: waPhone,
    owner_wa_display: formattedLocal,
  };
}

export function normalizePhoneForWhatsAppLink(rawPhone: string): string {
  const digitsOnly = rawPhone.replace(/[^0-9]/g, "");
  if (!digitsOnly) return "";
  if (digitsOnly.startsWith("0")) return `62${digitsOnly.slice(1)}`;
  if (!digitsOnly.startsWith("62") && digitsOnly.startsWith("8")) {
    return `62${digitsOnly}`;
  }
  return digitsOnly;
}

export function buildOrderSummaryText(order: OrderNote): string {
  const addressText = order.buyerInfo.address?.trim() || "-";
  const notesText = order.buyerInfo.notes?.trim() || "-";

  const itemLines = order.items.map(
    (item) =>
      `• *${item.name}* (${item.sku}) — ${item.qty}x (${formatRupiah(
        item.price * item.qty
      )})`
  );

  return [
    "Halo Kak, saya mau konfirmasi pesanan berikut (gambar Order Notes terlampir):",
    `No. Order: #${order.orderId}`,
    "",
    "Detail Pesanan:",
    ...itemLines,
    "",
    `Total Item: ${order.totalQty} pcs`,
    `Total Pembayaran: ${formatRupiah(order.totalAmount)}`,
    "",
    "Data Pembeli:",
    `Nama: ${order.buyerInfo.name}`,
    `No. WA: ${order.buyerInfo.phone}`,
    `Alamat: ${addressText}`,
    `Catatan: ${notesText}`,
  ].join("\n");
}

export function buildWhatsAppUrl(
  summaryText: string,
  ownerPhone?: string
): string {
  const target = (ownerPhone || OWNER_WA_PHONE).replace(/[^0-9]/g, "");
  return `https://wa.me/${target}?text=${encodeURIComponent(summaryText)}`;
}

export function buildBuyerWhatsAppUrl(
  buyerPhone: string,
  message?: string
): string {
  const target = normalizePhoneForWhatsAppLink(buyerPhone);
  if (!target) return "#";
  if (!message) return `https://wa.me/${target}`;
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`;
}

export function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
