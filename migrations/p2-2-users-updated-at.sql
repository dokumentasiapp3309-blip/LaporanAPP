-- P2.2: auth.ts (changePassword & resetPasswordByAdmin) menulis users.updated_at.
-- Aman dijalankan berulang kali di Supabase SQL Editor.
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
