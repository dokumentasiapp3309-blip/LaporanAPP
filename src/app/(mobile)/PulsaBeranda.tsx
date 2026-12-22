"use client";
/** PL.2 — Kartu pulsa di beranda (termasuk Supervisor & Rapat Rutin). */
import { useEffect, useState } from "react";
import PulsaKartu from "./PulsaKartu";

export default function PulsaBeranda() {
  const [items, setItems] = useState<{ kegiatan_id: string; nama_kegiatan: string }[]>([]);
  useEffect(() => {
    fetch("/api/petugas/pulsa", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setItems(j?.items ?? []))
      .catch(() => {});
  }, []);
  return items.map((k) => <PulsaKartu key={k.kegiatan_id} kegiatanId={k.kegiatan_id} judul={k.nama_kegiatan} />);
}
