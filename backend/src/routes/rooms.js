const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const gen = () => Array.from({ length: 6 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
const fail = (res, e) => { console.error(e); res.status(500).json({ error: 'Lỗi máy chủ, vui lòng thử lại' }); };

// Phải đăng nhập mới xem / tạo / xoá phòng của mình. Người khác vào phòng bằng mã thì không cần tài khoản.
router.get('/', requireAuth, async (req, res) => {
  try {
    const [rooms] = await pool.query('SELECT code, name, created_at FROM rooms WHERE owner_id = ? ORDER BY created_at DESC LIMIT 50', [req.userId]);
    res.json({ rooms });
  } catch (e) { fail(res, e); }
});

router.post('/', requireAuth, async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 64) || 'Phòng họp';
  try {
    const [[{ c }]] = await pool.query('SELECT COUNT(*) c FROM rooms WHERE owner_id = ?', [req.userId]);
    if (c >= 20) return res.status(400).json({ error: 'Mỗi tài khoản tối đa 20 phòng, hãy xoá bớt phòng cũ' });
    for (let i = 0; i < 5; i++) {
      const code = gen();
      try {
        await pool.query('INSERT INTO rooms (code, owner_id, name) VALUES (?, ?, ?)', [code, req.userId, name]);
        return res.status(201).json({ code, name });
      } catch (e) { if (e.code !== 'ER_DUP_ENTRY') throw e; }
    }
    res.status(500).json({ error: 'Chưa tạo được mã phòng, thử lại nhé' });
  } catch (e) { fail(res, e); }
});

router.delete('/:code', requireAuth, async (req, res) => {
  try {
    const [r] = await pool.query('DELETE FROM rooms WHERE code = ? AND owner_id = ?', [req.params.code, req.userId]);
    if (r.affectedRows) {
      await pool.query('DELETE FROM board_notes WHERE board_code = ?', [req.params.code]);
      await pool.query('DELETE FROM board_drawings WHERE board_code = ?', [req.params.code]);
      req.app.get('io')?.of('/board').in(req.params.code).disconnectSockets(true);
    }
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

module.exports = router;
