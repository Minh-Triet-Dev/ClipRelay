const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Lấy 200 clip gần nhất còn hạn của user
router.get('/', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, device_name, content, created_at, pinned, (expires_at IS NOT NULL) AS expires, file_name, file_mime, file_size
       FROM clip_items WHERE user_id = ? AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY created_at DESC, id DESC LIMIT 200`,
      [req.userId]
    );
    res.json({ clips: rows });
  } catch (err) {
    console.error('Fetch clips error:', err);
    res.status(500).json({ error: 'Lỗi máy chủ, vui lòng thử lại' });
  }
});

module.exports = router;
