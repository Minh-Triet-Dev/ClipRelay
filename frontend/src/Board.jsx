import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { ArrowLeft, Check, DoorOpen, Link as LinkIcon, PenLine, Plus, StickyNote, Trash2, Users, X } from 'lucide-react';
import { API_URL, createRoom, deleteRoom, myRooms } from './api';
import { Avatar, Confirm, useToast } from './ui.jsx';
import DrawPad from './Draw.jsx';
import { copyText } from './utils';

const COLORS = ['#FDE68A', '#A7F3D0', '#93C5FD', '#F0ABFC', '#FCA5A5', '#FDBA74'];
const SURFACE = { w: 3000, h: 2000 };
const clamp = (v, max) => Math.min(Math.max(Math.round(v), 0), max);

/* ---------- Một ghi chú ---------- */
const Note = memo(function Note({ n, onDragStart, onDragMove, onDragEnd, onEdit, onDelete, onColor }) {
  const rot = ((n.id % 5) - 2) * 0.7;
  return (
    <div className="note" data-id={n.id} style={{ left: n.x, top: n.y, background: n.color, '--rot': `${rot}deg` }}>
      <div className="note-head" onPointerDown={(e) => onDragStart(e, n)} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}>
        <span className="note-author">{n.author}</span>
        <span className="note-tools" onPointerDown={(e) => e.stopPropagation()}>
          <button aria-label="Đổi màu" title="Đổi màu" className="note-dot" onClick={() => onColor(n)} />
          <button aria-label="Xoá ghi chú" title="Xoá" onClick={() => onDelete(n.id)}><X size={15} /></button>
        </span>
      </div>
      <textarea value={n.text} autoFocus={!!n._focus} placeholder="Ghi gì đó…" maxLength={1000} onChange={(e) => onEdit(n.id, e.target.value)} />
    </div>
  );
});

export default function Board({ username, token }) {
  const toast = useToast();
  const [nick, setNick] = useState(() => localStorage.getItem('cs_nick') || username || '');
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('board') || '');
  const [joined, setJoined] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [notes, setNotes] = useState([]);
  const [drawing, setDrawing] = useState([]);
  const [mode, setMode] = useState('notes'); // 'notes' | 'draw'
  const [people, setPeople] = useState([]);
  const [color, setColor] = useState(COLORS[0]);
  const [online, setOnline] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState([]);
  const [newName, setNewName] = useState('');
  const [copied, setCopied] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  const sock = useRef(null);
  const surface = useRef(null);
  const drag = useRef(null);
  const wantFocus = useRef(false);
  const timers = useRef({});
  const nickRef = useRef(nick); nickRef.current = nick;

  useEffect(() => () => sock.current?.disconnect(), []);
  useEffect(() => { if (token) myRooms(token).then((d) => setRooms(d.rooms)).catch(() => {}); }, [token]);

  const join = useCallback((c) => {
    const room = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (room.length < 4) return setErr('Mã phòng cần ít nhất 4 ký tự');
    if (!nickRef.current.trim()) return setErr('Hãy nhập tên hiển thị để mọi người biết bạn là ai');
    setErr(''); setBusy(true);
    localStorage.setItem('cs_nick', nickRef.current.trim());
    sock.current?.disconnect();
    const s = io(`${API_URL}/board`);
    sock.current = s;
    // 'connect' chạy lại mỗi khi mạng nối lại -> tự vào lại phòng và lấy ghi chú mới nhất
    s.on('connect', () => {
      setOnline(true);
      s.emit('join', { code: room, name: nickRef.current.trim() || 'Ẩn danh' }, (r) => {
        setBusy(false);
        if (r?.error) { s.disconnect(); setJoined(false); return setErr(r.error); }
        setCode(room); setRoomName(r.roomName || ''); setNotes(r.notes); setDrawing(r.drawing || []); setJoined(true);
      });
    });
    s.on('disconnect', () => setOnline(false));
    s.on('connect_error', () => { setBusy(false); setErr('Không kết nối được máy chủ, thử lại sau giây lát'); });
    s.on('presence', setPeople);
    s.on('note:add', (n) => {
      const mine = wantFocus.current && n.author === nickRef.current.trim();
      if (mine) wantFocus.current = false;
      setNotes((p) => (p.some((x) => x.id === n.id) ? p : [...p, mine ? { ...n, _focus: true } : n]));
    });
    s.on('note:move', ({ id, x, y }) => setNotes((p) => p.map((n) => (n.id === id ? { ...n, x, y } : n))));
    s.on('note:edit', ({ id, text }) => setNotes((p) => p.map((n) => (n.id === id ? { ...n, text } : n))));
    s.on('note:color', ({ id, color: c }) => setNotes((p) => p.map((n) => (n.id === id ? { ...n, color: c } : n))));
    s.on('note:delete', ({ id }) => setNotes((p) => p.filter((n) => n.id !== id)));
    s.on('draw:add', (el) => setDrawing((p) => (p.some((x) => x.id === el.id) ? p : [...p, el])));
    s.on('draw:remove', ({ ids }) => setDrawing((p) => p.filter((e) => !ids.includes(e.id))));
    s.on('draw:clear', () => setDrawing([]));
    s.on('draw:full', () => toast('Bảng vẽ đã đầy, hãy xoá bớt hoặc xoá hết để vẽ tiếp', 'error'));
  }, [toast]);

  // Có sẵn ?board=MÃ và đã có tên -> vào phòng luôn
  useEffect(() => {
    const c = new URLSearchParams(location.search).get('board');
    if (c && nickRef.current.trim()) join(c);
  }, [join]);

  function leave() {
    sock.current?.disconnect(); sock.current = null;
    setJoined(false); setNotes([]); setDrawing([]); setMode('notes'); setPeople([]); setErr('');
    if (new URLSearchParams(location.search).get('board') && token) history.replaceState(null, '', '/');
  }

  async function create() {
    setErr('');
    try {
      const r = await createRoom(token, newName.trim());
      setRooms((p) => [{ ...r, created_at: new Date().toISOString() }, ...p]);
      setNewName(''); setCode(r.code); join(r.code);
    } catch (e) { setErr(e.message); }
  }
  async function removeRoom(c) {
    await deleteRoom(token, c).catch(() => {});
    setRooms((p) => p.filter((r) => r.code !== c));
    toast('Đã xoá phòng', 'success');
  }

  /* --- Ghi chú --- */
  // Ghi chú mới xếp bậc thang để không chồng lên nhau
  const add = () => {
    wantFocus.current = true;
    const i = notes.length;
    sock.current?.emit('note:add', { text: '', color, x: 40 + (i % 8) * 34 + Math.floor(i / 8) * 18, y: 40 + (i % 8) * 28 });
  };

  // Toạ độ tính theo "tờ giấy" (surface) nên không lệch khi cuộn hay khi có thanh phía trên
  const onDragStart = useCallback((e, n) => {
    const r = surface.current.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: n.id, dx: e.clientX - r.left - n.x, dy: e.clientY - r.top - n.y, t: 0 };
    e.currentTarget.closest('.note').classList.add('dragging');
  }, []);
  const posOf = (e, d) => {
    const r = surface.current.getBoundingClientRect();
    return { x: clamp(e.clientX - r.left - d.dx, SURFACE.w - 220), y: clamp(e.clientY - r.top - d.dy, SURFACE.h - 160) };
  };
  const onDragMove = useCallback((e) => {
    const d = drag.current; if (!d) return;
    const { x, y } = posOf(e, d);
    setNotes((p) => p.map((n) => (n.id === d.id ? { ...n, x, y } : n)));
    if (Date.now() - d.t > 50) { d.t = Date.now(); sock.current?.emit('note:move', { id: d.id, x, y }); }
  }, []);
  const onDragEnd = useCallback((e) => {
    const d = drag.current; if (!d) return;
    drag.current = null;
    e.currentTarget.closest('.note')?.classList.remove('dragging');
    sock.current?.emit('note:move', { id: d.id, ...posOf(e, d), final: true });
  }, []);

  // Gõ chữ: cập nhật ngay trên máy mình, gửi cho người khác sau 200ms ngừng gõ (đỡ ghi DB từng phím)
  const onEdit = useCallback((id, text) => {
    setNotes((p) => p.map((n) => (n.id === id ? { ...n, text, _focus: false } : n)));
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => sock.current?.emit('note:edit', { id, text }), 200);
  }, []);
  const onDelete = useCallback((id) => sock.current?.emit('note:delete', { id }), []);
  const onColor = useCallback((n) => {
    const next = COLORS[(COLORS.indexOf(n.color) + 1) % COLORS.length];
    setNotes((p) => p.map((x) => (x.id === n.id ? { ...x, color: next } : x)));
    sock.current?.emit('note:color', { id: n.id, color: next });
  }, []);

  // Nét vẽ: hiện ngay trên máy mình, gửi cho cả phòng
  const onDrawAdd = useCallback((el) => { setDrawing((p) => [...p, el]); sock.current?.emit('draw:add', el); }, []);
  const onDrawRemove = useCallback((ids) => { setDrawing((p) => p.filter((e) => !ids.includes(e.id))); sock.current?.emit('draw:remove', { ids }); }, []);
  const onDrawClear = useCallback(() => { setDrawing([]); sock.current?.emit('draw:clear'); }, []);

  async function share() {
    if (await copyText(`${location.origin}/?board=${code}`)) { setCopied(true); toast('Đã copy link mời', 'success'); setTimeout(() => setCopied(false), 1500); }
  }

  /* ---------- Sảnh vào phòng ---------- */
  if (!joined) {
    return (
      <div className="lobby">
        <div className="lobby-grid">
          <div className="card lobby-card">
            <div className="card-ico"><DoorOpen size={22} /></div>
            <h2>Vào phòng</h2>
            <p className="muted">Nhập mã phòng bạn được mời. Không cần tài khoản.</p>
            <form className="form" onSubmit={(e) => { e.preventDefault(); join(code); }}>
              <label className="field"><span>Tên hiển thị</span><input className="input" value={nick} onChange={(e) => setNick(e.target.value)} placeholder="vd: Minh" maxLength={24} /></label>
              <label className="field"><span>Mã phòng</span><input className="input mono" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="K7P2QX" maxLength={8} /></label>
              {err && <div className="alert" role="alert">{err}</div>}
              <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? <span className="spin" /> : null}Vào phòng</button>
            </form>
          </div>

          {token && (
            <div className="card lobby-card">
              <div className="card-ico alt"><Plus size={22} /></div>
              <h2>Phòng của bạn</h2>
              <p className="muted">Tạo phòng mới rồi gửi link mời cho cả nhóm.</p>
              <form className="form" onSubmit={(e) => { e.preventDefault(); create(); }}>
                <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Tên phòng, vd: Họp sprint thứ 2" maxLength={64} />
                <button className="btn btn-soft">Tạo phòng và vào luôn</button>
              </form>
              {rooms.length > 0 && (
                <div className="room-list">
                  {rooms.map((r) => (
                    <div className="room-item" key={r.code}>
                      <button className="room-main" onClick={() => { setCode(r.code); join(r.code); }}><b>{r.name}</b><code>{r.code}</code></button>
                      <button className="room-del" aria-label={`Xoá phòng ${r.name}`} onClick={() => setToDelete(r)}><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        {toDelete && <Confirm danger title="Xoá phòng?" confirmText="Xoá phòng" message={`Phòng "${toDelete.name}" (${toDelete.code}) và toàn bộ ghi chú trong đó sẽ bị xoá vĩnh viễn.`} onConfirm={() => removeRoom(toDelete.code)} onClose={() => setToDelete(null)} />}
      </div>
    );
  }

  /* ---------- Trong phòng ---------- */
  const uniq = people.filter((p, i) => people.indexOf(p) === i);
  return (
    <div className="board">
      <div className="board-bar">
        <button className="icon-btn" onClick={leave} aria-label="Rời phòng" title="Rời phòng"><ArrowLeft size={18} /></button>
        <div className="board-title">
          <b>{roomName || 'Phòng họp'}</b>
          <span><code>{code}</code><i className={`dot ${online ? 'on' : ''}`} />{online ? 'Trực tuyến' : 'Đang kết nối lại…'}</span>
        </div>
        <div className="board-people" title={people.join(', ')}>
          <Users size={15} />
          <div className="dev-stack">{uniq.slice(0, 5).map((p) => <Avatar key={p} name={p} size={24} ring />)}{uniq.length > 5 && <span className="avatar more-av">+{uniq.length - 5}</span>}</div>
        </div>
        <div className="seg seg-sm" role="tablist" aria-label="Chế độ bảng">
          <button role="tab" aria-label="Ghi chú" aria-selected={mode === 'notes'} className={mode === 'notes' ? 'on' : ''} onClick={() => setMode('notes')}><StickyNote size={15} /><span className="hide-sm">Ghi chú</span></button>
          <button role="tab" aria-label="Vẽ" aria-selected={mode === 'draw'} className={mode === 'draw' ? 'on' : ''} onClick={() => setMode('draw')}><PenLine size={15} /><span className="hide-sm">Vẽ</span></button>
        </div>
        {mode === 'notes' && (
          <div className="swatches" role="radiogroup" aria-label="Màu ghi chú mới">
            {COLORS.map((c) => <button key={c} role="radio" aria-checked={c === color} aria-label="Chọn màu" className={c === color ? 'sw on' : 'sw'} style={{ background: c }} onClick={() => setColor(c)} />)}
          </div>
        )}
        <button className="btn btn-soft btn-sm" onClick={share} aria-label="Copy link mời vào phòng">{copied ? <Check size={15} /> : <LinkIcon size={15} />}<span className="hide-sm">{copied ? 'Đã copy' : 'Mời'}</span></button>
        {mode === 'notes' && <button className="btn btn-primary btn-sm" onClick={add}><Plus size={16} />Ghi chú</button>}
      </div>

      {mode === 'draw' && <DrawPad elements={drawing} onAdd={onDrawAdd} onRemove={onDrawRemove} onClear={onDrawClear} token={token} room={code} active />}
      <div className="canvas" hidden={mode !== 'notes'}>
        <div className="surface" ref={surface} style={{ width: SURFACE.w, height: SURFACE.h }}>
          {notes.map((n) => <Note key={n.id} n={n} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onEdit={onEdit} onDelete={onDelete} onColor={onColor} />)}
        </div>
        {notes.length === 0 && (
          <div className="empty board-empty">
            <div className="empty-ico"><StickyNote size={28} /></div>
            <h3>Bảng đang trống</h3>
            <p>Bấm “Ghi chú” để thêm, rồi gửi link mời cho cả nhóm.</p>
          </div>
        )}
      </div>
    </div>
  );
}
