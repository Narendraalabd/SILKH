// Hitung total pendapatan satu divisi
function hitungTotalPendapatan(items, divisi) {
  return items
    .filter(i => i.divisi === divisi)
    .reduce((sum, i) => sum + (parseFloat(i.jumlah) || 0), 0);
}

// Hitung total pengeluaran satu divisi
function hitungTotalPengeluaran(items, divisi) {
  return items
    .filter(i => i.divisi === divisi)
    .reduce((sum, i) => sum + (parseFloat(i.jumlah) || 0), 0);
}

// Hitung laba/rugi satu divisi
function hitungLabaRugi(pendapatan, pengeluaran, divisi) {
  return hitungTotalPendapatan(pendapatan, divisi)
       - hitungTotalPengeluaran(pengeluaran, divisi);
}

// Hitung semua ringkasan untuk satu laporan
function hitungRingkasan(pendapatan, pengeluaran, saldoKemarin, uangQris, kasKembalian) {
  const divisi = ['toko', 'ikan_tawar', 'ikan_laut', 'minyak'];
  const hasil  = {};

  let jumlahUangDiterima = 0;

  for (const div of divisi) {
    const totalPendapatan  = hitungTotalPendapatan(pendapatan, div);
    const totalPengeluaran = hitungTotalPengeluaran(pengeluaran, div);
    const labaRugi         = totalPendapatan - totalPengeluaran;
    const saldoHariIni     = (parseFloat(saldoKemarin[div]) || 0) + labaRugi;

    hasil[div] = {
      totalPendapatan,
      totalPengeluaran,
      labaRugi,
      saldoKemarin: parseFloat(saldoKemarin[div]) || 0,
      saldoHariIni,
    };

    jumlahUangDiterima += labaRugi;
  }

  const qris         = parseFloat(uangQris)      || 0;
  const kas          = parseFloat(kasKembalian)   || 500000;
  const uangCash     = jumlahUangDiterima - qris - kas;

  return {
    ...hasil,
    jumlahUangDiterima,
    uangQris:      qris,
    kasKembalian:  kas,
    uangCash,
  };
}

// Format angka ke Rupiah
function formatRupiah(angka) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency', currency: 'IDR', minimumFractionDigits: 0
  }).format(angka);
}

module.exports = { hitungTotalPendapatan, hitungTotalPengeluaran, hitungLabaRugi, hitungRingkasan, formatRupiah };