const pool = require('../config/db');

const User = {

  // Cari user berdasarkan username (dipakai saat login)
  async findByUsername(username) {
    const [rows] = await pool.execute(
      'SELECT * FROM users WHERE username = ? AND is_active = 1',
      [username]
    );
    return rows[0] || null;
  },

  // Cari user berdasarkan ID (dipakai untuk cek sesi dan admin toggle)
  async findById(id) {
    const [rows] = await pool.execute(
      'SELECT id, nama, username, role, is_active FROM users WHERE id = ?',
      [id]
    );
    return rows[0] || null;
  },


  // Ambil semua user (untuk halaman kelola pengguna)
  async findAll() {
    const [rows] = await pool.execute(
      'SELECT id, nama, username, role, is_active, created_at FROM users ORDER BY created_at DESC'
    );
    return rows;
  },

  // Buat user baru
  async create({ nama, username, password_hash, role }) {
    const [result] = await pool.execute(
      'INSERT INTO users (nama, username, password_hash, role) VALUES (?, ?, ?, ?)',
      [nama, username, password_hash, role]
    );
    return result.insertId;
  },

  // Update status aktif user
  async setActive(id, is_active) {
    await pool.execute(
      'UPDATE users SET is_active = ? WHERE id = ?',
      [is_active, id]
    );
  },

  // Update password
  async updatePassword(id, password_hash) {
    await pool.execute(
      'UPDATE users SET password_hash = ? WHERE id = ?',
      [password_hash, id]
    );
  }

};

module.exports = User;