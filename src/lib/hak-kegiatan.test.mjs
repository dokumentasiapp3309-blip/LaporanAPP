// Jalankan: node --test src/lib/hak-kegiatan.test.mjs  (Node 22.18+)
import test from "node:test";
import assert from "node:assert/strict";
import { hitungHakKegiatan } from "./hak-kegiatan.ts";

const hak = (lain = {}, status = "AKTIF") =>
  hitungHakKegiatan({
    isAdmin: false, userId: "u", peranRole: [], adaTugasSebagaiPetugas: false, adaTugasSebagaiPengawas: false,
    kegiatan: { created_by: null, ketua_tim_id: null, status_kegiatan: status }, ...lain,
  });

test("orang luar tidak bisa melihat", () => assert.equal(hak().bisaLihat, false));

test("petugas hanya melihat", () => {
  const h = hak({ adaTugasSebagaiPetugas: true });
  assert.deepEqual([h.bisaLihat, h.bisaUbah, h.bisaKelolaTim], [true, false, false]);
});

test("operator mengubah data, tidak mengelola tim", () => {
  const h = hak({ peranRole: ["OPERATOR"] });
  assert.deepEqual([h.bisaUbah, h.bisaKelolaTim, h.bisaHapus], [true, false, false]);
});

test("viewer dan arsip tidak bisa mengubah", () => {
  for (const h of [hak({ isViewer: true, peranRole: ["KETUA_TIM"] }), hak({ isAdmin: true }, "ARSIP")]) {
    assert.deepEqual([h.bisaLihat, h.bisaUbah, h.bisaKelolaTim], [true, false, false]);
  }
});
