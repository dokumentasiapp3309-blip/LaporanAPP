const angka = (n: number | null) => (n === null ? "—" : n.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/* PN.3: 5 bintang; nilai 1–5 mengisi merah, di atas 5 ditumpuk kuning. */
export default function Bintang({ nilai }: { nilai: number | null }) {
  const lapis = (porsi: number, warna: string) => (
    <span className={`absolute inset-y-0 left-0 overflow-hidden whitespace-nowrap ${warna}`} style={{ width: `${Math.min(Math.max(porsi, 0), 1) * 100}%` }}>★★★★★</span>
  );
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <span aria-hidden className="relative inline-block whitespace-nowrap text-base leading-none text-gray-300">
        ★★★★★
        {lapis((nilai ?? 0) / 5, "text-red-500")}
        {lapis(((nilai ?? 0) - 5) / 5, "text-yellow-400")}
      </span>
      <span className="font-semibold tabular-nums">{angka(nilai)}</span>
    </span>
  );
}
