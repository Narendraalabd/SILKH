const express    = require('express');
const router     = express.Router();
const Laporan    = require('../models/Laporan');
const Kategori   = require('../models/Kategori');
const { hitungRingkasan } = require('../utils/kalkulasi');
const { requireLogin, requireAdmin } = require('../middleware/auth');
const pool = require('../config/db');

const DIVISI = ['toko', 'ikan_tawar', 'ikan_laut', 'minyak'];
const LABEL  = {
  toko:       'A. Pendapatan Toko',
  ikan_tawar: 'B. Pendapatan Ikan Tawar',
  ikan_laut:  'C. Pendapatan Ikan Laut',
  minyak:     'D. Pendapatan Minyak',
};

// ── GET /laporan/input ────────────────────────────────────────────────────────
router.get('/input', requireLogin, async (req, res) => {
  try {
    const hari_ini   = new Date().toISOString().split('T')[0]; // format YYYY-MM-DD
    const tanggal    = req.query.tanggal || hari_ini;

    const [kategori, saldoKemarin, existing] = await Promise.all([
      Kategori.getGrouped(),
      Laporan.getSaldoAkumulatif(tanggal),
      Laporan.findByTanggal(tanggal),
    ]);

    let laporan = null;
    if (existing) {
      laporan = await Laporan.findById(existing.id);
    }

    res.render('laporan/input', {
      title:        'Input Laporan Harian — SILKH',
      pageTitle:    'Input Laporan Harian',
      tanggal,
      kategori,
      saldoKemarin,
      laporan,       // null kalau belum ada, berisi data kalau sudah ada
      DIVISI,
      LABEL,
      error:  req.query.error  || null,
      sukses: req.query.sukses || null,
    });

  } catch (err) {
    console.error('GET /laporan/input error:', err);
    res.redirect('/?error=Terjadi+kesalahan+sistem');
  }
});

// ── POST /laporan/input ───────────────────────────────────────────────────────
router.post('/input', requireLogin, async (req, res) => {
  try {
    const {
      tanggal, nama_kasir, nama_karyawan,
      uang_qris, action
    } = req.body;

    // Validasi tanggal
    if (!tanggal) {
      return res.redirect('/laporan/input?error=Tanggal+tidak+boleh+kosong');
    }

    // Kumpulkan semua item pendapatan dari form
    // Form mengirim array: pendapatan[divisi][index][field]
    const pendapatan  = [];
    const pengeluaran = [];

    for (const div of DIVISI) {
      // Pendapatan
      const katP = req.body[`pen_${div}_kategori`] || [];
      const jmlP = req.body[`pen_${div}_jumlah`]   || [];
      const arrKatP = Array.isArray(katP) ? katP : [katP];
      const arrJmlP = Array.isArray(jmlP) ? jmlP : [jmlP];

      for (let i = 0; i < arrKatP.length; i++) {
        if (arrKatP[i]) {
          pendapatan.push({
            divisi:      div,
            id_kategori: arrKatP[i],
            jumlah:      parseFloat((arrJmlP[i] || '0').replace(/\./g, '').replace(',', '.')) || 0,
          });
        }
      }

      // Pengeluaran
      const katK = req.body[`kel_${div}_kategori`]   || [];
      const jmlK = req.body[`kel_${div}_jumlah`]     || [];
      const ketK = req.body[`kel_${div}_keterangan`] || [];
      const arrKatK = Array.isArray(katK) ? katK : [katK];
      const arrJmlK = Array.isArray(jmlK) ? jmlK : [jmlK];
      const arrKetK = Array.isArray(ketK) ? ketK : [ketK];

      for (let i = 0; i < arrKatK.length; i++) {
        if (arrKatK[i]) {
          pengeluaran.push({
            divisi:      div,
            id_kategori: arrKatK[i],
            jumlah:      parseFloat((arrJmlK[i] || '0').replace(/\./g, '').replace(',', '.')) || 0,
            keterangan:  arrKetK[i] || '',
          });
        }
      }
    }

    // Cek apakah laporan sudah ada
    const existing = await Laporan.findByTanggal(tanggal);

    let id_laporan;

    if (existing) {
      // Laporan sudah ada — update
      if (existing.status === 'terkunci') {
        return res.redirect(`/laporan/input?tanggal=${tanggal}&error=Laporan+sudah+terkunci`);
      }
      await Laporan.update(existing.id, {
        nama_kasir:    nama_kasir    || '',
        nama_karyawan: nama_karyawan || '',
        uang_qris:     parseFloat(uang_qris) || 0,
        updated_by:    req.session.user.id,
      });
      id_laporan = existing.id;
    } else {
      // Laporan belum ada — buat baru
      id_laporan = await Laporan.create({
        tanggal,
        nama_kasir:    nama_kasir    || '',
        nama_karyawan: nama_karyawan || '',
        uang_qris:     parseFloat(uang_qris) || 0,
        kas_kembalian: parseFloat(process.env.KAS_KEMBALIAN) || 500000,
        created_by:    req.session.user.id,
      });
    }

    // Simpan items (hapus lama, insert baru)
    await Laporan.replaceItems(id_laporan, pendapatan, pengeluaran);

    // Kalau admin klik "Simpan & Kunci"
    if (action === 'kunci' && req.session.user.role === 'admin') {
      await Laporan.kunci(id_laporan, req.session.user.id);
      return res.redirect(`/laporan/${id_laporan}?sukses=Laporan+berhasil+dikunci`);
    }

    res.redirect(`/laporan/input?tanggal=${tanggal}&sukses=Laporan+berhasil+disimpan`);

  } catch (err) {
    console.error('POST /laporan/input error:', err);
    const t = req.body.tanggal || '';
    res.redirect(`/laporan/input?tanggal=${t}&error=Terjadi+kesalahan+sistem`);
  }
});

// ── GET /laporan/bulanan ──────────────────────────────────────────────────────
router.get('/bulanan', requireLogin, requireAdmin, async (req, res) => {
  try {
    const bulan = parseInt(req.query.bulan) || new Date().getMonth() + 1;
    const tahun = parseInt(req.query.tahun) || new Date().getFullYear();

    // 1. Rekap per divisi for the month
    const [rekapDivisi] = await pool.execute(`
      SELECT
        ip.divisi,
        COALESCE(SUM(ip.jumlah), 0) as total_pendapatan,
        COALESCE((
          SELECT SUM(ie.jumlah) FROM item_pengeluaran ie
          JOIN laporan_harian lh2 ON ie.id_laporan = lh2.id
          WHERE MONTH(lh2.tanggal) = ? AND YEAR(lh2.tanggal) = ? AND ie.divisi = ip.divisi
        ), 0) as total_pengeluaran
      FROM item_pendapatan ip
      JOIN laporan_harian lh ON ip.id_laporan = lh.id
      WHERE MONTH(lh.tanggal) = ? AND YEAR(lh.tanggal) = ?
      GROUP BY ip.divisi
    `, [bulan, tahun, bulan, tahun]);

    // Build rekap object with laba/rugi and saldo for each divisi
    const rekap = {};
    let grandPendapatan = 0, grandPengeluaran = 0, grandLabaRugi = 0;

    for (const div of DIVISI) {
      const row = rekapDivisi.find(r => r.divisi === div);
      const pendapatan = row ? parseFloat(row.total_pendapatan) : 0;
      const pengeluaran = row ? parseFloat(row.total_pengeluaran) : 0;
      const labaRugi = pendapatan - pengeluaran;

      // Saldo akhir bulan = akumulasi dari awal data sampai akhir bulan
      const lastDay = new Date(tahun, bulan, 0).getDate();
      const endDate = `${tahun}-${String(bulan).padStart(2,'0')}-${String(lastDay).padStart(2,'0')}`;

      const [saldoRows] = await pool.execute(`
        SELECT
          COALESCE(SUM(ip2.jumlah), 0) as total_pen
        FROM item_pendapatan ip2
        JOIN laporan_harian lh2 ON ip2.id_laporan = lh2.id
        WHERE lh2.tanggal <= ? AND ip2.divisi = ?
      `, [endDate, div]);
      const [saldoKelRows] = await pool.execute(`
        SELECT
          COALESCE(SUM(ie2.jumlah), 0) as total_kel
        FROM item_pengeluaran ie2
        JOIN laporan_harian lh2 ON ie2.id_laporan = lh2.id
        WHERE lh2.tanggal <= ? AND ie2.divisi = ?
      `, [endDate, div]);

      const saldoAkhir = parseFloat(saldoRows[0].total_pen) - parseFloat(saldoKelRows[0].total_kel);

      rekap[div] = { pendapatan, pengeluaran, labaRugi, saldoAkhir };
      grandPendapatan += pendapatan;
      grandPengeluaran += pengeluaran;
      grandLabaRugi += labaRugi;
    }

    // 2. Daily recap for the month
    const [harian] = await pool.execute(`
      SELECT
        lh.id, lh.tanggal, lh.status,
        DAYNAME(lh.tanggal) as nama_hari
      FROM laporan_harian lh
      WHERE MONTH(lh.tanggal) = ? AND YEAR(lh.tanggal) = ?
      ORDER BY lh.tanggal ASC
    `, [bulan, tahun]);

    // For each day, get per-divisi pendapatan
    const harianDetail = [];
    for (const h of harian) {
      const dayData = { ...h, divisi: {} };
      let totalHari = 0;
      for (const div of DIVISI) {
        const [penRows] = await pool.execute(
          'SELECT COALESCE(SUM(jumlah), 0) as total FROM item_pendapatan WHERE id_laporan = ? AND divisi = ?',
          [h.id, div]
        );
        const val = parseFloat(penRows[0].total);
        dayData.divisi[div] = val;
        totalHari += val;
      }
      dayData.totalHari = totalHari;
      harianDetail.push(dayData);
    }

    // 3. Stats
    const totalHariInput = harian.length;

    const NAMA_HARI = {
      Monday: 'Senin', Tuesday: 'Selasa', Wednesday: 'Rabu',
      Thursday: 'Kamis', Friday: 'Jumat', Saturday: 'Sabtu', Sunday: 'Minggu'
    };

    res.render('laporan/bulanan', {
      title:   'Laporan Bulanan — SILKH',
      pageTitle: 'Laporan Bulanan',
      bulan, tahun,
      rekap,
      grandPendapatan, grandPengeluaran, grandLabaRugi,
      harianDetail,
      totalHariInput,
      DIVISI, LABEL, NAMA_HARI,
    });

  } catch (err) {
    console.error('GET /laporan/bulanan error:', err);
    res.redirect('/laporan?error=Gagal+memuat+laporan+bulanan');
  }
});

// ── GET /laporan/laba-rugi ────────────────────────────────────────────────────
router.get('/laba-rugi', requireLogin, requireAdmin, async (req, res) => {
  try {
    // Default: first to last day of current month
    const now = new Date();
    const defaultDari = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
    const lastDay = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate();
    const defaultSampai = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(lastDay).padStart(2,'0')}`;

    const dari   = req.query.dari   || defaultDari;
    const sampai = req.query.sampai || defaultSampai;

    // Per-divisi detail: get all items grouped by kategori
    const divisiDetail = {};
    let grandPendapatan = 0, grandPengeluaran = 0;

    for (const div of DIVISI) {
      // Pendapatan per kategori
      const [penRows] = await pool.execute(`
        SELECT k.nama_kategori, COALESCE(SUM(ip.jumlah), 0) as total
        FROM item_pendapatan ip
        JOIN laporan_harian lh ON ip.id_laporan = lh.id
        JOIN kategori k ON ip.id_kategori = k.id
        WHERE lh.tanggal >= ? AND lh.tanggal <= ? AND ip.divisi = ?
        GROUP BY k.id, k.nama_kategori
        ORDER BY k.urutan
      `, [dari, sampai, div]);

      // Pengeluaran per kategori
      const [kelRows] = await pool.execute(`
        SELECT k.nama_kategori, COALESCE(SUM(ie.jumlah), 0) as total
        FROM item_pengeluaran ie
        JOIN laporan_harian lh ON ie.id_laporan = lh.id
        JOIN kategori k ON ie.id_kategori = k.id
        WHERE lh.tanggal >= ? AND lh.tanggal <= ? AND ie.divisi = ?
        GROUP BY k.id, k.nama_kategori
        ORDER BY k.urutan
      `, [dari, sampai, div]);

      const totalPen = penRows.reduce((s, r) => s + parseFloat(r.total), 0);
      const totalKel = kelRows.reduce((s, r) => s + parseFloat(r.total), 0);

      divisiDetail[div] = {
        pendapatan: penRows.map(r => ({ nama: r.nama_kategori, total: parseFloat(r.total) })),
        pengeluaran: kelRows.map(r => ({ nama: r.nama_kategori, total: parseFloat(r.total) })),
        totalPendapatan: totalPen,
        totalPengeluaran: totalKel,
        labaRugi: totalPen - totalKel,
      };

      grandPendapatan += totalPen;
      grandPengeluaran += totalKel;
    }

    const grandLabaRugi = grandPendapatan - grandPengeluaran;

    // Efficiency metric
    const efisiensi = grandPendapatan > 0
      ? Math.round(((grandPendapatan - grandPengeluaran) / grandPendapatan) * 100)
      : 0;

    res.render('laporan/laba-rugi', {
      title:    'Laporan Laba Rugi — SILKH',
      pageTitle: 'Laporan Laba Rugi',
      dari, sampai,
      divisiDetail,
      grandPendapatan, grandPengeluaran, grandLabaRugi,
      efisiensi,
      DIVISI, LABEL,
    });

  } catch (err) {
    console.error('GET /laporan/laba-rugi error:', err);
    res.redirect('/laporan?error=Gagal+memuat+laba+rugi');
  }
});

// ── GET /laporan/:id ──────────────────────────────────────────────────────────
router.get('/:id', requireLogin, async (req, res) => {
  try {
    const laporan = await Laporan.findById(req.params.id);
    if (!laporan) return res.redirect('/laporan?error=Laporan+tidak+ditemukan');

    const saldoKemarin = await Laporan.getSaldoAkumulatif(laporan.tanggal);
    const ringkasan    = hitungRingkasan(
      laporan.pendapatan,
      laporan.pengeluaran,
      saldoKemarin,
      laporan.uang_qris,
      laporan.kas_kembalian
    );

    res.render('laporan/detail', {
      title:     `Laporan ${laporan.tanggal} — SILKH`,
      pageTitle: `Detail Laporan`,
      laporan,
      ringkasan,
      DIVISI,
      LABEL,
      sukses: req.query.sukses || null,
    });
  } catch (err) {
    console.error('GET /laporan/:id error:', err);
    res.redirect('/laporan');
  }
});

// ── POST /laporan/:id/kunci ───────────────────────────────────────────────────
router.post('/:id/kunci', requireLogin, requireAdmin, async (req, res) => {
  try {
    await Laporan.kunci(req.params.id, req.session.user.id);
    res.redirect(`/laporan/${req.params.id}?sukses=Laporan+berhasil+dikunci`);
  } catch (err) {
    console.error('POST kunci error:', err);
    res.redirect(`/laporan/${req.params.id}?error=Gagal+mengunci+laporan`);
  }
});


// ── GET /laporan ──────────────────────────────────────────────────────────────
router.get('/', requireLogin, async (req, res) => {
  try {
    const bulan  = parseInt(req.query.bulan)  || new Date().getMonth() + 1;
    const tahun  = parseInt(req.query.tahun)  || new Date().getFullYear();
    const status = req.query.status || 'semua';
    const page   = parseInt(req.query.page)   || 1;
    const limit  = 10;
    const offset = (page - 1) * limit;

    // Query laporan dengan kalkulasi total dari item
    let whereClause = `
      WHERE MONTH(lh.tanggal) = ? AND YEAR(lh.tanggal) = ?
    `;
    const params = [bulan, tahun];

    if (status !== 'semua') {
      whereClause += ' AND lh.status = ?';
      params.push(status);
    }

    const [laporan] = await pool.execute(`
      SELECT
        lh.id,
        lh.tanggal,
        lh.status,
        lh.nama_kasir,
        DAYNAME(lh.tanggal) as nama_hari,
        COALESCE(SUM(ip.jumlah), 0) as total_pendapatan,
        COALESCE((
          SELECT SUM(ie2.jumlah)
          FROM item_pengeluaran ie2
          WHERE ie2.id_laporan = lh.id
        ), 0) as total_pengeluaran,
        lh.uang_qris,
        lh.kas_kembalian
      FROM laporan_harian lh
      LEFT JOIN item_pendapatan ip ON ip.id_laporan = lh.id
      ${whereClause}
      GROUP BY lh.id
      ORDER BY lh.tanggal DESC
      LIMIT ? OFFSET ?
    `, [...params, limit, offset]);

    // Hitung laba/rugi dan uang cash untuk tiap baris
    const laporanDenganHitungan = laporan.map(l => {
      const labaRugi = parseFloat(l.total_pendapatan) - parseFloat(l.total_pengeluaran);
      const uangCash = labaRugi - parseFloat(l.uang_qris) - parseFloat(l.kas_kembalian);
      return {
        ...l,
        labaRugi,
        uangCash,
        total_pendapatan: parseFloat(l.total_pendapatan),
        total_pengeluaran: parseFloat(l.total_pengeluaran),
      };
    });

    // Hitung total untuk pagination
    const [countResult] = await pool.execute(`
      SELECT COUNT(*) as total FROM laporan_harian lh
      ${whereClause}
    `, params);

    const totalData  = countResult[0].total;
    const totalPage  = Math.ceil(totalData / limit);

    // Nama hari dalam bahasa Indonesia
    const NAMA_HARI = {
      Monday: 'Senin', Tuesday: 'Selasa', Wednesday: 'Rabu',
      Thursday: 'Kamis', Friday: 'Jumat', Saturday: 'Sabtu', Sunday: 'Minggu'
    };

    res.render('laporan/daftar', {
      title:       'Daftar Laporan — SILKH',
      pageTitle:   'Daftar Laporan',
      laporan:     laporanDenganHitungan,
      bulan, tahun, status, page, totalPage, totalData, limit,
      NAMA_HARI,
      error:  req.query.error  || null,
      sukses: req.query.sukses || null,
    });

  } catch (err) {
    console.error('GET /laporan error:', err);
    res.redirect('/?error=Terjadi+kesalahan');
  }
});

module.exports = router;