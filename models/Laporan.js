const pool = require('../config/db');

const Laporan = {

  // Cek apakah laporan untuk tanggal tertentu sudah ada
  async findByTanggal(tanggal) {
    const [rows] = await pool.execute(
      'SELECT * FROM laporan_harian WHERE tanggal = ?',
      [tanggal]
    );
    return rows[0] || null;
  },

  // Ambil laporan berdasarkan ID beserta semua item-nya
  async findById(id) {
    const [rows] = await pool.execute(
      'SELECT * FROM laporan_harian WHERE id = ?',
      [id]
    );
    if (!rows[0]) return null;

    const laporan = rows[0];

    // Ambil item pendapatan
    const [pendapatan] = await pool.execute(`
      SELECT ip.*, k.nama_kategori, k.divisi
      FROM item_pendapatan ip
      JOIN kategori k ON ip.id_kategori = k.id
      WHERE ip.id_laporan = ?
      ORDER BY ip.divisi, ip.urutan
    `, [id]);

    // Ambil item pengeluaran
    const [pengeluaran] = await pool.execute(`
      SELECT ie.*, k.nama_kategori, k.divisi
      FROM item_pengeluaran ie
      JOIN kategori k ON ie.id_kategori = k.id
      WHERE ie.id_laporan = ?
      ORDER BY ie.divisi, ie.urutan
    `, [id]);

    laporan.pendapatan = pendapatan;
    laporan.pengeluaran = pengeluaran;
    return laporan;
  },

  // Ambil saldo hari sebelumnya per divisi
  // Saldo = jumlah semua saldo_hari_ini dari hari ke hari
  // Tapi kita simpan lebih simpel: ambil dari laporan terakhir sebelum tanggal ini
  async getSaldoKemarin(tanggal) {
    // Cari laporan terakhir sebelum tanggal ini
    const [rows] = await pool.execute(`
      SELECT id FROM laporan_harian
      WHERE tanggal < ? AND status = 'terkunci'
      ORDER BY tanggal DESC LIMIT 1
    `, [tanggal]);

    if (!rows[0]) {
      // Belum ada laporan sebelumnya, saldo kemarin = 0
      return { toko: 0, ikan_tawar: 0, ikan_laut: 0, minyak: 0 };
    }

    const idKemarin = rows[0].id;

    // Hitung saldo per divisi dari laporan kemarin
    // Saldo = total pendapatan - total pengeluaran
    const divisi = ['toko', 'ikan_tawar', 'ikan_laut', 'minyak'];
    const saldo = {};

    for (const div of divisi) {
      const [pen] = await pool.execute(
        'SELECT COALESCE(SUM(jumlah), 0) as total FROM item_pendapatan WHERE id_laporan = ? AND divisi = ?',
        [idKemarin, div]
      );
      const [kel] = await pool.execute(
        'SELECT COALESCE(SUM(jumlah), 0) as total FROM item_pengeluaran WHERE id_laporan = ? AND divisi = ?',
        [idKemarin, div]
      );
      // Saldo kemarin = saldo kemarin dari hari sebelumnya + laba hari kemarin
      // Untuk simplifikasi, kita hitung akumulatif dari awal
      saldo[div] = parseFloat(pen[0].total) - parseFloat(kel[0].total);
    }

    // Sebenarnya saldo kemarin adalah akumulasi, bukan hanya 1 hari
    // Kita hitung saldo akumulatif sampai hari kemarin
    return await this.getSaldoAkumulatif(tanggal);
  },

  // Hitung saldo akumulatif per divisi sampai sebelum tanggal ini
  async getSaldoAkumulatif(tanggal) {
    const divisi = ['toko', 'ikan_tawar', 'ikan_laut', 'minyak'];
    const saldo  = {};

    for (const div of divisi) {
      // Total pendapatan semua hari sebelum tanggal ini
      const [pen] = await pool.execute(`
        SELECT COALESCE(SUM(ip.jumlah), 0) as total
        FROM item_pendapatan ip
        JOIN laporan_harian lh ON ip.id_laporan = lh.id
        WHERE lh.tanggal < ? AND ip.divisi = ?
      `, [tanggal, div]);

      // Total pengeluaran semua hari sebelum tanggal ini
      const [kel] = await pool.execute(`
        SELECT COALESCE(SUM(ie.jumlah), 0) as total
        FROM item_pengeluaran ie
        JOIN laporan_harian lh ON ie.id_laporan = lh.id
        WHERE lh.tanggal < ? AND ie.divisi = ?
      `, [tanggal, div]);

      saldo[div] = parseFloat(pen[0].total) - parseFloat(kel[0].total);
    }

    return saldo;
  },

  // Simpan laporan baru (INSERT)
  async create({ tanggal, nama_kasir, nama_karyawan, uang_qris, kas_kembalian, created_by }) {
    const [result] = await pool.execute(`
      INSERT INTO laporan_harian
        (tanggal, nama_kasir, nama_karyawan, uang_qris, kas_kembalian, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [tanggal, nama_kasir, nama_karyawan || '', uang_qris, kas_kembalian, created_by]);
    return result.insertId;
  },

  // Update laporan yang sudah ada (UPDATE header saja)
  async update(id, { nama_kasir, nama_karyawan, uang_qris, updated_by }) {
    await pool.execute(`
      UPDATE laporan_harian
      SET nama_kasir = ?, nama_karyawan = ?, uang_qris = ?, updated_by = ?
      WHERE id = ? AND status = 'draft'
    `, [nama_kasir, nama_karyawan || '', uang_qris, updated_by, id]);
  },

  // Hapus semua item lalu insert ulang (strategi paling simpel untuk update items)
  async replaceItems(id_laporan, pendapatan, pengeluaran) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Hapus semua item lama
      await conn.execute('DELETE FROM item_pendapatan  WHERE id_laporan = ?', [id_laporan]);
      await conn.execute('DELETE FROM item_pengeluaran WHERE id_laporan = ?', [id_laporan]);

      // Insert pendapatan baru
      for (let i = 0; i < pendapatan.length; i++) {
        const p = pendapatan[i];
        if (!p.id_kategori || p.jumlah === undefined) continue;
        await conn.execute(`
          INSERT INTO item_pendapatan (id_laporan, divisi, id_kategori, jumlah, urutan)
          VALUES (?, ?, ?, ?, ?)
        `, [id_laporan, p.divisi, p.id_kategori, parseFloat(p.jumlah) || 0, i]);
      }

      // Insert pengeluaran baru
      for (let i = 0; i < pengeluaran.length; i++) {
        const k = pengeluaran[i];
        if (!k.id_kategori || k.jumlah === undefined) continue;
        await conn.execute(`
          INSERT INTO item_pengeluaran (id_laporan, divisi, id_kategori, jumlah, keterangan, urutan)
          VALUES (?, ?, ?, ?, ?, ?)
        `, [id_laporan, k.divisi, k.id_kategori, parseFloat(k.jumlah) || 0, k.keterangan || '', i]);
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  },

  // Kunci laporan
  async kunci(id, id_user) {
    await pool.execute(`
      UPDATE laporan_harian SET status = 'terkunci', updated_by = ?
      WHERE id = ? AND status = 'draft'
    `, [id_user, id]);

    await pool.execute(`
      INSERT INTO audit_log (id_laporan, id_user, aksi, alasan)
      VALUES (?, ?, 'kunci', 'Laporan dikunci oleh admin')
    `, [id, id_user]);
  }

};

module.exports = Laporan;