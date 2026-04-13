const express  = require('express');
const bcrypt   = require('bcryptjs');
const router   = express.Router();
const { requireLogin, requireAdmin } = require('../middleware/auth');
const Kategori = require('../models/Kategori');
const User     = require('../models/User');

const DIVISI = ['toko', 'ikan_tawar', 'ikan_laut', 'minyak'];
const DIVISI_LABEL = { toko: 'Toko', ikan_tawar: 'Ikan Tawar', ikan_laut: 'Ikan Laut', minyak: 'Minyak' };

// ══════════════════════════════════════════════════════════════════════════════
//  KELOLA KATEGORI
// ══════════════════════════════════════════════════════════════════════════════

// ── GET /admin/kategori ───────────────────────────────────────────────────────
router.get('/kategori', requireLogin, requireAdmin, async (req, res) => {
  try {
    const kategori = await Kategori.getGroupedAdmin();

    res.render('admin/kategori', {
      title:     'Kelola Kategori — SILKH',
      pageTitle: 'Kelola Kategori',
      kategori,
      DIVISI,
      DIVISI_LABEL,
      error:  req.query.error  || null,
      sukses: req.query.sukses || null,
    });
  } catch (err) {
    console.error('GET /admin/kategori error:', err);
    res.redirect('/dashboard?error=Gagal+memuat+kategori');
  }
});

// ── POST /admin/kategori ──────────────────────────────────────────────────────
router.post('/kategori', requireLogin, requireAdmin, async (req, res) => {
  try {
    const { divisi, jenis, nama_kategori, urutan } = req.body;

    if (!divisi || !jenis || !nama_kategori) {
      return res.redirect('/admin/kategori?error=Semua+field+wajib+diisi');
    }

    await Kategori.create({
      divisi,
      jenis,
      nama_kategori: nama_kategori.trim(),
      urutan: parseInt(urutan) || 0,
    });

    res.redirect('/admin/kategori?sukses=Kategori+berhasil+ditambahkan');
  } catch (err) {
    console.error('POST /admin/kategori error:', err);
    res.redirect('/admin/kategori?error=Gagal+menambah+kategori');
  }
});

// ── POST /admin/kategori/:id/update ───────────────────────────────────────────
router.post('/kategori/:id/update', requireLogin, requireAdmin, async (req, res) => {
  try {
    const { nama_kategori, urutan } = req.body;
    await Kategori.update(req.params.id, {
      nama_kategori: nama_kategori.trim(),
      urutan: parseInt(urutan) || 0,
    });
    res.redirect('/admin/kategori?sukses=Kategori+berhasil+diperbarui');
  } catch (err) {
    console.error('POST /admin/kategori/:id/update error:', err);
    res.redirect('/admin/kategori?error=Gagal+memperbarui+kategori');
  }
});

// ── POST /admin/kategori/:id/toggle ───────────────────────────────────────────
router.post('/kategori/:id/toggle', requireLogin, requireAdmin, async (req, res) => {
  try {
    await Kategori.toggleActive(req.params.id);
    res.redirect('/admin/kategori?sukses=Status+kategori+berhasil+diubah');
  } catch (err) {
    console.error('POST /admin/kategori/:id/toggle error:', err);
    res.redirect('/admin/kategori?error=Gagal+mengubah+status+kategori');
  }
});


// ══════════════════════════════════════════════════════════════════════════════
//  KELOLA PENGGUNA
// ══════════════════════════════════════════════════════════════════════════════

// ── GET /admin/users ──────────────────────────────────────────────────────────
router.get('/users', requireLogin, requireAdmin, async (req, res) => {
  try {
    const users = await User.findAll();

    res.render('admin/users', {
      title:     'Kelola Pengguna — SILKH',
      pageTitle: 'Kelola Pengguna',
      users,
      error:  req.query.error  || null,
      sukses: req.query.sukses || null,
    });
  } catch (err) {
    console.error('GET /admin/users error:', err);
    res.redirect('/dashboard?error=Gagal+memuat+daftar+pengguna');
  }
});

// ── POST /admin/users ─────────────────────────────────────────────────────────
router.post('/users', requireLogin, requireAdmin, async (req, res) => {
  try {
    const { nama, username, password, role } = req.body;

    if (!nama || !username || !password) {
      return res.redirect('/admin/users?error=Semua+field+wajib+diisi');
    }

    // Cek username duplikat
    const existing = await User.findByUsername(username.trim());
    if (existing) {
      return res.redirect('/admin/users?error=Username+sudah+digunakan');
    }

    const password_hash = await bcrypt.hash(password, 10);
    await User.create({
      nama: nama.trim(),
      username: username.trim(),
      password_hash,
      role: role || 'kasir',
    });

    res.redirect('/admin/users?sukses=Pengguna+berhasil+ditambahkan');
  } catch (err) {
    console.error('POST /admin/users error:', err);
    res.redirect('/admin/users?error=Gagal+menambah+pengguna');
  }
});

// ── POST /admin/users/:id/toggle ──────────────────────────────────────────────
router.post('/users/:id/toggle', requireLogin, requireAdmin, async (req, res) => {
  try {
    // Jangan bisa nonaktifkan diri sendiri
    if (parseInt(req.params.id) === req.session.user.id) {
      return res.redirect('/admin/users?error=Tidak+bisa+menonaktifkan+akun+sendiri');
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.redirect('/admin/users?error=Pengguna+tidak+ditemukan');
    }

    await User.setActive(req.params.id, user.is_active ? 0 : 1);
    res.redirect('/admin/users?sukses=Status+pengguna+berhasil+diubah');
  } catch (err) {
    console.error('POST /admin/users/:id/toggle error:', err);
    res.redirect('/admin/users?error=Gagal+mengubah+status+pengguna');
  }
});

// ── POST /admin/users/:id/reset-password ──────────────────────────────────────
router.post('/users/:id/reset-password', requireLogin, requireAdmin, async (req, res) => {
  try {
    const { password } = req.body;
    if (!password || password.length < 6) {
      return res.redirect('/admin/users?error=Password+minimal+6+karakter');
    }
    const password_hash = await bcrypt.hash(password, 10);
    await User.updatePassword(req.params.id, password_hash);
    res.redirect('/admin/users?sukses=Password+berhasil+direset');
  } catch (err) {
    console.error('POST /admin/users/:id/reset-password error:', err);
    res.redirect('/admin/users?error=Gagal+mereset+password');
  }
});

module.exports = router;