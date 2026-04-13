require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool   = require('../config/db');

async function seed() {
  const hash = await bcrypt.hash('admin123', 10);

  await pool.execute(`
    INSERT INTO users (nama, username, password_hash, role)
    VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)
  `, ['Administrator', 'admin', hash, 'admin']);

  const hashKasir = await bcrypt.hash('kasir123', 10);
  await pool.execute(`
    INSERT INTO users (nama, username, password_hash, role)
    VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)
  `, ['Kasir Demo', 'kasir', hashKasir, 'kasir']);

  console.log('✅ Data awal berhasil dibuat!');
  console.log('   Admin  → username: admin  | password: admin123');
  console.log('   Kasir  → username: kasir  | password: kasir123');
  process.exit(0);
}

seed().catch(err => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});