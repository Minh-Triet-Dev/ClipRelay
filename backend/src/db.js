const mysql = require('mysql2/promise');
const useSSL = String(process.env.DB_SSL).toLowerCase() === 'true';

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  charset: 'utf8mb4',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  connectTimeout: 20000,
  // TiDB Cloud / MySQL cloud hay đóng kết nối rảnh -> giữ kết nối sống để khỏi lỗi "ECONNRESET"
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  ...(useSSL ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {})
});

async function addCol(table, col, ddl) {
  const [r] = await pool.query(`SHOW COLUMNS FROM ${table} LIKE ?`, [col]);
  if (!r.length) await pool.query(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
}

// Tự tạo / nâng cấp bảng mỗi lần server khởi động, không cần chạy SQL tay
pool.init = async () => {
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(64) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS clip_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    device_name VARCHAR(64) NOT NULL DEFAULT 'Thiết bị',
    content TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_clip_user (user_id, created_at))`);
  await addCol('clip_items', 'pinned', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addCol('clip_items', 'expires_at', 'DATETIME NULL');
  await addCol('clip_items', 'file_name', 'VARCHAR(200) NULL');
  await addCol('clip_items', 'file_mime', 'VARCHAR(100) NULL');
  await addCol('clip_items', 'file_size', 'INT NULL');
  await pool.query(`CREATE TABLE IF NOT EXISTS clip_files (
    clip_id INT PRIMARY KEY,
    data MEDIUMBLOB NOT NULL)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS rooms (
    code VARCHAR(8) PRIMARY KEY,
    owner_id INT NOT NULL,
    name VARCHAR(64) NOT NULL DEFAULT 'Phòng họp',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_room_owner (owner_id))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS board_notes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    board_code VARCHAR(8) NOT NULL,
    text VARCHAR(1000) NOT NULL DEFAULT '',
    color VARCHAR(16) NOT NULL DEFAULT '#FDE68A',
    x INT NOT NULL DEFAULT 40,
    y INT NOT NULL DEFAULT 40,
    author VARCHAR(24) NOT NULL DEFAULT 'Ẩn danh',
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_board (board_code))`);
  // Nét vẽ của bảng vẽ: mỗi phòng 1 dòng JSON (server gom lại rồi ghi, không ghi từng nét)
  await pool.query(`CREATE TABLE IF NOT EXISTS board_drawings (
    board_code VARCHAR(8) PRIMARY KEY,
    data MEDIUMTEXT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
};

module.exports = pool;
