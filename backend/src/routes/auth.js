const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');

const router = express.Router();
const USER_RE = /^[\p{L}\p{N}_.-]+$/u;

function validateCredentials(username, password, strict) {
  if (!username || !password) return 'Vui lòng nhập đủ tên đăng nhập và mật khẩu';
  if (typeof username !== 'string' || typeof password !== 'string') return 'Dữ liệu không hợp lệ';
  if (!strict) return null;
  if (username.length < 3 || username.length > 32) return 'Tên đăng nhập phải từ 3-32 ký tự';
  if (!USER_RE.test(username)) return 'Tên đăng nhập chỉ gồm chữ, số, dấu _ . -';
  if (password.length < 6) return 'Mật khẩu phải có ít nhất 6 ký tự';
  if (password.length > 64) return 'Mật khẩu tối đa 64 ký tự';
  return null;
}

const sign = (id, username) =>
  jwt.sign({ userId: id, username }, process.env.JWT_SECRET, { expiresIn: '30d' });

router.post('/register', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = req.body?.password;
  const error = validateCredentials(username, password, true);
  if (error) return res.status(400).json({ error });

  try {
    const [existing] = await pool.query('SELECT id FROM users WHERE username = ?', [username]);
    if (existing.length > 0) return res.status(409).json({ error: 'Tên đăng nhập đã tồn tại' });

    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query('INSERT INTO users (username, password_hash) VALUES (?, ?)', [username, hash]);
    res.status(201).json({ token: sign(result.insertId, username), username });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Lỗi máy chủ, vui lòng thử lại' });
  }
});

router.post('/login', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = req.body?.password;
  const error = validateCredentials(username, password, false);
  if (error) return res.status(400).json({ error });

  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
    const user = rows[0];
    // Cùng một thông báo cho cả "không có user" và "sai mật khẩu" để không lộ tài khoản nào tồn tại
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu' });
    }
    res.json({ token: sign(user.id, user.username), username: user.username });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Lỗi máy chủ, vui lòng thử lại' });
  }
});

module.exports = router;
