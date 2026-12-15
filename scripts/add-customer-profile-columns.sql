-- Adds the customer-page profile columns (cover photo, tagline, WhatsApp, Instagram)
-- to `businesses` without touching anything else.
--
-- Why this file exists: production D1 has tables/columns that were added outside
-- drizzle migrations (e.g. runtime ALTERs in server/routes/admin.ts), so the
-- generated drizzle/0002_*.sql would fail on prod ("table enquiries already exists").
-- Run this BEFORE deploying the worker that selects these columns:
--
--   npx wrangler d1 execute DB --remote --file scripts/add-customer-profile-columns.sql
--
ALTER TABLE businesses ADD COLUMN cover_image_url TEXT;
ALTER TABLE businesses ADD COLUMN tagline TEXT;
ALTER TABLE businesses ADD COLUMN whatsapp TEXT;
ALTER TABLE businesses ADD COLUMN instagram_url TEXT;
