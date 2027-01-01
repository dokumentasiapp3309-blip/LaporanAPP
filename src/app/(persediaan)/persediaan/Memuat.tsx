// Tampilan memuat khusus Persediaan: tiga kotak barang yang menumpuk. Gerakannya di globals.css (.ui-tumpuk).

function Tumpukan({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 32 34" aria-hidden="true" className={`shrink-0 ${className}`}>
      {/* Urutan = urutan jatuh: kiri bawah, kanan bawah, lalu atas. */}
      {[[2, 20], [17, 20], [9.5, 8]].map(([x, y]) => (
        <g key={`${x},${y}`} className="ui-tumpuk">
          <rect x={x} y={y} width="13" height="12" rx="2" fill="#2dd4bf" />
          <path d={`M${x + 6.5} ${y}v5`} stroke="#0f766e" strokeWidth="3" />
        </g>
      ))}
    </svg>
  );
}

/** Pengganti MemuatPanel bersama. Panel kecil (baris < 3) mendatar, selebihnya di tengah. */
export function MemuatPanel({ nama, baris = 3 }: { nama: string; baris?: number }) {
  const kecil = baris < 3;
  return (
    <div role="status" className={`flex w-full items-center justify-center text-sm text-slate-600 ${kecil ? "gap-3 p-4" : "flex-col gap-3 py-12"}`}>
      <Tumpukan className={kecil ? "h-9 w-9" : "h-16 w-16"} />
      <p>Memuat {nama}…</p>
    </div>
  );
}
