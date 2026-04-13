const express = require('express');
const router  = express.Router();
const { requireLogin, requireAdmin } = require('../middleware/auth');
const pool = require('../config/db');
const { hitungRingkasan } = require('../utils/kalkulasi');

const DIVISI = ['toko', 'ikan_tawar', 'ikan_laut', 'minyak'];

router.get('/', requireLogin, async (req, res) => {
  try {
    const now   = new Date();
    const bulan = now.getMonth() + 1;
    const tahun = now.getFullYear();
    const today = now.toISOString().split('T')[0];

    // 1. Laporan bulan ini (count)
    const [countRows] = await pool.execute(`
      SELECT COUNT(*) as total FROM laporan_harian
      WHERE MONTH(tanggal) = ? AND YEAR(tanggal) = ?
    `, [bulan, tahun]);
    const totalLaporan = countRows[0].total;

    // 2. Total pendapatan bulan ini
    const [penRows] = await pool.execute(`
      SELECT COALESCE(SUM(ip.jumlah), 0) as total
      FROM item_pendapatan ip
      JOIN laporan_harian lh ON ip.id_laporan = lh.id
      WHERE MONTH(lh.tanggal) = ? AND YEAR(lh.tanggal) = ?
    `, [bulan, tahun]);
    const totalPendapatan = parseFloat(penRows[0].total);

    // 3. Total pengeluaran bulan ini
    const [kelRows] = await pool.execute(`
      SELECT COALESCE(SUM(ie.jumlah), 0) as total
      FROM item_pengeluaran ie
      JOIN laporan_harian lh ON ie.id_laporan = lh.id
      WHERE MONTH(lh.tanggal) = ? AND YEAR(lh.tanggal) = ?
    `, [bulan, tahun]);
    const totalPengeluaran = parseFloat(kelRows[0].total);
    const labaBersih = totalPendapatan - totalPengeluaran;

    // 4. Laporan hari ini
    const [todayRows] = await pool.execute(
      'SELECT * FROM laporan_harian WHERE tanggal = ?', [today]
    );
    const laporanHariIni = todayRows[0] || null;

    // 5. Ringkasan hari ini per divisi (if laporan exists)
    let ringkasanHariIni = null;
    if (laporanHariIni) {
      const Laporan = require('../models/Laporan');
      const laporan = await Laporan.findById(laporanHariIni.id);
      const saldoKemarin = await Laporan.getSaldoAkumulatif(today);
      ringkasanHariIni = hitungRingkasan(
        laporan.pendapatan, laporan.pengeluaran,
        saldoKemarin, laporan.uang_qris, laporan.kas_kembalian
      );
    }

    // 6. 5 laporan terakhir
    const [recentRows] = await pool.execute(`
      SELECT
        lh.id, lh.tanggal, lh.status, lh.nama_kasir,
        DAYNAME(lh.tanggal) as nama_hari,
        COALESCE(SUM(ip.jumlah), 0) as total_pendapatan
      FROM laporan_harian lh
      LEFT JOIN item_pendapatan ip ON ip.id_laporan = lh.id
      GROUP BY lh.id
      ORDER BY lh.tanggal DESC
      LIMIT 5
    `);

    const NAMA_HARI = {
      Monday: 'Senin', Tuesday: 'Selasa', Wednesday: 'Rabu',
      Thursday: 'Kamis', Friday: 'Jumat', Saturday: 'Sabtu', Sunday: 'Minggu'
    };

    res.render('dashboard', {
      title:     'Dashboard — SILKH',
      pageTitle: 'Dashboard',
      totalLaporan,
      totalPendapatan,
      totalPengeluaran,
      labaBersih,
      laporanHariIni,
      ringkasanHariIni,
      recentRows,
      bulan, tahun,
      DIVISI,
      NAMA_HARI,
    });

  } catch (err) {
    console.error('GET /dashboard error:', err);
    res.render('dashboard', {
      title: 'Dashboard — SILKH',
      pageTitle: 'Dashboard',
      totalLaporan: 0,
      totalPendapatan: 0,
      totalPengeluaran: 0,
      labaBersih: 0,
      laporanHariIni: null,
      ringkasanHariIni: null,
      recentRows: [],
      bulan: new Date().getMonth() + 1,
      tahun: new Date().getFullYear(),
      DIVISI: [],
      NAMA_HARI: {},
    });
  }
});

module.exports = router;