const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const MAX = 4 * 1024 * 1024;          // 4MB mỗi file
const QUOTA = 100 * 1024 * 1024;      // 100MB file cho mỗi tài khoản (bảo vệ gói free của TiDB)
const dec = (v, d) => { try { return decodeURIComponent(v || d); } catch { return d; } };

module.exports = (io) => {
  const router = express.Router();

  // Tải file lên -> tạo luôn 1 clip và phát tới mọi thiết bị của user
  router.post('/', requireAuth, express.raw({ type: () => true, limit: MAX }), async (req, res) => {
    const data = req.body;
    if (!Buffer.isBuffer(data) || !data.length) return res.status(400).json({ error: 'File trống' });
    const name = dec(req.headers['x-filename'], 'file').slice(0, 200);
    const mime = String(req.headers['content-type'] || 'application/octet-stream').slice(0, 100);
    const device = dec(req.headers['x-device'], 'Thiết bị').slice(0, 64);

    let conn;
    try {
      const [[{ used }]] = await pool.query(
        'SELECT COALESCE(SUM(file_size),0) AS used FROM clip_items WHERE user_id = ? AND file_name IS NOT NULL', [req.userId]);
      if (Number(used) + data.length > QUOTA) {
        return res.status(400).json({ error: 'Đã đầy dung lượng file (100MB). Hãy xoá bớt file cũ nhé' });
      }
      conn = await pool.getConnection();
      await conn.beginTransaction();
      const [r] = await conn.query(
        "INSERT INTO clip_items (user_id, device_name, content, file_name, file_mime, file_size) VALUES (?,?,'',?,?,?)",
        [req.userId, device, name, mime, data.length]);
      await conn.query('INSERT INTO clip_files (clip_id, data) VALUES (?, ?)', [r.insertId, data]);
      await conn.commit();
      io.to(`user_${req.userId}`).emit('clip:new', {
        id: r.insertId, device_name: device, content: '', created_at: new Date().toISOString(),
        pinned: 0, expires: false, file_name: name, file_mime: mime, file_size: data.length
      });
      res.json({ ok: true });
    } catch (e) {
      if (conn) await conn.rollback().catch(() => {});
      console.error('Upload error:', e);
      res.status(500).json({ error: 'Không lưu được file, thử lại nhé' });
    } finally { if (conn) conn.release(); }
  });

  router.get('/:id', requireAuth, async (req, res) => {
    try {
      const [rows] = await pool.query(
        'SELECT i.file_name, i.file_mime, f.data FROM clip_items i JOIN clip_files f ON f.clip_id = i.id WHERE i.id = ? AND i.user_id = ?',
        [req.params.id, req.userId]);
      if (!rows.length) return res.status(404).json({ error: 'Không tìm thấy file' });
      const { file_name, file_mime, data } = rows[0];
      // Chỉ cho xem trực tiếp ảnh an toàn; mọi loại khác ép tải xuống (tránh chạy mã độc từ file người dùng)
      const inline = /^image\/(png|jpe?g|gif|webp)$/.test(file_mime) && req.query.dl !== '1';
      res.set({
        'Content-Type': inline ? file_mime : 'application/octet-stream',
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file_name)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600'
      });
      res.send(data);
    } catch (e) { console.error(e); res.status(500).json({ error: 'Lỗi máy chủ' }); }
  });

  return router;
};
