-- Persediaan P1 (tanpa tabel sementara). Jalankan SELURUH isi file di Supabase SQL Editor.
-- Aman diulang: tabel, barang, dan saldo awal tidak dobel.
create table if not exists pengelola_persediaan (user_id text primary key);
create table if not exists barang (
  barang_id uuid primary key default gen_random_uuid(),
  nama text not null, satuan text not null,
  kelompok text not null default 'REGULER' check (kelompok in ('REGULER','SISA_KEGIATAN')),
  foto_file_id text, aktif boolean not null default true,
  unique (nama, satuan, kelompok)
);
create table if not exists stok_masuk (
  stok_id uuid primary key default gen_random_uuid(),
  barang_id uuid not null references barang(barang_id),
  tanggal date not null, urutan int not null default 0,
  harga bigint not null check (harga >= 0),
  jumlah int not null check (jumlah >= 0), sisa int not null check (sisa >= 0),
  keterangan text
);
create index if not exists stok_masuk_barang on stok_masuk(barang_id);
-- Hanya server (service role) yang boleh mengakses.
alter table pengelola_persediaan enable row level security;
alter table barang enable row level security;
alter table stok_masuk enable row level security;

-- Saldo awal dari BA Stok Opname 11-12-2026 (Sheet1). Satu baris BA = satu lapisan harga.
-- Ditulis sebagai SATU perintah, jadi tidak bergantung pada tabel sementara.
with awal (urutan, nama, satuan, harga, jumlah) as (values
(1,'Amplop Coklat Folio','Buah',750,191),
(2,'Amplop Coklat Folio','Buah',720,500),
(3,'Amplop Coklat Folio Cetakan','Buah',1725,473),
(4,'Amplop Coklat Sedang Cetakan','Pak',95000,10),
(5,'Amplop Kecil (125X90)Mm','Dos',17500,4),
(6,'Amplop Sedang (229X110)Mm','Dos',25000,3),
(7,'Ballpoint 4 Warna','Buah',10500,51),
(8,'Ballpoint Gell','Buah',3500,73),
(9,'Ballpoint Petugas Spkrt 2027','Buah',8000,86),
(10,'Ballpoint Pilot Boiliner','Buah',19500,99),
(11,'Ballpoint Responden Spkrt 2027','Buah',4000,2280),
(12,'Ballpoint Standart Ae-7 Fine','Buah',2150,16),
(13,'Binder Clip 111','Dos',7250,34),
(14,'Binder Clip 155','Dos',9500,14),
(15,'Binder Clip107','Dos',6000,10),
(16,'Box Arsip','Unit',13000,176),
(17,'Buku 2 Pedoman Pendata Susenas Maret 2027','Buku',5950,55),
(18,'Buku 3 Pedoman Pemeriksa Susenas Maret 2027','Buku',9850,29),
(19,'Buku 4 Konsep dan Definisi Susenas Maret 2027','Buku',72000,82),
(20,'Buku Pedoman Seruti 2027','Buku',13800,32),
(21,'Cartridge 280A','Buah',210000,4),
(22,'Cartridge Cf 226 A','Buah',210000,24),
(23,'Cartridge Cf 280 A','Buah',210000,4),
(24,'Cartridge Cf 289 A','Buah',850000,9),
(25,'Cartridge Cz 192 A','Buah',700000,1),
(26,'Cutter','Buah',17000,5),
(27,'Dispenser Besar Lakban','Buah',32500,1),
(28,'Dispenser Kecil Lakban','Buah',37000,1),
(29,'Double Tape 1 Inchi','Rol',7250,1),
(30,'Double Tape 1/2 Inchi','Rol',4000,9),
(31,'Double Tape Foam','Rol',13875,1),
(32,'Flashdisk 128 Gb','Buah',210000,1),
(33,'Flashdisk 64 Gb','Buah',120000,17),
(34,'Isi Cuter','Pcs',7250,5),
(35,'Isi Staples Hd-50 (24/6)','Dos',7500,38),
(36,'Isi Steples Hd-50 (23/13)','Dos',22500,9),
(37,'Isi Steples Sdi Hd-10','Dos',3000,62),
(38,'Kertas A4 70 Gr Sinar Dunia','Rim',48500,1),
(39,'Kertas F4 70 Gr Sinar Dunia','Rim',57000,12),
(40,'Kertas Sticker','Pak',37500,2),
(41,'Kuesioner HP 2027','Set',700,300),
(42,'Kuesioner HP-JA 2027','Set',1400,12),
(43,'Kuesioner HP-JK 2027','Set',700,12),
(44,'Kuesioner HP-JP 2027','Set',1400,24),
(45,'Kuesioner HP-JR 2027','Set',700,24),
(46,'Kuesioner HP-JS 2027','Set',1400,24),
(47,'Kuesioner HP-JTB 2027','Set',1400,24),
(48,'Kuesioner HP-JTDL 2027','Set',700,12),
(49,'Kuesioner HPT 2027','Set',700,48),
(50,'Kuesioner Se2026-L','Set',1240,316),
(51,'Kuesioner Se2026-L.Ub','Set',1040,51),
(52,'Kuesioner Seruti Inti (VSERUTI27.INTI)','Set',1800,235),
(53,'Kuesioner Susenas Konsumsi dan Pengeluaran Maret 2027 (VSEN27.KP)','Set',8200,959),
(54,'Kuesioner Susenas Maret 2027 (VSEN27.K)','Set',5000,705),
(55,'Kuesioner VPKRT27-BL','Set',2100,1226),
(56,'Kuesioner VPKRT27-BLp','Set',350,4902),
(57,'Kuesioner VPKRT27-HR','Set',3500,21),
(58,'Kuesioner VPKRT27-HRp','Set',350,102),
(59,'Kuesioner VPKRT27-KK','Set',300,24),
(60,'Kuesioner VPKRT27-LK','Set',12600,29),
(61,'Kuesioner VPKRT27-S','Set',10600,29),
(62,'Kuesioner VSEN27.DSRT','Set',350,82),
(63,'Kuesioner VSEN27.DSSLS','Set',750,82),
(64,'Kuesioner VSEN27.P','Set',2500,82),
(65,'Lakban Bening 1 Inch','Rol',7250,10),
(66,'Lakban Bening 2 Inch','Rol',15000,13),
(67,'Lakban Hitam 2 Inch','Rol',15000,3),
(68,'Lem Povinal 112','Buah',7500,1),
(69,'Lem Povinal 112','Buah',6500,12),
(70,'Lem Stick Bantex 22 Gr','Buah',15000,8),
(71,'Lem Stick Bantex 35 Gr','Buah',19500,24),
(72,'Maintenance Box PXMB3/T6711','Unit',650000,2),
(73,'Maintenance Box Pxmb9/C9345','Unit',725000,1),
(90,'Maintenance Box Pxmb9/C9345','Unit',800000,4),
(74,'Map Plastik Kancing','Buah',4000,9),
(75,'Map Plastik Kancing','Buah',4500,50),
(76,'Map Snel Kertas','Buah',2800,400),
(77,'Map Snel Plastik','Buah',9500,116),
(78,'Map Snel Plastik Bussines File','Buah',4000,50),
(79,'Map Warna Bps','Buah',4500,775),
(80,'Odner Dokumen','Buah',30500,5),
(81,'Odner Kwitansi','Buah',30500,9),
(82,'Papan Alas Tulis Spkrt 2027','Buah',15000,86),
(83,'Paper Clip Kecil','Dos',3000,4),
(84,'Paper Clip Kecil','Buah',5750,50),
(85,'Penggaris 30 Cm','Buah',5500,5),
(86,'Penggaris 60 Cm','Buah',9500,8),
(87,'Penghapus Pensil','Buah',3500,158),
(88,'Penghapus Pensil 4B','Buah',1695,38),
(89,'Pensil 2B','Buah',4500,171),
(90,'Post-It Besar','Pak',13000,23),
(91,'Post-It Kecil','Pak',9000,12),
(92,'Post-It Sedang','Pak',10500,18),
(93,'Spidol Kecil Warna','Buah',2000,32),
(94,'Spidol White Board','Buah',8500,10),
(95,'Stabillo Warna','Buah',10500,49),
(96,'Stabilo','Buah',11000,8),
(97,'Stepler Hd 10','Buah',19500,3),
(98,'Stepler Hd 50','Buah',75000,4),
(99,'Stiker Se2026 (2)','Set',203,52141),
(100,'Stopmap Arsip','Buah',3450,900),
(101,'Stopmap Kertas','Buah',850,187),
(102,'Suplemen Survei Harga Produsen 2027','Set',2100,56),
(103,'Timbangan Digital Spkrt 2027','Unit',50000,29),
(104,'Tinta 003 C','Unit',90000,2),
(105,'Tinta 003 M','Unit',90000,2),
(106,'Tinta 003 Y','Unit',90000,2),
(107,'Tinta 008 B','Unit',340000,5),
(108,'Tinta 008 C','Unit',275000,5),
(109,'Tinta 008 M','Unit',275000,5),
(110,'Tinta 008 Y','Unit',275000,4),
(111,'Tinta Stempel','Buah',60000,3),
(129,'Tinta Stempel','Buah',9500,3),
(112,'Tinta T6641 B','Unit',100000,4),
(113,'Tinta T6642 C','Unit',100000,3),
(114,'Tinta T6643 M','Unit',100000,4),
(115,'Tinta T6644 Y','Unit',100000,4),
(116,'Tipex Cair Kenko','Buah',7000,3),
(117,'Tipex Kertas Kenko','Buah',7500,21)
),
baru as (
  insert into barang (nama, satuan) select distinct nama, satuan from awal
  on conflict do nothing
  returning barang_id, nama, satuan, kelompok
),
semua as (
  select barang_id, nama, satuan from baru
  union
  select barang_id, nama, satuan from barang where kelompok = 'REGULER'
)
insert into stok_masuk (barang_id, tanggal, urutan, harga, jumlah, sisa, keterangan)
select s.barang_id, date '2026-12-11', a.urutan, a.harga, a.jumlah, a.jumlah, 'Saldo awal'
from awal a join semua s on s.nama = a.nama and s.satuan = a.satuan
where not exists (select 1 from stok_masuk where keterangan = 'Saldo awal');

-- Pemeriksaan hasil.
select (select count(*) from barang) as jumlah_barang,
       count(*) as baris_saldo_awal,
       sum(jumlah) as total_jumlah,
       sum(jumlah * harga) as total_nilai
from stok_masuk where keterangan = 'Saldo awal';

-- Menunjuk pengelola: ganti NIP di bawah lalu jalankan baris ini.
-- insert into pengelola_persediaan select user_id::text from users where id_pegawai = 'ISI_NIP_ATAU_ID_PEGAWAI';