const express = require('express');
const bcrypt  = require('bcryptjs');
const router  = express.Router();
const User    = require('../models/User');
const { requireLogin } = require('../middleware/auth');

// ── GET /login ────────────────────────────────────────────────────────────────
router.get('/login', (req, res) => {
  // Kalau sudah login, langsung ke dashboard
  if (req.session.user) return res.redirect('/dashboard');
  res.render('auth/login', {
    title: 'Masuk — SILKH',
    error: null
  });
});

// ── POST /login ───────────────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  // Validasi input tidak kosong
  if (!username || !password) {
    return res.render('auth/login', {
      title: 'Masuk — SILKH',
      error: 'Username dan password tidak boleh kosong.'
    });
  }

  try {
    // Cari user di database
    const user = await User.findByUsername(username.trim());

    // Cek user ditemukan dan password cocok
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.render('auth/login', {
        title: 'Masuk — SILKH',
        error: 'Username atau password salah.'
      });
    }

    // Simpan data user ke session (tanpa password_hash)
    req.session.user = {
      id:       user.id,
      nama:     user.nama,
      username: user.username,
      role:     user.role
    };

    // Redirect sesuai role
    const tujuan = req.session.returnTo || (user.role === 'admin' ? '/dashboard' : '/laporan/input');
    delete req.session.returnTo;
    res.redirect(tujuan);

  } catch (err) {
    console.error('Login error:', err);
    res.render('auth/login', {
      title: 'Masuk — SILKH',
      error: 'Terjadi kesalahan sistem. Coba lagi.'
    });
  }
});

// ── GET /logout ───────────────────────────────────────────────────────────────
router.get('/logout', requireLogin, (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

// ── GET / ─────────────────────────────────────────────────────────────────────
router.get('/', (req, res) => {
  if (req.session.user) {
    return res.redirect(req.session.user.role === 'admin' ? '/dashboard' : '/laporan/input');
  }
  res.redirect('/login');
});

module.exports = router;