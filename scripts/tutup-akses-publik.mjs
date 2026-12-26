// B1 — Cabut izin "siapa saja yang punya link" dari file lama di folder utama aplikasi.
//   node --env-file=.env.local scripts/tutup-akses-publik.mjs              -> simulasi (hanya mendaftar)
//   node --env-file=.env.local scripts/tutup-akses-publik.mjs --terapkan   -> cabut izin, ID dicatat di file log
//   node --env-file=.env.local scripts/tutup-akses-publik.mjs --pulihkan <file-log>
import { appendFileSync, readFileSync } from "node:fs";
import { google } from "googleapis";

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_DRIVE_ROOT_FOLDER_ID: ROOT } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN || !ROOT) {
  console.error("Env Google belum lengkap (cek .env.local).");
  process.exit(1);
}
const auth = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);
auth.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN });
const drive = google.drive({ version: "v3", auth });

const FOLDER = "application/vnd.google-apps.folder";
const PUBLIK = "anyoneWithLink";
const [mode, berkasLog] = process.argv.slice(2);
let gagal = 0;

async function coba(nama, fn) {
  try {
    await fn();
    return true;
  } catch (e) {
    gagal++;
    console.error(`GAGAL ${nama}: ${e.message}`);
    return false;
  }
}

if (mode === "--pulihkan") {
  const ids = readFileSync(berkasLog, "utf8").split(/\r?\n/).filter(Boolean);
  for (const fileId of ids) {
    await coba(fileId, () => drive.permissions.create({ fileId, requestBody: { type: "anyone", role: "reader" } }));
  }
  console.log(`Dipulihkan: ${ids.length - gagal}, gagal: ${gagal}`);
  process.exit(gagal ? 1 : 0);
}

const terapkan = mode === "--terapkan";
const log = `akses-dicabut-${Date.now()}.txt`;
let diperiksa = 0;
let publik = 0;

const { data: akar } = await drive.files.get({ fileId: ROOT, fields: "name, permissionIds" });
if (akar.permissionIds?.includes(PUBLIK)) {
  console.warn(`PERINGATAN: folder utama "${akar.name}" sendiri publik. Matikan lewat Drive > Bagikan, lalu jalankan lagi.`);
}

const antrean = [ROOT];
while (antrean.length) {
  const induk = antrean.shift();
  let pageToken;
  do {
    const { data } = await drive.files.list({
      q: `'${induk}' in parents`,
      fields: "nextPageToken, files(id, name, mimeType, permissionIds)",
      pageSize: 1000,
      pageToken,
    });
    for (const f of data.files ?? []) {
      if (f.mimeType === FOLDER) antrean.push(f.id);
      // Dokumen Google asli (mis. template) sengaja dilewati.
      else if (f.mimeType.startsWith("application/vnd.google-apps.")) continue;
      diperiksa++;
      if (!f.permissionIds?.includes(PUBLIK)) continue;
      publik++;
      console.log(`${terapkan ? "cabut" : "publik"}: ${f.name}`);
      if (terapkan && (await coba(f.name, () => drive.permissions.delete({ fileId: f.id, permissionId: PUBLIK })))) {
        appendFileSync(log, `${f.id}\n`);
      }
    }
    pageToken = data.nextPageToken;
  } while (pageToken);
}

console.log(`\nDiperiksa: ${diperiksa}, publik: ${publik}, gagal: ${gagal}`);
if (!terapkan) console.log("Simulasi saja. Tambahkan --terapkan untuk mencabut.");
else if (publik > gagal) console.log(`Daftar ID tersimpan di ${log}`);
