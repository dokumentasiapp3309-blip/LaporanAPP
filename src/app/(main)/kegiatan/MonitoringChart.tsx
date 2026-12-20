import type { HasilTempo, KodeTempo } from "@/lib/monitoring";

/**
 * P5.3e — Komponen presentasi command center monitoring (Aturan 18d). SVG/CSS murni, TANPA library chart, TANPA fetch.
 * Dipakai MonitoringTab.tsx (P5.3e, P5.3f) dan nanti /pengawas/[id] (P5.3h).
 */

const WARNA = {
  selesai: "#10b981", // emerald-500
  nonRespon: "#f59e0b", // amber-500
  belum: "#cbd5e1", // slate-300
  kosong: "#e5e7eb", // gray-200
};

/**
 * Donut sampel: 3 segmen yang jumlahnya = `utama`: Selesai = max(0, ditangani - nonRespon), Non-respon, Belum = max(0, utama - ditangani).
 * `persen` (di tengah) diberikan pemanggil dari `persenDari(ditangani, utama)` / API; JANGAN dihitung dari persen anak.
 * `utama = 0` -> cincin abu-abu + "Belum ada sampel".
 */
export function DonutSampel({
  utama,
  ditangani,
  nonRespon,
  persen,
  ukuran = 128,
  tebal = 14,
  judul = "Sampel",
}: {
  utama: number;
  ditangani: number;
  nonRespon: number;
  persen: number;
  ukuran?: number;
  tebal?: number;
  judul?: string;
}) {
  const r = (ukuran - tebal) / 2;
  const c = 2 * Math.PI * r;
  const pusat = ukuran / 2;
  const kecil = ukuran < 96;

  if (!(utama > 0)) {
    return (
      <svg width={ukuran} height={ukuran} viewBox={`0 0 ${ukuran} ${ukuran}`} role="img" aria-label={`${judul}: belum ada sampel`}>
        <circle cx={pusat} cy={pusat} r={r} fill="none" stroke={WARNA.kosong} strokeWidth={tebal} />
        <text x={pusat} y={pusat} textAnchor="middle" dominantBaseline="middle" fontSize={kecil ? 8 : 11} fill="#6b7280">
          Belum ada sampel
        </text>
      </svg>
    );
  }

  const tangani = Math.max(0, Math.min(ditangani, utama));
  const non = Math.max(0, Math.min(nonRespon, tangani));
  const selesai = Math.max(0, tangani - non);
  const belum = Math.max(0, utama - tangani);
  const segmen = [
    { n: selesai, warna: WARNA.selesai },
    { n: non, warna: WARNA.nonRespon },
    { n: belum, warna: WARNA.belum },
  ];
  let geser = 0;

  return (
    <svg
      width={ukuran}
      height={ukuran}
      viewBox={`0 0 ${ukuran} ${ukuran}`}
      role="img"
      aria-label={`${judul}: ${persen} persen ditangani. Selesai ${selesai}, non-respon ${non}, belum ${belum} dari ${utama} sampel.`}
    >
      <circle cx={pusat} cy={pusat} r={r} fill="none" stroke={WARNA.kosong} strokeWidth={tebal} />
      {segmen.map((s, i) => {
        if (s.n <= 0) return null;
        const panjang = (s.n / utama) * c;
        const el = (
          <circle
            key={i}
            cx={pusat}
            cy={pusat}
            r={r}
            fill="none"
            stroke={s.warna}
            strokeWidth={tebal}
            strokeDasharray={`${panjang} ${Math.max(0, c - panjang)}`}
            strokeDashoffset={-geser}
            transform={`rotate(-90 ${pusat} ${pusat})`}
          />
        );
        geser += panjang;
        return el;
      })}
      <text x={pusat} y={pusat} textAnchor="middle" dominantBaseline="middle" fontSize={kecil ? 14 : 22} fontWeight={600} fill="#111827">
        {persen}%
      </text>
    </svg>
  );
}

/** Legenda warna donut (3 segmen). */
export function LegendaDonut() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-600">
      <li className="flex items-center gap-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: WARNA.selesai }} aria-hidden="true" />
        Selesai
      </li>
      <li className="flex items-center gap-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: WARNA.nonRespon }} aria-hidden="true" />
        Non-respon
      </li>
      <li className="flex items-center gap-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: WARNA.belum }} aria-hidden="true" />
        Belum
      </li>
    </ul>
  );
}

const WARNA_TEMPO: Record<KodeTempo, { kelas: string; nama: string }> = {
  AMAN: { kelas: "bg-green-50 text-green-700", nama: "Aman" },
  WASPADA: { kelas: "bg-amber-50 text-amber-700", nama: "Waspada" },
  TERTINGGAL: { kelas: "bg-red-50 text-red-700", nama: "Tertinggal" },
};

/** Badge status tempo; `tempo = null` (tanggal kosong) -> tidak menampilkan apa pun. */
export function BadgeTempo({ tempo }: { tempo: HasilTempo | null }) {
  if (!tempo) return null;
  const g = WARNA_TEMPO[tempo.status];
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${g.kelas}`} title={`Target hari ini ${tempo.target}%`}>
      {g.nama} · target {tempo.target}%
    </span>
  );
}

/**
 * Bar persen skala tetap 0–100 + garis penanda target (opsional). Angka persen selalu tertulis (bukan hanya warna).
 * `warna` mengikuti tempo bila ada; jika tidak, biru (hijau saat 100).
 */
export function BarPersen({
  persen,
  target,
  tempo,
  tanpaAngka = false,
  label = "Progres pendataan",
}: {
  persen: number;
  target?: number | null;
  tempo?: KodeTempo | null;
  tanpaAngka?: boolean;
  label?: string;
}) {
  const p = Math.max(0, Math.min(100, persen));
  const warna =
    p >= 100 ? "bg-emerald-500" : tempo === "TERTINGGAL" ? "bg-red-400" : tempo === "WASPADA" ? "bg-amber-500" : tempo === "AMAN" ? "bg-emerald-500" : "bg-blue-500";
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-label={label}>
        <div className={`h-full rounded-full ${warna}`} style={{ width: `${p}%` }} />
        {typeof target === "number" && target > 0 && target < 100 && (
          <div className="absolute inset-y-0 w-0.5 bg-gray-700/70" style={{ left: `${target}%` }} title={`Target ${target}%`} aria-hidden="true" />
        )}
      </div>
      {!tanpaAngka && <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-gray-800">{p}%</span>}
    </div>
  );
}

const WARNA_SEBARAN = ["bg-red-400", "bg-orange-400", "bg-amber-400", "bg-lime-500", "bg-emerald-500"];

/**
 * P5.3f — Sebaran jumlah petugas per rentang persen (0–24, 25–49, 50–74, 75–99, 100). Batang horizontal CSS murni;
 * jumlah selalu tertulis. `sebaran` datang dari API/`sebaranPersen` (hanya petugas ber-sampel utama).
 */
export function BarSebaran({ sebaran, judul = "Sebaran petugas menurut persen ditangani" }: { sebaran: { rentang: string; jumlah: number }[]; judul?: string }) {
  const total = sebaran.reduce((a, s) => a + s.jumlah, 0);
  const maks = Math.max(1, ...sebaran.map((s) => s.jumlah));
  const ringkas = sebaran.map((s) => `${s.rentang} persen: ${s.jumlah} petugas`).join("; ");
  return (
    <div>
      <p className="text-xs font-medium text-gray-700">{judul}</p>
      {total === 0 ? (
        <p className="mt-1 text-xs text-gray-500">Belum ada petugas dengan sampel utama.</p>
      ) : (
        <ul className="mt-1.5 space-y-1" role="img" aria-label={`${judul}. ${ringkas}.`}>
          {sebaran.map((s, i) => (
            <li key={s.rentang} className="flex items-center gap-2 text-[11px] text-gray-600">
              <span className="w-12 shrink-0 tabular-nums">{s.rentang}%</span>
              <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                {s.jumlah > 0 && <span className={`absolute inset-y-0 left-0 rounded-full ${WARNA_SEBARAN[i] ?? "bg-blue-500"}`} style={{ width: `${(s.jumlah / maks) * 100}%` }} />}
              </span>
              <span className="w-8 shrink-0 text-right font-semibold tabular-nums text-gray-800">{s.jumlah}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
