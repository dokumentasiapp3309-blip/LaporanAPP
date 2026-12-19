import http from "node:http";
import { google } from "googleapis";

const PORT = 53682;
const REDIRECT = `http://localhost:${PORT}`;
const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.error("Isi GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di .env.local dulu.");
  process.exit(1);
}

const oauth2 = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, REDIRECT);

const authUrl = oauth2.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: [
    "https://www.googleapis.com/auth/drive",
    "https://www.googleapis.com/auth/documents",
  ],
});

console.log("\nBuka link ini di browser, login dengan akun Drive penyimpan:\n");
console.log(authUrl + "\n");

const server = http.createServer(async (req, res) => {
  const code = new URL(req.url, REDIRECT).searchParams.get("code");
  if (!code) {
    res.end("Menunggu otorisasi...");
    return;
  }
  try {
    const { tokens } = await oauth2.getToken(code);
    if (!tokens.refresh_token) {
      throw new Error("Refresh token tidak diterima. Cabut akses aplikasi di myaccount.google.com/permissions lalu ulangi.");
    }
    oauth2.setCredentials(tokens);

    const drive = google.drive({ version: "v3", auth: oauth2 });
    const folder = await drive.files.create({
      requestBody: { name: "Aplikasi Laporan", mimeType: "application/vnd.google-apps.folder" },
      fields: "id",
    });

    res.end("Berhasil. Kembali ke terminal, lalu tutup tab ini.");
    console.log("Salin dua baris ini ke .env.local:\n");
    console.log(`GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}`);
    console.log(`GOOGLE_DRIVE_ROOT_FOLDER_ID=${folder.data.id}\n`);
  } catch (e) {
    res.end("Gagal. Lihat terminal.");
    console.error("Gagal:", e.message);
  } finally {
    server.close();
    process.exit(0);
  }
});

server.listen(PORT);