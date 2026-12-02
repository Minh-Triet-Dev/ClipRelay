// Bảng trắng ghi chú dùng chung: vào bằng mã phòng, không cần tài khoản
const clean = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const num = (v) => Math.min(Math.max(Math.round(Number(v) || 0), 0), 3000);
const int = (v) => (Number.isInteger(Number(v)) ? Number(v) : 0);
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

module.exports = (io, pool) => {
  const nsp = io.of('/board');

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
        ack?.({ ok: true, notes, roomName: ok[0].name });
        presence(room);
      } catch (e) { console.error(e); ack?.({ error: 'Lỗi máy chủ' }); }
    });

    socket.on('disconnect', () => socket.room && presence(socket.room));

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
};
