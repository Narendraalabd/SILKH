const pool = require('../config/db');

const Kategori = {

  // Ambil semua kategori aktif, dikelompokkan per divisi dan jenis
  async findAll() {
    const [rows] = await pool.execute(`
      SELECT * FROM kategori
      WHERE is_active = 1
      ORDER BY divisi, jenis, urutan
    `);
    return rows;
  },

  // Ambil SEMUA kategori (termasuk nonaktif) — untuk halaman admin
  async findAllAdmin() {
    const [rows] = await pool.execute(`
      SELECT * FROM kategori
      ORDER BY divisi, jenis, urutan
    `);
    return rows;
  },

  // Ambil kategori per divisi dan jenis (untuk dropdown form)
  async findByDivisiJenis(divisi, jenis) {
    const [rows] = await pool.execute(`
      SELECT * FROM kategori
      WHERE divisi = ? AND jenis = ? AND is_active = 1
      ORDER BY urutan
    `, [divisi, jenis]);
    return rows;
  },

  // Cari kategori berdasarkan ID
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM kategori WHERE id = ?', [id]);
    return rows[0] || null;
  },

  // Buat kategori baru
  async create({ divisi, jenis, nama_kategori, urutan }) {
    const [result] = await pool.execute(`
      INSERT INTO kategori (divisi, jenis, nama_kategori, urutan) VALUES (?, ?, ?, ?)
    `, [divisi, jenis, nama_kategori, urutan || 0]);
    return result.insertId;
  },

  // Update kategori
  async update(id, { nama_kategori, urutan }) {
    await pool.execute(`
      UPDATE kategori SET nama_kategori = ?, urutan = ? WHERE id = ?
    `, [nama_kategori, urutan || 0, id]);
  },

  // Toggle status aktif/nonaktif
  async toggleActive(id) {
    await pool.execute(`
      UPDATE kategori SET is_active = NOT is_active WHERE id = ?
    `, [id]);
  },

  // Kelompokkan semua kategori jadi object terstruktur
  // Hasil: { toko: { pendapatan: [...], pengeluaran: [...] }, ikan_tawar: {...}, ... }
  async getGrouped() {
    const rows = await this.findAll();
    const grouped = {
      toko:       { pendapatan: [], pengeluaran: [] },
      ikan_tawar: { pendapatan: [], pengeluaran: [] },
      ikan_laut:  { pendapatan: [], pengeluaran: [] },
      minyak:     { pendapatan: [], pengeluaran: [] },
    };
    for (const row of rows) {
      if (grouped[row.divisi] && grouped[row.divisi][row.jenis]) {
        grouped[row.divisi][row.jenis].push(row);
      }
    }
    return grouped;
  },

  // Kelompokkan SEMUA kategori (termasuk nonaktif) — untuk admin
  async getGroupedAdmin() {
    const rows = await this.findAllAdmin();
    const grouped = {
      toko:       { pendapatan: [], pengeluaran: [] },
      ikan_tawar: { pendapatan: [], pengeluaran: [] },
      ikan_laut:  { pendapatan: [], pengeluaran: [] },
      minyak:     { pendapatan: [], pengeluaran: [] },
    };
    for (const row of rows) {
      if (grouped[row.divisi] && grouped[row.divisi][row.jenis]) {
        grouped[row.divisi][row.jenis].push(row);
      }
    }
    return grouped;
  }

};

module.exports = Kategori;