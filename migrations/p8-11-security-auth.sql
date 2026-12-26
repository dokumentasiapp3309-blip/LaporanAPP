-- P8.11 (B3): batas percobaan login dan pencabutan sesi.
-- Jalankan di Supabase SQL Editor SEBELUM deploy kode. Aman dijalankan ulang.

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS sesi_versi INT NOT NULL DEFAULT 0;

-- Versi sesi naik otomatis bila password atau status aktif berubah (dari jalur mana pun).
CREATE OR REPLACE FUNCTION public.naikkan_sesi_versi() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NEW.is_aktif IS DISTINCT FROM OLD.is_aktif THEN
    NEW.sesi_versi := OLD.sesi_versi + 1;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_users_sesi_versi ON public.users;
CREATE TRIGGER trg_users_sesi_versi BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.naikkan_sesi_versi();

CREATE TABLE IF NOT EXISTS public.login_percobaan (
  kunci  TEXT PRIMARY KEY,               -- id_pegawai|ip
  jumlah INT NOT NULL,
  sampai TIMESTAMPTZ NOT NULL            -- akhir jendela / kunci
);
ALTER TABLE public.login_percobaan ENABLE ROW LEVEL SECURITY;

-- 5 percobaan per 15 menit. Hasil: 0 = boleh, >0 = sisa detik terkunci.
CREATE OR REPLACE FUNCTION public.login_coba(p_kunci TEXT) RETURNS INT
LANGUAGE plpgsql AS $$
DECLARE r public.login_percobaan;
BEGIN
  DELETE FROM public.login_percobaan WHERE sampai < now() - interval '1 day';
  INSERT INTO public.login_percobaan AS p (kunci, jumlah, sampai)
  VALUES (p_kunci, 1, now() + interval '15 minutes')
  ON CONFLICT (kunci) DO UPDATE SET
    jumlah = CASE WHEN p.sampai <= now() THEN 1 ELSE LEAST(p.jumlah + 1, 6) END,
    -- kunci 15 menit dihitung sejak percobaan ke-5; percobaan saat terkunci tidak memperpanjang
    sampai = CASE WHEN p.sampai <= now() OR p.jumlah = 4 THEN now() + interval '15 minutes' ELSE p.sampai END
  RETURNING * INTO r;
  IF r.jumlah <= 5 THEN RETURN 0; END IF;
  RETURN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (r.sampai - now())))::INT);
END $$;

REVOKE ALL ON FUNCTION public.login_coba(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.login_coba(TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
