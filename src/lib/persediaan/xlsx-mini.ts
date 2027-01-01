/**
 * Penulis .xlsx satu lembar dengan bingkai, gabungan sel, dan satu gambar.
 * Dipakai karena paket "xlsx" di proyek tidak bisa menulis gaya. Tanpa dependensi tambahan.
 */
import { deflateRawSync } from "node:zlib";

export interface Gaya {
  huruf?: number; // pt, bawaan 9
  tebal?: boolean;
  miring?: boolean;
  rata?: "left" | "center" | "right" | "justify";
  atas?: boolean; // rata atas, bawaan tengah
  bungkus?: boolean;
  bingkai?: "kotak" | "bawah";
  angka?: boolean; // #,##0
  inden?: number;
}
export type Isi = string | number | null | { rumus: string; nilai: number };

const esc = (s: string) =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const kolom = (c: number) => String.fromCharCode(64 + c); // 1 = A, cukup sampai Z

export class Lembar {
  private sel = new Map<number, Map<number, { isi: Isi; s: number }>>();
  private gabungan: string[] = [];
  private gaya: string[] = [JSON.stringify({})];
  tinggi = new Map<number, number>();
  jeda: number[] = []; // pindah halaman sesudah baris ini

  private idGaya(g: Gaya) {
    const k = JSON.stringify(g);
    const i = this.gaya.indexOf(k);
    return i >= 0 ? i : this.gaya.push(k) - 1;
  }
  isi(r: number, c: number, isi: Isi, g: Gaya = {}) {
    if (!this.sel.has(r)) this.sel.set(r, new Map());
    this.sel.get(r)!.set(c, { isi, s: this.idGaya(g) });
  }
  gabung(r1: number, c1: number, r2: number, c2: number, isi: Isi, g: Gaya = {}) {
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) this.isi(r, c, r === r1 && c === c1 ? isi : null, g);
    this.gabungan.push(`${kolom(c1)}${r1}:${kolom(c2)}${r2}`);
  }

  private xmlGaya() {
    const semua = this.gaya.map((k) => JSON.parse(k) as Gaya);
    const huruf = semua.map((g) => `<font>${g.tebal ? "<b/>" : ""}${g.miring ? "<i/>" : ""}<sz val="${g.huruf ?? 9}"/><name val="Arial"/></font>`);
    const sisi = (n: string, gaya?: string) => (gaya ? `<${n} style="${gaya}"><color auto="1"/></${n}>` : `<${n}/>`);
    const bingkai = [undefined, "kotak", "bawah"].map((b) => {
      const k = b === "kotak" ? "thin" : undefined;
      return `<border>${sisi("left", k)}${sisi("right", k)}${sisi("top", k)}${sisi("bottom", b === "bawah" ? "medium" : k)}<diagonal/></border>`;
    });
    const xf = semua.map((g, i) => {
      const b = g.bingkai === "kotak" ? 1 : g.bingkai === "bawah" ? 2 : 0;
      return `<xf numFmtId="${g.angka ? 3 : 0}" fontId="${i}" fillId="0" borderId="${b}" xfId="0" applyFont="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1">` +
        `<alignment vertical="${g.atas ? "top" : "center"}"${g.rata ? ` horizontal="${g.rata}"` : ""}${g.bungkus ? ' wrapText="1"' : ""}${g.inden ? ` indent="${g.inden}"` : ""}/></xf>`;
    });
    return `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="${huruf.length}">${huruf.join("")}</fonts>` +
      `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
      `<borders count="3">${bingkai.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="${xf.length}">${xf.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }

  private xmlLembar(lebar: number[], mendatar: boolean) {
    const baris = [...new Set([...this.sel.keys(), ...this.tinggi.keys()])].sort((a, b) => a - b).map((r) => {
      const t = this.tinggi.get(r);
      const sel = [...(this.sel.get(r) ?? [])].sort((a, b) => a[0] - b[0]).map(([c, { isi, s }]) => {
        const a = `r="${kolom(c)}${r}" s="${s}"`;
        if (isi === null || isi === "") return `<c ${a}/>`;
        if (typeof isi === "number") return `<c ${a}><v>${isi}</v></c>`;
        if (typeof isi === "string") return `<c ${a} t="inlineStr"><is><t xml:space="preserve">${esc(isi)}</t></is></c>`;
        return `<c ${a}><f>${esc(isi.rumus)}</f><v>${isi.nilai}</v></c>`;
      });
      return `<row r="${r}"${t ? ` ht="${t}" customHeight="1"` : ""}>${sel.join("")}</row>`;
    });
    return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetFormatPr defaultRowHeight="12"/>` +
      `<cols>${lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` +
      `<sheetData>${baris.join("")}</sheetData>` +
      (this.gabungan.length ? `<mergeCells count="${this.gabungan.length}">${this.gabungan.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "") +
      `<pageMargins left="0.24" right="0.2" top="0.2" bottom="0.59" header="0.2" footer="0.3"/>` +
      `<pageSetup paperSize="9" orientation="${mendatar ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>` +
      `<headerFooter><oddFooter>&amp;R&amp;8Halaman &amp;P dari &amp;N</oddFooter></headerFooter>` +
      (this.jeda.length ? `<rowBreaks count="${this.jeda.length}" manualBreakCount="${this.jeda.length}">${this.jeda.map((r) => `<brk id="${r}" max="16383" man="1"/>`).join("")}</rowBreaks>` : "") +
      `<drawing r:id="rId1"/></worksheet>`;
  }

  /** `ulang` = baris judul tabel yang diulang tiap halaman. Gambar PNG ditaruh di pojok kiri atas (ukuran EMU). */
  berkas(o: { nama: string; lebar: number[]; ulang: [number, number]; gambar: { png: Buffer; cx: number; cy: number }; mendatar?: boolean }): Buffer {
    const NS = "http://schemas.openxmlformats.org";
    const tipe = (p: string, t: string) => `<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`;
    const rel = (jenis: string, target: string) =>
      `<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/${jenis}" Target="${target}"/></Relationships>`;
    const isi: [string, string | Buffer][] = [
      ["[Content_Types].xml", `<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>` +
        tipe("/xl/workbook.xml", "spreadsheetml.sheet.main") + tipe("/xl/worksheets/sheet1.xml", "spreadsheetml.worksheet") +
        tipe("/xl/styles.xml", "spreadsheetml.styles") + tipe("/xl/drawings/drawing1.xml", "drawing") + `</Types>`],
      ["_rels/.rels", rel("officeDocument", "xl/workbook.xml")],
      ["xl/workbook.xml", `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="${esc(o.nama)}" sheetId="1" r:id="rId1"/></sheets>` +
        `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${esc(o.nama)}'!$${o.ulang[0]}:$${o.ulang[1]}</definedName></definedNames></workbook>`],
      ["xl/_rels/workbook.xml.rels", `<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", this.xmlGaya()],
      ["xl/worksheets/sheet1.xml", this.xmlLembar(o.lebar, !!o.mendatar)],
      ["xl/worksheets/_rels/sheet1.xml.rels", rel("drawing", "../drawings/drawing1.xml")],
      ["xl/drawings/drawing1.xml", `<xdr:wsDr xmlns:xdr="${NS}/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS}/drawingml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships">` +
        `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>57150</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:ext cx="${o.gambar.cx}" cy="${o.gambar.cy}"/>` +
        `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Logo BPS"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
        `<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`],
      ["xl/drawings/_rels/drawing1.xml.rels", rel("image", "../media/logo.png")],
      ["xl/media/logo.png", o.gambar.png],
    ];
    return zip(isi);
  }
}

const TABEL = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer) => {
  let c = 0xffffffff;
  for (const x of b) c = TABEL[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(berkas: [string, string | Buffer][]): Buffer {
  const badan: Buffer[] = [];
  const daftar: Buffer[] = [];
  let posisi = 0;
  for (const [nama, isi] of berkas) {
    const asli = Buffer.from(isi);
    const padat = deflateRawSync(asli);
    const n = Buffer.from(nama);
    // Bagian yang sama di header lokal dan direktori pusat: versi, bendera, metode, waktu, tanggal, crc, ukuran.
    const umum = Buffer.alloc(26);
    umum.writeUInt16LE(20, 0);
    umum.writeUInt16LE(8, 4);
    umum.writeUInt16LE(0x21, 8); // 1 Januari 1980
    umum.writeUInt32LE(crc32(asli), 10);
    umum.writeUInt32LE(padat.length, 14);
    umum.writeUInt32LE(asli.length, 18);
    umum.writeUInt16LE(n.length, 22);
    const lokal = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), umum, n, padat]);
    const pusat = Buffer.alloc(14);
    pusat.writeUInt32LE(posisi, 10);
    daftar.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), umum, pusat, n]));
    badan.push(lokal);
    posisi += lokal.length;
  }
  const pusat = Buffer.concat(daftar);
  const akhir = Buffer.alloc(22);
  akhir.writeUInt32LE(0x06054b50, 0);
  akhir.writeUInt16LE(berkas.length, 8);
  akhir.writeUInt16LE(berkas.length, 10);
  akhir.writeUInt32LE(pusat.length, 12);
  akhir.writeUInt32LE(posisi, 16);
  return Buffer.concat([...badan, pusat, akhir]);
}
