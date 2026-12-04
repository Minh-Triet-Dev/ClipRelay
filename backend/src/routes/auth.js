const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { requireAuth, forgetUser } = require('../middleware/auth');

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

// Đổi mật khẩu: phải nhập đúng mật khẩu hiện tại (app không dùng email nên không có "quên mật khẩu")
router.post('/password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Vui lòng nhập đủ mật khẩu hiện tại và mật khẩu mới' });
  }
  if (newPassword.length < 6) return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự' });
  if (newPassword.length > 64) return res.status(400).json({ error: 'Mật khẩu mới tối đa 64 ký tự' });
  if (newPassword === currentPassword) return res.status(400).json({ error: 'Mật khẩu mới phải khác mật khẩu hiện tại' });
  try {
    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.userId]);
    if (!rows.length || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng' });
    }
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(newPassword, 10), req.userId]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Lỗi máy chủ, vui lòng thử lại' });
  }
});

// Xoá tài khoản: xoá luôn clip, file, phòng (và ghi chú, nét vẽ trong phòng) của tài khoản đó
router.delete('/account', requireAuth, async (req, res) => {
  const password = req.body?.password;
  if (typeof password !== 'string' || !password) return res.status(400).json({ error: 'Hãy nhập mật khẩu để xác nhận xoá tài khoản' });
  try {
    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.userId]);
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return res.status(400).json({ error: 'Mật khẩu không đúng' });
    }
    const [rooms] = await pool.query('SELECT code FROM rooms WHERE owner_id = ?', [req.userId]);
    const codes = rooms.map((r) => r.code);
    // Không bọc transaction (file có thể lớn); xoá bảng người dùng CUỐI CÙNG nên nếu lỗi giữa chừng vẫn bấm xoá lại được
    if (codes.length) {
      await pool.query('DELETE FROM board_notes WHERE board_code IN (?)', [codes]);
      await pool.query('DELETE FROM board_drawings WHERE board_code IN (?)', [codes]);
      await pool.query('DELETE FROM rooms WHERE owner_id = ?', [req.userId]);
    }
    await pool.query('DELETE f FROM clip_files f JOIN clip_items i ON i.id = f.clip_id WHERE i.user_id = ?', [req.userId]);
    await pool.query('DELETE FROM clip_items WHERE user_id = ?', [req.userId]);
    await pool.query('DELETE FROM users WHERE id = ?', [req.userId]);
    forgetUser(req.userId);

    // Đá mọi thiết bị đang mở của tài khoản này, và những người đang ở trong các phòng vừa bị xoá
    const io = req.app.get('io');
    io?.in(`user_${req.userId}`).disconnectSockets(true);
    codes.forEach((c) => io?.of('/board').in(c).disconnectSockets(true));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Lỗi máy chủ, vui lòng thử lại' });
  }
});

module.exports = router;
