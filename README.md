# Odiyuki Craft — Katalog Aksesoris & Order Notes Generator

Web katalog aksesoris *mobile-first* (`max-w-[480px]`) berbasis **Next.js (Static Export)**, **Supabase**, dan **Cloudflare Workers Static Assets** dengan fitur pembuatan gambar struk **Order Notes (PNG)** langsung ke WhatsApp Owner.

## Environment URLs

| Environment | Branch | URL |
| :--- | :--- | :--- |
| **Live (Production)** | `main` | https://odiyuki.irfanibrahim2549.workers.dev |
| **Staging (Preview Alias)** | `staging` | https://staging-odiyuki.irfanibrahim2549.workers.dev |

> Staging dan Live berjalan pada 1 Worker Cloudflare (`odiyuki`) menggunakan fitur **Preview Alias** (`wrangler.toml`: `preview_urls = true`) dan berbagi 1 project Supabase, sehingga tidak memerlukan setup Worker atau database tambahan.

---

## Menjalankan Secara Lokal

1. Salin template environment jika belum ada `.env.local`:
   ```bash
   cp .env.local.example .env.local
   ```
   Isi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` (jika dikosongkan, aplikasi otomatis berjalan dalam **Mode Demo Lokal** menggunakan `localStorage`).
2. Install dependensi dan jalankan dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Buka `http://localhost:3000` (katalog pengunjung) atau `http://localhost:3000/admin` (dashboard admin).

---

## Alur Rilisan Staging & Live

Konfigurasi deployment Cloudflare dikelola melalui [`wrangler.toml`](./wrangler.toml).

### 1. Via Git Push (Cloudflare Workers Builds — Otomatis)
- **Push ke branch `staging`** → Cloudflare Workers Builds otomatis mem-build `out/` dan mengunggah versi preview ke URL staging (`https://staging-odiyuki.irfanibrahim2549.workers.dev` apabila non-production branch build aktif di Cloudflare Dashboard).
- **Merge `staging` ke `main` & push** → Cloudflare Workers Builds otomatis men-deploy ke Live (`https://odiyuki.irfanibrahim2549.workers.dev`).

> **Catatan Cloudflare Dashboard (opsional):** Command deploy yang lama (`npx wrangler deploy --assets=out --name=odiyuki --compatibility-date=2025-01-01`) tetap kompatibel dengan `wrangler.toml`, jadi tidak wajib diubah. Jika ingin lebih ringkas di dashboard:
> - **Deploy command (Production / `main`):** `npx wrangler deploy`
> - **Non-production branch deploy command (`staging`):** `npx wrangler versions upload --preview-alias staging`

### 2. Via CLI Lokal (Opsional)
```bash
# Deploy ke Staging (Preview Alias: staging-odiyuki.*.workers.dev)
npm run deploy:staging

# Deploy ke Live (Production: odiyuki.*.workers.dev)
npm run deploy:live

# Preview hasil static export (out/) secara lokal dengan Wrangler
npm run build
npm run preview:cf
```

---

## Database Schema (Supabase)

Skema tabel (`categories`, `products`, `store_settings`), trigger auto-SKU (`trg_auto_sku`), RLS policy, dan storage bucket `product-images` tersedia di [`supabase/schema.sql`](./supabase/schema.sql).
