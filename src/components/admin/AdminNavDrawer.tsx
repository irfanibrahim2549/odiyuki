"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { DEMO_ADMIN_COOKIE, isSupabaseConfigured } from "@/lib/supabase/config";

interface AdminTopBarProps {
  title: string;
  subtitle?: string;
  pendingOrdersCount?: number;
  rightSlot?: React.ReactNode;
  onOpenWaSettings?: () => void;
  children?: React.ReactNode;
}

export function AdminTopBar({
  title,
  subtitle,
  pendingOrdersCount = 0,
  rightSlot,
  onOpenWaSettings,
  children,
}: AdminTopBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const handleLogout = async () => {
    setIsDrawerOpen(false);
    if (!isSupabaseConfigured()) {
      document.cookie = `${DEMO_ADMIN_COOKIE}=; path=/; max-age=0`;
      router.push("/admin/login");
      router.refresh();
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    router.push("/admin/login");
    router.refresh();
  };

  const navItems = [
    {
      href: "/admin",
      label: "Dashboard",
      desc: "Ringkasan pesanan & katalog",
      icon: LayoutDashboard,
      isActive: pathname === "/admin" || pathname === "/admin/",
      badge: 0,
    },
    {
      href: "/admin/orders",
      label: "Pesanan Masuk",
      desc: "Konfirmasi, batal & export PDF",
      icon: ClipboardList,
      isActive: pathname?.startsWith("/admin/orders") ?? false,
      badge: pendingOrdersCount,
    },
    {
      href: "/admin/products",
      label: "Kelola Katalog",
      desc: "Produk, kategori & stok",
      icon: Package,
      isActive:
        (pathname?.startsWith("/admin/products") ||
          pathname?.startsWith("/admin/product")) ??
        false,
      badge: 0,
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-20 bg-white border-b border-[#e5e7eb] px-[16px] pt-[14px] pb-[12px] flex flex-col gap-[12px]">
        <div className="flex items-center justify-between gap-[10px]">
          <div className="flex items-center gap-[10px] min-w-0">
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Buka menu navigasi admin"
              className="relative w-[38px] h-[38px] rounded-[12px] bg-[#f6f6f6] hover:bg-[#fce7f3] text-[#1f2937] hover:text-[#ec4899] flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <Menu className="w-[20px] h-[20px]" />
              {pendingOrdersCount > 0 && (
                <span className="absolute -top-[3px] -right-[3px] min-w-[16px] h-[16px] px-[4px] rounded-full bg-[#f59e0b] text-white text-[9px] font-bold flex items-center justify-center">
                  {pendingOrdersCount > 99 ? "99+" : pendingOrdersCount}
                </span>
              )}
            </button>

            <div className="min-w-0">
              <h1 className="font-bold text-[18px] leading-[23px] text-[#1f2937] truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[11px] leading-[15px] text-[#9ca3af] truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {rightSlot && (
            <div className="flex items-center gap-[6px] shrink-0">
              {rightSlot}
            </div>
          )}
        </div>

        {children}
      </header>

      {/* Slide-Over Hamburger Drawer */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-center bg-[#121726]/55"
          onClick={() => setIsDrawerOpen(false)}
        >
          <div className="w-full max-w-[480px] h-full relative flex">
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-[292px] max-w-[84%] h-full bg-white shadow-[8px_0px_32px_rgba(0,0,0,0.18)] flex flex-col justify-between p-[16px]"
            >
              <div className="flex flex-col gap-[16px]">
                {/* Drawer Header */}
                <div className="flex items-center justify-between pb-[12px] border-b border-[#f3f4f6]">
                  <div className="flex flex-col gap-[2px]">
                    <BrandLogo />
                    <span className="text-[10px] font-bold text-[#ec4899] pl-[42px]">
                      Admin Panel
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen(false)}
                    aria-label="Tutup menu"
                    className="w-[34px] h-[34px] rounded-full bg-[#f6f6f6] hover:bg-[#eeeeee] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X className="w-[18px] h-[18px] text-[#1f2937]" />
                  </button>
                </div>

                {/* Main Navigation */}
                <nav className="flex flex-col gap-[6px]">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#9ca3af] px-[10px] pb-[2px]">
                    Menu Utama
                  </p>
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setIsDrawerOpen(false)}
                        className={`flex items-center justify-between gap-[10px] px-[12px] py-[11px] rounded-[14px] transition-colors ${
                          item.isActive
                            ? "bg-[#fce7f3] text-[#ec4899]"
                            : "text-[#1f2937] hover:bg-[#f9fafb]"
                        }`}
                      >
                        <div className="flex items-center gap-[10px] min-w-0">
                          <Icon
                            className={`w-[19px] h-[19px] shrink-0 ${
                              item.isActive
                                ? "text-[#ec4899]"
                                : "text-[#6b7280]"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-[13px] leading-[18px] truncate">
                              {item.label}
                            </p>
                            <p
                              className={`text-[11px] leading-[14px] truncate ${
                                item.isActive
                                  ? "text-[#be185d]/80"
                                  : "text-[#9ca3af]"
                              }`}
                            >
                              {item.desc}
                            </p>
                          </div>
                        </div>
                        {item.badge > 0 && (
                          <span className="bg-[#f59e0b] text-white font-bold text-[10px] min-w-[20px] h-[20px] px-[6px] rounded-full flex items-center justify-center shrink-0">
                            {item.badge > 99 ? "99+" : item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </nav>

                {/* Shortcuts */}
                <div className="pt-[10px] border-t border-[#f3f4f6] flex flex-col gap-[6px]">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#9ca3af] px-[10px] pb-[2px]">
                    Lainnya
                  </p>
                  {onOpenWaSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDrawerOpen(false);
                        onOpenWaSettings();
                      }}
                      className="flex items-center gap-[10px] px-[12px] py-[10px] rounded-[14px] text-[#1f2937] hover:bg-[#edfcf5] hover:text-[#059669] text-[13px] font-semibold cursor-pointer transition-colors"
                    >
                      <MessageCircle className="w-[18px] h-[18px] text-[#059669]" />
                      <span>Pengaturan WA Owner</span>
                    </button>
                  )}
                  <Link
                    href="/"
                    onClick={() => setIsDrawerOpen(false)}
                    className="flex items-center gap-[10px] px-[12px] py-[10px] rounded-[14px] text-[#1f2937] hover:bg-[#f9fafb] text-[13px] font-semibold transition-colors"
                  >
                    <ExternalLink className="w-[18px] h-[18px] text-[#6b7280]" />
                    <span>Lihat Katalog Pengunjung</span>
                  </Link>
                </div>
              </div>

              {/* Logout Button */}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full h-[44px] rounded-[14px] bg-[#fef2f2] hover:bg-[#fee2e2] text-[#dc2626] font-bold text-[13px] flex items-center justify-center gap-[8px] cursor-pointer transition-colors"
              >
                <LogOut className="w-[16px] h-[16px]" />
                <span>Keluar dari Admin</span>
              </button>
            </aside>
          </div>
        </div>
      )}
    </>
  );
}
