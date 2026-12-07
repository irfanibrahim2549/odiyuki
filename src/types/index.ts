export interface Category {
  id: string;
  name: string;
  prefix: string;
  created_at?: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  price: number;
  category_id: string;
  category_name: string;
  category_prefix?: string;
  images: string[];
  is_available: boolean;
  created_at?: string;
}

export interface CatalogProductCard {
  id: string;
  sku: string;
  name: string;
  price: number;
  category_id: string;
  category_name: string;
  cover_image: string;
  is_available: boolean;
}

export interface PaginatedCatalogResult {
  items: CatalogProductCard[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CartItem {
  productId: string;
  sku: string;
  name: string;
  price: number;
  imageUrl: string;
  qty: number;
}

export interface BuyerInfo {
  name: string;
  phone: string;
  address?: string;
  notes: string;
}

export type OrderStatus = "pending" | "confirmed" | "cancelled";

export interface OrderNote {
  orderId: string;
  createdAt: string;
  buyerInfo: BuyerInfo;
  items: CartItem[];
  totalAmount: number;
  totalQty: number;
  status?: OrderStatus;
  cancelReason?: string | null;
  confirmedAt?: string | null;
  cancelledAt?: string | null;
}

export interface OrderStatusSnapshot {
  order_code: string;
  status: OrderStatus;
  cancel_reason: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  updated_at?: string;
}

export interface AdminOrder {
  id: string;
  order_code: string;
  buyer_name: string;
  buyer_phone: string;
  buyer_address: string;
  buyer_notes: string;
  items: CartItem[];
  total_qty: number;
  total_amount: number;
  status: OrderStatus;
  cancel_reason: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at?: string;
}

export interface StoreSettings {
  owner_wa_phone: string;
  owner_wa_display: string;
}
