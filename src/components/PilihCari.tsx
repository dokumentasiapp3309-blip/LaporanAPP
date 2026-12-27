"use client";

import { useEffect, useId, useRef, useState } from "react";

/* Dropdown yang bisa diketik untuk mencari (aturan global dropdown nama). */
export interface OpsiCari {
  value: string;
  label: string;
}

interface Props {
  id?: string;
  value: string;
  opsi: OpsiCari[];
  onChange: (value: string) => void;
  required?: boolean;
  /** Teks pilihan kosong; hanya untuk isian yang boleh dikosongkan. */
  kosong?: string;
  className?: string;
  label?: string;
  disabled?: boolean;
  /** Daftar dibuka ke atas (isian di dasar jendela). */
  keAtas?: boolean;
}

const MAKS_TAMPIL = 100;

export default function PilihCari({ id, value, opsi, onChange, required, kosong, className = "", label, disabled, keAtas }: Props) {
  const idDaftar = useId();
  const input = useRef<HTMLInputElement>(null);
  const daftar = useRef<HTMLUListElement>(null);
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState("");
  const [aktif, setAktif] = useState(0);

  const terpilih = opsi.find((o) => o.value === value)?.label ?? "";
  const semua = kosong ? [{ value: "", label: kosong }, ...opsi] : opsi;
  const kata = cari.toLowerCase().split(/\s+/).filter(Boolean);
  const semuaCocok = semua.filter((o) => kata.every((k) => o.label.toLowerCase().includes(k)));
  const cocok = semuaCocok.slice(0, MAKS_TAMPIL);

  useEffect(() => {
    input.current?.setCustomValidity(required && !value ? "Pilih salah satu dari daftar." : "");
  }, [required, value]);

  useEffect(() => {
    if (buka) daftar.current?.children[aktif]?.scrollIntoView({ block: "nearest" });
  }, [buka, aktif]);

  function mulai() {
    if (buka) return;
    setCari("");
    setAktif(Math.max(0, semua.slice(0, MAKS_TAMPIL).findIndex((o) => o.value === value)));
    setBuka(true);
  }

  function pilih(v: string) {
    onChange(v);
    setBuka(false);
  }

  function tekan(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!buka) return mulai();
      setAktif((a) => Math.min(cocok.length - 1, Math.max(0, a + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && buka) {
      e.preventDefault();
      if (cocok[aktif]) pilih(cocok[aktif].value);
    } else if (e.key === "Escape" && buka) {
      e.preventDefault();
      e.stopPropagation();
      setBuka(false);
    }
  }

  return (
    <div className="relative">
      <input
        ref={input}
        id={id}
        role="combobox"
        disabled={disabled}
        aria-label={label}
        aria-expanded={buka}
        aria-controls={idDaftar}
        aria-autocomplete="list"
        aria-activedescendant={buka && cocok[aktif] ? `${idDaftar}-${aktif}` : undefined}
        aria-required={required}
        autoComplete="off"
        className={`${className} pr-8`}
        value={buka ? cari : terpilih}
        placeholder={buka && terpilih ? terpilih : "Ketik untuk mencari…"}
        onFocus={mulai}
        onClick={mulai}
        onBlur={() => setBuka(false)}
        onKeyDown={tekan}
        onChange={(e) => {
          setCari(e.target.value);
          setAktif(0);
          setBuka(true);
        }}
      />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">
        ▾
      </span>
      {buka && (
        <ul
          ref={daftar}
          id={idDaftar}
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
          className={`absolute inset-x-0 z-30 ${keAtas ? "bottom-full mb-1" : "top-full mt-1"} max-h-60 overflow-auto rounded-md border border-gray-200 bg-white py-1 text-sm shadow-lg`}
        >
          {cocok.map((o, i) => (
            <li
              key={o.value}
              id={`${idDaftar}-${i}`}
              role="option"
              aria-selected={o.value === value}
              onClick={() => pilih(o.value)}
              className={`flex min-h-11 cursor-pointer items-center px-3 sm:min-h-8 ${i === aktif ? "bg-blue-50" : ""} ${o.value === value ? "font-semibold text-blue-700" : ""}`}
            >
              {o.label}
            </li>
          ))}
          {semuaCocok.length > cocok.length && <li className="px-3 py-2 text-gray-500">Ketik untuk mempersempit ({semuaCocok.length - cocok.length} lainnya).</li>}
          {cocok.length === 0 && <li className="px-3 py-2 text-gray-500">Tidak ditemukan.</li>}
        </ul>
      )}
    </div>
  );
}
