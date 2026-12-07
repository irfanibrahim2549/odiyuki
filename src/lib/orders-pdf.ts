import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { AdminOrder, OrderStatus } from "@/types";
import { formatOrderDate, formatRupiah } from "./format";

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Menunggu Konfirmasi",
  confirmed: "Dikonfirmasi",
  cancelled: "Dibatalkan",
};

interface ExportOrdersPdfOptions {
  orders: AdminOrder[];
  filterSummary?: string;
}

export function exportOrdersToPdf({
  orders,
  filterSummary = "Semua Pesanan",
}: ExportOrdersPdfOptions): void {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const now = new Date();
  const dateStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(31, 41, 55);
  doc.text("Odiyuki Craft — Laporan Daftar Pesanan", 14, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(107, 114, 128);
  doc.text(
    `Filter: ${filterSummary}   |   Dicetak: ${formatOrderDate(
      now.toISOString()
    )}`,
    14,
    21
  );

  // Summary metrics
  const pendingCount = orders.filter((o) => o.status === "pending").length;
  const confirmedOrders = orders.filter((o) => o.status === "confirmed");
  const cancelledCount = orders.filter((o) => o.status === "cancelled").length;
  const confirmedRevenue = confirmedOrders.reduce(
    (sum, o) => sum + o.total_amount,
    0
  );
  const activeRevenue = orders
    .filter((o) => o.status !== "cancelled")
    .reduce((sum, o) => sum + o.total_amount, 0);

  doc.setFillColor(252, 231, 243);
  doc.roundedRect(14, 25, 269, 13, 2, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(157, 23, 77);
  doc.text(
    `Total Order: ${orders.length}   |   Menunggu: ${pendingCount}   |   Dikonfirmasi: ${confirmedOrders.length}   |   Dibatalkan: ${cancelledCount}`,
    18,
    30.5
  );
  doc.setTextColor(31, 41, 55);
  doc.text(
    `Omzet Terkonfirmasi: ${formatRupiah(
      confirmedRevenue
    )}   |   Total Nilai Pesanan Aktif: ${formatRupiah(activeRevenue)}`,
    18,
    35.5
  );

  const tableRows = orders.map((order, idx) => {
    const buyerLines = [
      order.buyer_name,
      `WA: ${order.buyer_phone}`,
      order.buyer_address ? `Alamat: ${order.buyer_address}` : null,
      order.buyer_notes ? `Catatan: ${order.buyer_notes}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const itemLines =
      order.items.length > 0
        ? order.items
            .map(
              (item) =>
                `• ${item.name} [${item.sku}] — ${item.qty}x (${formatRupiah(
                  item.price * item.qty
                )})`
            )
            .join("\n")
        : "-";

    const statusLines = [
      STATUS_LABEL[order.status],
      order.status === "confirmed" && order.confirmed_at
        ? formatOrderDate(order.confirmed_at)
        : null,
      order.status === "cancelled" && order.cancel_reason
        ? `Alasan: ${order.cancel_reason}`
        : null,
    ]
      .filter(Boolean)
      .join("\n");

    return [
      String(idx + 1),
      `#${order.order_code}\n${formatOrderDate(order.created_at)}`,
      buyerLines,
      itemLines,
      `${order.total_qty} pcs\n${formatRupiah(order.total_amount)}`,
      statusLines,
    ];
  });

  autoTable(doc, {
    startY: 42,
    head: [
      [
        "No",
        "Kode & Waktu",
        "Data Pembeli",
        "Rincian Item Produk",
        "Total",
        "Status",
      ],
    ],
    body: tableRows,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [31, 41, 55],
      valign: "top",
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [236, 72, 153],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [249, 250, 251],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 34 },
      2: { cellWidth: 55 },
      3: { cellWidth: 102 },
      4: { cellWidth: 28, halign: "right" },
      5: { cellWidth: 40 },
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(156, 163, 175);
      doc.text(
        `Odiyuki Craft • Halaman ${data.pageNumber} dari ${pageCount}`,
        14,
        doc.internal.pageSize.getHeight() - 8
      );
    },
  });

  doc.save(`Laporan-Pesanan-Odiyuki-${dateStamp}.pdf`);
}
