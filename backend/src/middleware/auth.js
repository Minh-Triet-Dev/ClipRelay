const jwt = require('jsonwebtoken');
const pool = require('../db');

// Nhớ 60 giây "tài khoản này còn tồn tại" để không phải hỏi DB ở mỗi request
const alive = new Map();

async function userExists(id) {
  const now = Date.now();
  if ((alive.get(id) || 0) > now) return true;
  const [r] = await pool.query('SELECT 1 FROM users WHERE id = ?', [id]);
  if (r.length) { alive.set(id, now + 60000); return true; }
  alive.delete(id);
  return false;
}
const forgetUser = (id) => alive.delete(id);

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Thiếu token xác thực' });

  let payload;
  try { payload = jwt.verify(token, process.env.JWT_SECRET); }
  catch (err) { return res.status(401).json({ error: 'Token không hợp lệ hoặc đã hết hạn' }); }

  try {
    // Token còn hạn nhưng tài khoản đã bị xoá (vd xoá từ thiết bị khác) -> từ chối
    if (!(await userExists(payload.userId))) return res.status(401).json({ error: 'Tài khoản không còn tồn tại' });
  } catch (err) {
    console.error('Auth check error:', err);
    return res.status(503).json({ error: 'Máy chủ đang bận, thử lại sau giây lát' });
  }
  req.userId = payload.userId;
  req.username = payload.username;
  next();
}

module.exports = { requireAuth, userExists, forgetUser };
