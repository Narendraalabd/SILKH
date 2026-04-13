// Pastikan user sudah login
// Kalau belum, redirect ke halaman login
function requireLogin(req, res, next) {
  if (req.session && req.session.user) {
    return next();
  }
  req.session.returnTo = req.originalUrl;
  res.redirect('/login');
}

// Pastikan user adalah admin
// Kalau bukan, tampilkan halaman 403 Forbidden
function requireAdmin(req, res, next) {
  if (req.session && req.session.user && req.session.user.role === 'admin') {
    return next();
  }
  res.status(403).render('403', {
    title: 'Akses Ditolak',
    message: 'Halaman ini hanya bisa diakses oleh Admin.'
  });
}

module.exports = { requireLogin, requireAdmin };