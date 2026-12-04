require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const rateLimit = require('express-rate-limit');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('Thiếu JWT_SECRET (cần tối thiểu 16 ký tự). Xem backend/.env.example');
  process.exit(1);
}

const pool = require('./db');
const authRoutes = require('./routes/auth');
const clipsRoutes = require('./routes/clips');
const attachBoard = require('./board');
const { userExists } = require('./middleware/auth');

const app = express();
const server = http.createServer(app);

// ---- CORS: CLIENT_ORIGIN có thể là nhiều domain, hỗ trợ ký tự * ----
const escapeRe = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
const originPatterns = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean)
  .map((o) => new RegExp(`^${o.split('*').map(escapeRe).join('.*')}$`));
const corsOrigin = (origin, cb) => cb(null, !origin || originPatterns.some((r) => r.test(origin)));

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: corsOrigin, exposedHeaders: ['Content-Disposition'] }));

const io = new Server(server, { cors: { origin: corsOrigin } });
app.set('io', io); // để các route (xoá tài khoản, xoá phòng) ngắt kết nối socket

// Route upload dùng express.raw nên PHẢI đặt trước express.json(),
// nếu không file .json tải lên sẽ bị json parser "ăn" mất nội dung.
app.use('/api/files', rateLimit({ windowMs: 10 * 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Gửi file quá nhanh, đợi một chút rồi thử lại' } }), require('./routes/files')(io));

app.use(express.json({ limit: '100kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Thử quá nhiều lần, đợi 15 phút rồi thử lại' } }));

app.get('/', (req, res) => res.json({ name: 'ClipRelay API', ok: true }));
app.get('/api/health', async (req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, db: true }); }
  catch (e) { res.status(500).json({ ok: false, db: false }); }
});
app.use('/api/auth', authRoutes);
app.use('/api/clips', clipsRoutes);
app.use('/api/rooms', require('./routes/rooms'));

// Lỗi chung: trả JSON gọn thay vì stack trace
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'File quá lớn (tối đa 4MB)' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Dữ liệu gửi lên không hợp lệ' });
  console.error(err);
  res.status(500).json({ error: 'Lỗi máy chủ, vui lòng thử lại' });
});

// ---- Socket: xác thực JWT ----
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Thiếu token'));
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // Token còn hạn nhưng tài khoản đã bị xoá -> không cho kết nối
    if (!(await userExists(payload.userId))) return next(new Error('Token không hợp lệ (tài khoản không còn tồn tại)'));
    socket.userId = payload.userId;
    socket.username = payload.username;
    socket.deviceName = String(socket.handshake.auth?.deviceName || 'Thiết bị').slice(0, 64);
    next();
  } catch (err) {
    next(new Error('Token không hợp lệ'));
  }
});

async function emitDevices(room) {
  try {
    const socks = await io.in(room).fetchSockets();
    io.to(room).emit('devices', socks.map((s) => ({ id: s.id, name: s.deviceName })));
  } catch (e) { console.error('Devices error:', e); }
}

io.on('connection', (socket) => {
  const room = `user_${socket.userId}`;
  socket.join(room);
  emitDevices(room);

  // Chống spam: tối đa 60 thao tác ghi / phút / kết nối
  let bucket = { n: 0, t: Date.now() };
  const allow = () => {
    const now = Date.now();
    if (now - bucket.t > 60000) bucket = { n: 0, t: now };
    return ++bucket.n <= 60;
  };

  socket.on('disconnect', () => emitDevices(room));

  socket.on('device:rename', (name) => {
    socket.deviceName = String(name || 'Thiết bị').slice(0, 64);
    emitDevices(room);
  });

  socket.on('clip:new', async ({ content, deviceName, ttlMinutes } = {}) => {
    if (!allow()) return socket.emit('clip:error', { error: 'Bạn gửi quá nhanh, đợi một chút nhé' });
    const ttl = Math.min(Math.max(parseInt(ttlMinutes) || 0, 0), 60 * 24 * 30);
    // 15.000 ký tự * 4 byte (emoji) = 60KB, vẫn nằm trong giới hạn 64KB của cột TEXT
    const text = (content || '').toString().slice(0, 15000);
    if (!text.trim()) return;
    const device = (deviceName || socket.deviceName || 'Thiết bị').toString().slice(0, 64);

    try {
      const [result] = await pool.query(
        'INSERT INTO clip_items (user_id, device_name, content, expires_at) VALUES (?, ?, ?, IF(? > 0, DATE_ADD(NOW(), INTERVAL ? MINUTE), NULL))',
        [socket.userId, device, text, ttl, ttl]
      );
      // Gửi tới TẤT CẢ thiết bị đang mở cùng tài khoản (kể cả máy gửi, để đồng bộ id thật)
      io.to(room).emit('clip:new', {
        id: result.insertId, device_name: device, content: text,
        created_at: new Date().toISOString(), pinned: 0, expires: ttl > 0
      });
    } catch (err) {
      console.error('Save clip error:', err);
      socket.emit('clip:error', { error: 'Không lưu được nội dung, thử lại nhé' });
    }
  });

  socket.on('clip:pin', async ({ id, pinned } = {}) => {
    const p = pinned ? 1 : 0;
    try {
      const [r] = await pool.query(
        'UPDATE clip_items SET pinned = ?, expires_at = IF(? = 1, NULL, expires_at) WHERE id = ? AND user_id = ?',
        [p, p, id, socket.userId]);
      if (r.affectedRows) io.to(room).emit('clip:pin', { id, pinned: p });
    } catch (err) { console.error('Pin error:', err); }
  });

  socket.on('clip:delete', async ({ id } = {}) => {
    try {
      await pool.query('DELETE f FROM clip_files f JOIN clip_items i ON i.id = f.clip_id WHERE i.id = ? AND i.user_id = ?', [id, socket.userId]);
      const [r] = await pool.query('DELETE FROM clip_items WHERE id = ? AND user_id = ?', [id, socket.userId]);
      if (r.affectedRows) io.to(room).emit('clip:delete', { id });
    } catch (err) { console.error('Delete clip error:', err); }
  });

  // Xoá toàn bộ clip chưa ghim
  socket.on('clip:clear', async () => {
    try {
      await pool.query('DELETE f FROM clip_files f JOIN clip_items i ON i.id = f.clip_id WHERE i.user_id = ? AND i.pinned = 0', [socket.userId]);
      await pool.query('DELETE FROM clip_items WHERE user_id = ? AND pinned = 0', [socket.userId]);
      io.to(room).emit('clip:clear');
    } catch (err) { console.error('Clear error:', err); }
  });
});

// Dọn dẹp mỗi phút: clip hết hạn, clip thường quá 30 ngày, file mồ côi, ghi chú bảng trắng quá 7 ngày không ai sửa
setInterval(async () => {
  try {
    const [ex] = await pool.query('SELECT id, user_id FROM clip_items WHERE expires_at IS NOT NULL AND expires_at < NOW()');
    if (ex.length) {
      await pool.query('DELETE FROM clip_items WHERE id IN (?)', [ex.map((r) => r.id)]);
      ex.forEach((r) => io.to(`user_${r.user_id}`).emit('clip:delete', { id: r.id }));
    }
    await pool.query('DELETE FROM clip_items WHERE pinned = 0 AND created_at < NOW() - INTERVAL 30 DAY');
    await pool.query('DELETE FROM clip_files WHERE clip_id NOT IN (SELECT id FROM clip_items)');
    await pool.query('DELETE FROM board_notes WHERE updated_at < NOW() - INTERVAL 7 DAY');
    await pool.query('DELETE FROM board_drawings WHERE updated_at < NOW() - INTERVAL 7 DAY');
  } catch (err) { console.error('Cleanup error:', err); }
}, 60 * 1000).unref();

const board = attachBoard(io, pool);

const PORT = process.env.PORT || 4000;
pool.init()
  .then(() => server.listen(PORT, () => console.log(`Server đang chạy tại cổng ${PORT}`)))
  .catch((err) => { console.error('Không kết nối được database:', err.message); process.exit(1); });

// Tắt êm khi Render restart / deploy
process.on('SIGTERM', () => {
  console.log('Đang tắt server…');
  // Lưu nét vẽ chưa kịp ghi trước khi tắt
  board.flushAll().catch(console.error).finally(() => io.close(() => pool.end().finally(() => process.exit(0))));
});
