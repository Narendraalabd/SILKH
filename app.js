require('dotenv').config();
const express    = require('express');
const session    = require('express-session');
const path       = require('path');

const app = express();

// ── View engine ──────────────────────────────────────────────────────────────
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// ── Middleware ───────────────────────────────────────────────────────────────
app.use(express.urlencoded({ extended: true }));  // baca data dari form HTML
app.use(express.json());                           // baca data JSON
app.use(express.static(path.join(__dirname, 'public'))); // sajikan CSS/JS/gambar

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 } // sesi aktif 8 jam
}));

// ── Variabel global untuk semua view ─────────────────────────────────────────
// Ini supaya setiap halaman EJS bisa akses data user yang login
app.use((req, res, next) => {
  res.locals.user         = req.session.user || null;
  res.locals.currentPath  = req.path;
  next();
});

// ── Routes ───────────────────────────────────────────────────────────────────
const authRoutes    = require('./routes/auth');
const laporanRoutes = require('./routes/laporan');
const adminRoutes   = require('./routes/admin');
const dashboardRoutes = require('./routes/dashboard');

app.use('/',         authRoutes);
app.use('/dashboard', dashboardRoutes); 
app.use('/laporan',  laporanRoutes);
app.use('/admin',    adminRoutes);

// ── 404 handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).render('404', { title: 'Halaman Tidak Ditemukan' });
});

// ── Start server ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Server SILKH berjalan di http://localhost:${PORT}`);
});