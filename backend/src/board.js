// Bảng trắng ghi chú dùng chung: vào bằng mã phòng, không cần tài khoản
const clean = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const num = (v) => Math.min(Math.max(Math.round(Number(v) || 0), 0), 3000);
const int = (v) => (Number.isInteger(Number(v)) ? Number(v) : 0);
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

// ---- Bảng vẽ ----
const DRAW_W = 1920, DRAW_H = 1080;
const MAX_EL = 3000;                 // tối đa số nét / hình mỗi phòng
const MAX_SIZE = 1.5 * 1024 * 1024;  // tối đa ~1,5MB dữ liệu vẽ mỗi phòng
const TYPES = new Set(['pen', 'line', 'arrow', 'rect', 'ellipse']);
const px = (v, max) => Math.min(Math.max(Math.round(Number(v) || 0), 0), max);

// Chỉ nhận đúng định dạng, làm tròn và chặn giá trị bậy; không tin dữ liệu từ client
function cleanEl(r) {
  if (!r || typeof r !== 'object') return null;
  const id = String(r.id || '');
  if (!/^[\w-]{4,40}$/.test(id) || !TYPES.has(r.t)) return null;
  const c = COLOR_RE.test(r.c) ? r.c : '#1f2347';
  const w = Math.min(Math.max(Math.round(Number(r.w) || 4), 1), 32);
  if (r.t === 'pen') {
    if (!Array.isArray(r.p) || !r.p.length) return null;
    const p = r.p.slice(0, 3000).map((q) => (Array.isArray(q) ? [px(q[0], DRAW_W), px(q[1], DRAW_H)] : null));
    return p.some((q) => !q) ? null : { id, t: 'pen', c, w, p };
  }
  if (!Array.isArray(r.a) || r.a.length !== 4) return null;
  return { id, t: r.t, c, w, a: [px(r.a[0], DRAW_W), px(r.a[1], DRAW_H), px(r.a[2], DRAW_W), px(r.a[3], DRAW_H)] };
}

module.exports = (io, pool) => {
  const nsp = io.of('/board');

  // Mỗi phòng có người online giữ 1 bản nét vẽ trong bộ nhớ; ghi xuống DB gộp lại (tối đa 1 lần / 5 giây)
  const states = new Map();
  const loading = new Map();

  async function getState(room) {
    if (states.has(room)) return states.get(room);
    if (!loading.has(room)) {
      loading.set(room, (async () => {
        let els = [];
        try {
          const [r] = await pool.query('SELECT data FROM board_drawings WHERE board_code = ?', [room]);
          if (r.length) els = JSON.parse(r[0].data);
          if (!Array.isArray(els)) els = [];
        } catch (e) { console.error('Load drawing error:', e); els = []; }
        const lens = new Map(els.map((e) => [e.id, JSON.stringify(e).length]));
        const st = { els, lens, size: [...lens.values()].reduce((a, b) => a + b, 0), dirty: false, timer: null };
        states.set(room, st); loading.delete(room);
        return st;
      })());
    }
    return loading.get(room);
  }

  async function flush(room, st) {
    if (st.timer) { clearTimeout(st.timer); st.timer = null; }
    if (!st.dirty) return;
    st.dirty = false;
    try {
      if (st.els.length) await pool.query('REPLACE INTO board_drawings (board_code, data) VALUES (?, ?)', [room, JSON.stringify(st.els)]);
      else await pool.query('DELETE FROM board_drawings WHERE board_code = ?', [room]);
    } catch (e) { st.dirty = true; console.error('Save drawing error:', e); }
  }
  const touch = (room, st) => { st.dirty = true; if (!st.timer) st.timer = setTimeout(() => { st.timer = null; flush(room, st); }, 5000); };

  async function evictIfEmpty(room) {
    const st = states.get(room);
    if (!st || (await nsp.in(room).fetchSockets()).length) return;
    await flush(room, st);
    if (!st.dirty && states.get(room) === st && !(await nsp.in(room).fetchSockets()).length) states.delete(room);
  }

  async function presence(room) {
    const socks = await nsp.in(room).fetchSockets();
    nsp.to(room).emit('presence', socks.map((s) => s.nick));
  }

  nsp.on('connection', (socket) => {
    let adds = { n: 0, t: Date.now() };
    const canAdd = () => {
      const now = Date.now();
      if (now - adds.t > 60000) adds = { n: 0, t: now };
      return ++adds.n <= 40;
    };

    socket.on('join', async ({ code, name } = {}, ack) => {
      const room = clean(code);
      if (room.length < 4) return ack?.({ error: 'Mã phòng cần ít nhất 4 ký tự' });
      try {
        const [ok] = await pool.query('SELECT code, name FROM rooms WHERE code = ?', [room]);
        if (!ok.length) return ack?.({ error: 'Phòng không tồn tại hoặc đã bị xoá' });
        if (socket.room && socket.room !== room) { socket.leave(socket.room); presence(socket.room); }
        socket.room = room;
        socket.nick = String(name || 'Ẩn danh').trim().slice(0, 24) || 'Ẩn danh';
        socket.join(room);
        const [notes] = await pool.query(
          'SELECT id, text, color, x, y, author FROM board_notes WHERE board_code = ? ORDER BY id', [room]);
        const st = await getState(room);
        ack?.({ ok: true, notes, roomName: ok[0].name, drawing: st.els });
        presence(room);
      } catch (e) { console.error(e); ack?.({ error: 'Lỗi máy chủ' }); }
    });

    socket.on('disconnect', () => {
      const room = socket.room;
      if (!room) return;
      presence(room);
      evictIfEmpty(room).catch(console.error);
    });

    // ---- Bảng vẽ ----
    let strokes = { n: 0, t: Date.now() };
    const canDraw = () => {
      const now = Date.now();
      if (now - strokes.t > 60000) strokes = { n: 0, t: now };
      return ++strokes.n <= 900;
    };

    socket.on('draw:add', async (raw) => {
      const room = socket.room;
      if (!room || !canDraw()) return;
      const el = cleanEl(raw);
      if (!el) return;
      const st = await getState(room);
      if (st.lens.has(el.id)) return;
      const len = JSON.stringify(el).length;
      if (st.els.length >= MAX_EL || st.size + len > MAX_SIZE) return socket.emit('draw:full');
      st.els.push(el); st.lens.set(el.id, len); st.size += len;
      socket.to(room).emit('draw:add', el);
      touch(room, st);
    });

    socket.on('draw:remove', async ({ ids } = {}) => {
      const room = socket.room;
      if (!room || !Array.isArray(ids)) return;
      const set = new Set(ids.slice(0, 300).map(String));
      const st = await getState(room);
      const gone = st.els.filter((e) => set.has(e.id));
      if (!gone.length) return;
      st.els = st.els.filter((e) => !set.has(e.id));
      gone.forEach((e) => { st.size -= st.lens.get(e.id) || 0; st.lens.delete(e.id); });
      socket.to(room).emit('draw:remove', { ids: gone.map((e) => e.id) });
      touch(room, st);
    });

    socket.on('draw:clear', async () => {
      const room = socket.room;
      if (!room) return;
      const st = await getState(room);
      st.els = []; st.lens.clear(); st.size = 0;
      socket.to(room).emit('draw:clear');
      touch(room, st);
    });

    socket.on('note:add', async (n = {}) => {
      if (!socket.room || !canAdd()) return;
      try {
        const [[{ c }]] = await pool.query('SELECT COUNT(*) c FROM board_notes WHERE board_code = ?', [socket.room]);
        if (c >= 200) return;
        const note = {
          text: String(n.text || '').slice(0, 1000),
          color: COLOR_RE.test(n.color) ? n.color : '#FDE68A',
          x: num(n.x), y: num(n.y), author: socket.nick
        };
        const [r] = await pool.query(
          'INSERT INTO board_notes (board_code, text, color, x, y, author) VALUES (?,?,?,?,?,?)',
          [socket.room, note.text, note.color, note.x, note.y, note.author]);
        nsp.to(socket.room).emit('note:add', { id: r.insertId, ...note });
      } catch (e) { console.error(e); }
    });

    socket.on('note:move', async ({ id, x, y, final } = {}) => {
      if (!socket.room) return;
      id = int(id); x = num(x); y = num(y);
      socket.to(socket.room).emit('note:move', { id, x, y });
      if (final) await pool.query('UPDATE board_notes SET x=?, y=? WHERE id=? AND board_code=?', [x, y, id, socket.room]).catch(console.error);
    });

    socket.on('note:edit', async ({ id, text } = {}) => {
      if (!socket.room) return;
      id = int(id); text = String(text || '').slice(0, 1000);
      socket.to(socket.room).emit('note:edit', { id, text });
      await pool.query('UPDATE board_notes SET text=? WHERE id=? AND board_code=?', [text, id, socket.room]).catch(console.error);
    });

    socket.on('note:color', async ({ id, color } = {}) => {
      if (!socket.room || !COLOR_RE.test(color)) return;
      id = int(id);
      socket.to(socket.room).emit('note:color', { id, color });
      await pool.query('UPDATE board_notes SET color=? WHERE id=? AND board_code=?', [color, id, socket.room]).catch(console.error);
    });

    socket.on('note:delete', async ({ id } = {}) => {
      if (!socket.room) return;
      id = int(id);
      await pool.query('DELETE FROM board_notes WHERE id=? AND board_code=?', [id, socket.room]).catch(console.error);
      nsp.to(socket.room).emit('note:delete', { id });
    });
  });

  return { flushAll: () => Promise.all([...states].map(([room, st]) => flush(room, st))) };
};
