// ── Format angka jadi ribuan (1000 → 1.000) ──────────────────────────────────
function formatNominal(input) {
  let val = input.value.replace(/\D/g, '');
  if (val === '') { input.value = ''; return; }
  input.value = parseInt(val, 10).toLocaleString('id-ID');
}

// ── Baca nilai nominal dari input (hapus titik pemisah ribuan) ────────────────
function bacaNominal(input) {
  const val = input.value.replace(/\./g, '').replace(',', '.');
  return parseFloat(val) || 0;
}

// ── Hitung total satu tabel ───────────────────────────────────────────────────
function hitungTotalTabel(tabelId) {
  const inputs = document.querySelectorAll(`#${tabelId} tbody .nominal-input`);
  let total = 0;
  inputs.forEach(inp => total += bacaNominal(inp));
  return total;
}

// ── Hitung dan tampilkan ringkasan satu divisi ────────────────────────────────
function hitungDivisi(div) {
  const totalPen    = hitungTotalTabel(`tbl-pen-${div}`);
  const totalKel    = hitungTotalTabel(`tbl-kel-${div}`);
  const labaRugi    = totalPen - totalKel;
  const saldoKem    = parseFloat(SALDO_KEMARIN[div]) || 0;
  const saldoHariIni = saldoKem + labaRugi;

  // Tampilkan di UI
  set(`total-pen-${div}`,    fmt(totalPen));
  set(`total-kel-${div}`,    fmt(totalKel));
  set(`laba-rugi-${div}`,    fmt(labaRugi));
  set(`saldo-hari-ini-${div}`, fmt(saldoHariIni));

  // Warna laba/rugi
  const elLabaRugi = document.getElementById(`laba-rugi-${div}`);
  if (elLabaRugi) {
    elLabaRugi.style.color = labaRugi >= 0 ? '#059669' : '#DC2626';
  }

  // Update rekap setelah tiap divisi berubah
  hitungRekap();
}

// ── Hitung rekap akhir ────────────────────────────────────────────────────────
function hitungRekap() {
  let jumlahDiterima = 0;

  DIVISI_LIST.forEach(div => {
    const totalPen = hitungTotalTabel(`tbl-pen-${div}`);
    const totalKel = hitungTotalTabel(`tbl-kel-${div}`);
    jumlahDiterima += (totalPen - totalKel);
  });

  const qrisInput = document.getElementById('uangQrisInput');
  const qris      = qrisInput ? bacaNominal(qrisInput) : 0;
  const uangCash  = jumlahDiterima - qris - KAS_KEMBALIAN;

  set('recap-diterima', fmt(jumlahDiterima));
  set('recap-qris',     fmt(qris));
  set('recap-cash',     fmt(uangCash));

  const elCash = document.getElementById('recap-cash');
  if (elCash) elCash.style.color = uangCash >= 0 ? '#028090' : '#DC2626';
}

// ── Tambah baris pendapatan ───────────────────────────────────────────────────
function tambahBarisPendapatan(div, kategori) {
  const tbody = document.querySelector(`#tbl-pen-${div} tbody`);
  const idx   = tbody.rows.length + 1;
  const opts  = kategori.map(k =>
    `<option value="${k.id}">${k.nama_kategori}</option>`
  ).join('');

  tbody.insertAdjacentHTML('beforeend', `
    <tr>
      <td class="text-center text-muted">${idx}</td>
      <td>
        <select name="pen_${div}_kategori[]" class="form-select form-select-sm"
          onchange="hitungDivisi('${div}')">
          <option value="">— Pilih Kategori —</option>
          ${opts}
        </select>
      </td>
      <td>
        <input type="text" name="pen_${div}_jumlah[]"
          class="form-control form-control-sm text-end nominal-input"
          placeholder="0"
          oninput="formatNominal(this); hitungDivisi('${div}')">
      </td>
      <td class="text-center">
        <button type="button" class="btn-hapus-baris"
          onclick="hapusBaris(this, '${div}')">
          <i class="bi bi-trash3"></i>
        </button>
      </td>
    </tr>
  `);
}

// ── Tambah baris pengeluaran ──────────────────────────────────────────────────
function tambahBarisKeluar(div, kategori) {
  const tbody = document.querySelector(`#tbl-kel-${div} tbody`);
  const idx   = tbody.rows.length + 1;
  const opts  = kategori.map(k =>
    `<option value="${k.id}">${k.nama_kategori}</option>`
  ).join('');

  tbody.insertAdjacentHTML('beforeend', `
    <tr>
      <td class="text-center text-muted">${idx}</td>
      <td>
        <select name="kel_${div}_kategori[]" class="form-select form-select-sm"
          onchange="hitungDivisi('${div}')">
          <option value="">— Pilih Kategori —</option>
          ${opts}
        </select>
      </td>
      <td>
        <input type="text" name="kel_${div}_jumlah[]"
          class="form-control form-control-sm text-end nominal-input"
          placeholder="0"
          oninput="formatNominal(this); hitungDivisi('${div}')">
      </td>
      <td class="text-center">
        <button type="button" class="btn-hapus-baris"
          onclick="hapusBaris(this, '${div}')">
          <i class="bi bi-trash3"></i>
        </button>
      </td>
    </tr>
  `);
}

// ── Hapus baris ───────────────────────────────────────────────────────────────
function hapusBaris(btn, div) {
  const row = btn.closest('tr');
  if (row.closest('tbody').rows.length <= 1) {
    alert('Minimal harus ada 1 baris.');
    return;
  }
  row.remove();
  hitungDivisi(div);
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(angka) {
  return 'Rp ' + Math.abs(angka).toLocaleString('id-ID') + (angka < 0 ? ' (-)' : '');
}

function set(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}