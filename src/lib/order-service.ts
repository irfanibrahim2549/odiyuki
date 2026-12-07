import { getSupabaseBrowserClient } from "./supabase/client";
import { isSupabaseConfigured } from "./supabase/config";
import type {
  AdminOrder,
  CartItem,
  OrderNote,
  OrderStatus,
  OrderStatusSnapshot,
} from "@/types";

const DEMO_ORDERS_KEY = "odiyuki-demo-orders";

function readDemoOrders(): AdminOrder[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DEMO_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AdminOrder[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeDemoOrders(orders: AdminOrder[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DEMO_ORDERS_KEY, JSON.stringify(orders));
}

function normalizeStatus(raw: unknown): OrderStatus {
  if (raw === "confirmed" || raw === "cancelled" || raw === "pending") {
    return raw;
  }
  return "pending";
}

interface RawOrderRow {
  id: string;
  order_code: string;
  buyer_name: string;
  buyer_phone: string;
  buyer_address: string | null;
  buyer_notes: string | null;
  items: CartItem[] | null;
  total_qty: number;
  total_amount: number;
  status: string;
  cancel_reason: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at?: string;
}

function mapAdminOrder(row: RawOrderRow): AdminOrder {
  return {
    id: row.id,
    order_code: row.order_code,
    buyer_name: row.buyer_name,
    buyer_phone: row.buyer_phone,
    buyer_address: row.buyer_address || "",
    buyer_notes: row.buyer_notes || "",
    items: Array.isArray(row.items) ? row.items : [],
    total_qty: Number(row.total_qty) || 0,
    total_amount: Number(row.total_amount) || 0,
    status: normalizeStatus(row.status),
    cancel_reason: row.cancel_reason || null,
    confirmed_at: row.confirmed_at || null,
    cancelled_at: row.cancelled_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

interface RawOrderStatusRow {
  order_code: string;
  status: string;
  cancel_reason: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  updated_at?: string;
}

function mapOrderStatus(row: RawOrderStatusRow): OrderStatusSnapshot {
  return {
    order_code: row.order_code,
    status: normalizeStatus(row.status),
    cancel_reason: row.cancel_reason || null,
    confirmed_at: row.confirmed_at || null,
    cancelled_at: row.cancelled_at || null,
    updated_at: row.updated_at,
  };
}

export async function submitOrderToBackend(
  order: OrderNote
): Promise<{ synced: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    const existing = readDemoOrders();
    const record: AdminOrder = {
      id: `demo-order-${Date.now()}`,
      order_code: order.orderId,
      buyer_name: order.buyerInfo.name,
      buyer_phone: order.buyerInfo.phone,
      buyer_address: order.buyerInfo.address || "",
      buyer_notes: order.buyerInfo.notes || "",
      items: order.items,
      total_qty: order.totalQty,
      total_amount: order.totalAmount,
      status: "pending",
      cancel_reason: null,
      confirmed_at: null,
      cancelled_at: null,
      created_at: order.createdAt,
      updated_at: order.createdAt,
    };
    writeDemoOrders([record, ...existing]);
    return { synced: true };
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { synced: false, error: "Supabase client tidak tersedia." };

  // Tanpa .select() agar tetap lolos RLS anon INSERT-only
  const { error } = await supabase.from("orders").insert({
    order_code: order.orderId,
    buyer_name: order.buyerInfo.name,
    buyer_phone: order.buyerInfo.phone,
    buyer_address: order.buyerInfo.address || "",
    buyer_notes: order.buyerInfo.notes || "",
    items: order.items,
    total_qty: order.totalQty,
    total_amount: order.totalAmount,
    status: "pending",
  });

  if (error) {
    console.warn("Gagal menyimpan pesanan ke Supabase:", error.message);
    return { synced: false, error: error.message };
  }

  return { synced: true };
}

export async function fetchOrderStatusByCode(
  orderCode: string
): Promise<OrderStatusSnapshot | null> {
  if (!orderCode) return null;

  if (!isSupabaseConfigured()) {
    const found = readDemoOrders().find((o) => o.order_code === orderCode);
    if (!found) return null;
    return {
      order_code: found.order_code,
      status: found.status,
      cancel_reason: found.cancel_reason,
      confirmed_at: found.confirmed_at,
      cancelled_at: found.cancelled_at,
      updated_at: found.updated_at,
    };
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("order_statuses")
    .select("order_code, status, cancel_reason, confirmed_at, cancelled_at, updated_at")
    .eq("order_code", orderCode)
    .maybeSingle();

  if (error || !data) return null;
  return mapOrderStatus(data as RawOrderStatusRow);
}

export async function fetchOrderStatusesBatch(
  orderCodes: string[]
): Promise<Record<string, OrderStatusSnapshot>> {
  const uniqueCodes = Array.from(new Set(orderCodes.filter(Boolean)));
  if (uniqueCodes.length === 0) return {};

  if (!isSupabaseConfigured()) {
    const map: Record<string, OrderStatusSnapshot> = {};
    for (const o of readDemoOrders()) {
      if (uniqueCodes.includes(o.order_code)) {
        map[o.order_code] = {
          order_code: o.order_code,
          status: o.status,
          cancel_reason: o.cancel_reason,
          confirmed_at: o.confirmed_at,
          cancelled_at: o.cancelled_at,
          updated_at: o.updated_at,
        };
      }
    }
    return map;
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return {};

  const { data, error } = await supabase
    .from("order_statuses")
    .select("order_code, status, cancel_reason, confirmed_at, cancelled_at, updated_at")
    .in("order_code", uniqueCodes);

  if (error || !data) return {};

  const map: Record<string, OrderStatusSnapshot> = {};
  for (const row of data as RawOrderStatusRow[]) {
    map[row.order_code] = mapOrderStatus(row);
  }
  return map;
}

export function subscribeToOrderStatus(
  orderCode: string,
  onChange: (snapshot: OrderStatusSnapshot) => void
): () => void {
  if (!orderCode) return () => {};

  if (!isSupabaseConfigured()) {
    if (typeof window === "undefined") return () => {};
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== DEMO_ORDERS_KEY) return;
      const found = readDemoOrders().find((o) => o.order_code === orderCode);
      if (found) {
        onChange({
          order_code: found.order_code,
          status: found.status,
          cancel_reason: found.cancel_reason,
          confirmed_at: found.confirmed_at,
          cancelled_at: found.cancelled_at,
          updated_at: found.updated_at,
        });
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`order-status-${orderCode}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "order_statuses",
        filter: `order_code=eq.${orderCode}`,
      },
      (payload: { new?: Record<string, unknown> }) => {
        if (payload.new && typeof payload.new.order_code === "string") {
          onChange(mapOrderStatus(payload.new as unknown as RawOrderStatusRow));
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function fetchAdminOrders(): Promise<AdminOrder[]> {
  if (!isSupabaseConfigured()) {
    return readDemoOrders().sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return ((data || []) as RawOrderRow[]).map(mapAdminOrder);
}

export function subscribeToAdminOrders(onChange: () => void): () => void {
  if (!isSupabaseConfigured()) {
    if (typeof window === "undefined") return () => {};
    const handleStorage = (e: StorageEvent) => {
      if (e.key === DEMO_ORDERS_KEY) onChange();
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel("admin-orders-realtime")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "orders",
      },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function setOrderConfirmation(
  orderId: string,
  confirmed: boolean
): Promise<AdminOrder> {
  const now = new Date().toISOString();
  const nextStatus: OrderStatus = confirmed ? "confirmed" : "pending";

  if (!isSupabaseConfigured()) {
    const existing = readDemoOrders();
    let updated: AdminOrder | null = null;
    const next = existing.map((o) => {
      if (o.id !== orderId) return o;
      updated = {
        ...o,
        status: nextStatus,
        cancel_reason: null,
        confirmed_at: confirmed ? now : null,
        cancelled_at: null,
        updated_at: now,
      };
      return updated;
    });
    if (!updated) throw new Error("Pesanan tidak ditemukan.");
    writeDemoOrders(next);
    return updated;
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");

  const { data, error } = await supabase
    .from("orders")
    .update({
      status: nextStatus,
      cancel_reason: null,
      confirmed_at: confirmed ? now : null,
      cancelled_at: null,
      updated_at: now,
    })
    .eq("id", orderId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return mapAdminOrder(data as RawOrderRow);
}

export async function cancelAdminOrder(
  orderId: string,
  reason: string
): Promise<AdminOrder> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new Error("Alasan pembatalan wajib diisi.");
  }

  const now = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const existing = readDemoOrders();
    let updated: AdminOrder | null = null;
    const next = existing.map((o) => {
      if (o.id !== orderId) return o;
      updated = {
        ...o,
        status: "cancelled",
        cancel_reason: cleanReason,
        confirmed_at: null,
        cancelled_at: now,
        updated_at: now,
      };
      return updated;
    });
    if (!updated) throw new Error("Pesanan tidak ditemukan.");
    writeDemoOrders(next);
    return updated;
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error("Supabase client tidak tersedia.");

  const { data, error } = await supabase
    .from("orders")
    .update({
      status: "cancelled",
      cancel_reason: cleanReason,
      confirmed_at: null,
      cancelled_at: now,
      updated_at: now,
    })
    .eq("id", orderId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return mapAdminOrder(data as RawOrderRow);
}

export async function restoreAdminOrderToPending(
  orderId: string
): Promise<AdminOrder> {
  return setOrderConfirmation(orderId, false);
}
