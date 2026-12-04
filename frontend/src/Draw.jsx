import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Circle, Copy, Download, Eraser, Minus, MoveUpRight, Pencil, Send, Square, Trash2, Undo2 } from 'lucide-react';
import { uploadFile } from './api';
import { Confirm, useToast } from './ui.jsx';
import { copyImageBlob } from './utils';

// Tờ giấy có kích thước cố định 1920x1080; màn hình nhỏ thì thu nhỏ hiển thị, ảnh xuất ra luôn đủ nét
const W = 1920, H = 1080;
const COLORS = ['#1f2347', '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899'];
const WIDTHS = [[3, 'Mảnh'], [6, 'Vừa'], [12, 'Dày']];
const TOOLS = [
  ['pen', 'Bút vẽ tay', Pencil], ['line', 'Đường thẳng', Minus], ['arrow', 'Mũi tên', MoveUpRight],
  ['rect', 'Hình chữ nhật', Square], ['ellipse', 'Hình elip', Circle], ['eraser', 'Tẩy (xoá cả nét)', Eraser]
];
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/* ---------- Vẽ một phần tử ---------- */
function drawEl(ctx, el) {
  ctx.strokeStyle = el.c; ctx.fillStyle = el.c; ctx.lineWidth = el.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (el.t === 'pen') {
    const p = el.p;
    if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], el.w / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
    // Nối qua trung điểm bằng đường cong để nét mượt, không bị gãy khúc
    for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
    ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]); ctx.stroke(); return;
  }
  const [x1, y1, x2, y2] = el.a;
  ctx.beginPath();
  if (el.t === 'line' || el.t === 'arrow') {
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    if (el.t === 'arrow') {
      const ang = Math.atan2(y2 - y1, x2 - x1), len = 12 + el.w * 2.2;
      ctx.moveTo(x2, y2); ctx.lineTo(x2 - len * Math.cos(ang - 0.45), y2 - len * Math.sin(ang - 0.45));
      ctx.moveTo(x2, y2); ctx.lineTo(x2 - len * Math.cos(ang + 0.45), y2 - len * Math.sin(ang + 0.45));
    }
  } else if (el.t === 'rect') {
    ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  } else if (el.t === 'ellipse') {
    ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.max(Math.abs(x2 - x1) / 2, 0.5), Math.max(Math.abs(y2 - y1) / 2, 0.5), 0, 0, Math.PI * 2);
  }
  ctx.stroke();
}

/* ---------- Hình học cho cục tẩy ---------- */
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function hit(el, x, y, tol) {
  const r = el.w / 2 + tol;
  if (el.t === 'pen') {
    const p = el.p;
    if (p.length === 1) return Math.hypot(x - p[0][0], y - p[0][1]) <= r;
    for (let i = 0; i < p.length - 1; i++) if (segDist(x, y, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]) <= r) return true;
    return false;
  }
  const [x1, y1, x2, y2] = el.a;
  if (el.t === 'line' || el.t === 'arrow') return segDist(x, y, x1, y1, x2, y2) <= r;
  if (el.t === 'rect') {
    const l = Math.min(x1, x2), rt = Math.max(x1, x2), t = Math.min(y1, y2), b = Math.max(y1, y2);
    return [[l, t, rt, t], [rt, t, rt, b], [rt, b, l, b], [l, b, l, t]].some((s) => segDist(x, y, ...s) <= r);
  }
  const rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
  if (!rx || !ry) return segDist(x, y, x1, y1, x2, y2) <= r;
  return Math.abs(Math.hypot((x - (x1 + x2) / 2) / rx, (y - (y1 + y2) / 2) / ry) - 1) * Math.min(rx, ry) <= r;
}

// Rút gọn điểm của nét vẽ tay (Ramer–Douglas–Peucker) để dữ liệu nhẹ mà nét vẫn y nguyên
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i][0], pts[i][1], pts[a][0], pts[a][1], pts[b][0], pts[b][1]);
      if (d > max) { max = d; idx = i; }
    }
    if (max > eps && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export default function DrawPad({ elements, onAdd, onRemove, onClear, token, room, active }) {
  const toast = useToast();
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(6);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);

  const canvasRef = useRef(null);
  const baseRef = useRef(null);      // lớp nền chứa các nét đã xong, chỉ vẽ lại khi dữ liệu đổi
  const draft = useRef(null);        // nét đang vẽ
  const pending = useRef(null);      // nét vừa thả chuột, chờ dữ liệu về (tránh nhấp nháy)
  const mine = useRef([]);           // các nét của mình, để hoàn tác (Ctrl+Z)
  const erased = useRef(new Set());
  const els = useRef(elements); els.current = elements;
  const raf = useRef(0);

  const paint = useCallback(() => {
    const c = canvasRef.current; if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    if (baseRef.current) ctx.drawImage(baseRef.current, 0, 0);
    if (pending.current) drawEl(ctx, pending.current);
    if (draft.current && !draft.current.erase) drawEl(ctx, draft.current);
  }, []);
  const schedule = useCallback(() => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(paint); }, [paint]);

  useEffect(() => {
    const b = baseRef.current || (baseRef.current = document.createElement('canvas'));
    b.width = W; b.height = H;
    const ctx = b.getContext('2d');
    elements.forEach((e) => drawEl(ctx, e));
    if (pending.current && elements.some((e) => e.id === pending.current.id)) pending.current = null;
    paint();
  }, [elements, paint]);

  const pos = (ev) => {
    const r = canvasRef.current.getBoundingClientRect();
    return [((ev.clientX - r.left) * W) / r.width, ((ev.clientY - r.top) * H) / r.height];
  };
  const eraseAt = (x, y) => {
    const ids = els.current.filter((el) => !erased.current.has(el.id) && hit(el, x, y, 8)).map((el) => el.id);
    if (ids.length) { ids.forEach((i) => erased.current.add(i)); onRemove(ids); }
  };

  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    if (tool === 'eraser') { draft.current = { erase: true }; erased.current = new Set(); eraseAt(x, y); return; }
    const base = { id: uid(), t: tool, c: color, w: width };
    draft.current = tool === 'pen' ? { ...base, p: [[x, y]] } : { ...base, a: [x, y, x, y] };
    schedule();
  };
  const move = (e) => {
    const d = draft.current; if (!d) return;
    const evs = e.nativeEvent.getCoalescedEvents?.() || [];
    for (const ev of evs.length ? evs : [e.nativeEvent]) {
      const [x, y] = pos(ev);
      if (d.erase) { eraseAt(x, y); continue; }
      if (d.t === 'pen') {
        const l = d.p[d.p.length - 1];
        if ((x - l[0]) ** 2 + (y - l[1]) ** 2 >= 2.25 && d.p.length < 3000) d.p.push([x, y]);
      } else d.a = [d.a[0], d.a[1], x, y];
    }
    schedule();
  };
  const up = () => {
    const d = draft.current; draft.current = null;
    if (!d || d.erase) { paint(); return; }
    let el;
    if (d.t === 'pen') {
      el = { id: d.id, t: 'pen', c: d.c, w: d.w, p: simplify(d.p, 0.8).map((q) => [Math.round(q[0]), Math.round(q[1])]) };
    } else {
      const a = d.a.map(Math.round);
      if (Math.hypot(a[2] - a[0], a[3] - a[1]) < 3) { paint(); return; } // click nhẹ, không phải kéo hình
      el = { id: d.id, t: d.t, c: d.c, w: d.w, a };
    }
    pending.current = el; mine.current.push(el.id);
    onAdd(el); paint();
  };

  const undo = useCallback(() => {
    while (mine.current.length) {
      const id = mine.current.pop();
      if (els.current.some((e) => e.id === id)) { onRemove([id]); return; }
    }
    toast('Không còn nét nào của bạn để hoàn tác', 'info');
  }, [onRemove, toast]);

  // Ctrl+Z để hoàn tác (không chen vào lúc đang gõ chữ ở ô khác)
  useEffect(() => {
    if (!active) return undefined;
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { e.preventDefault(); undo(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [active, undo]);

  /* ---------- Xuất ảnh ---------- */
  async function exportImage() {
    if (!els.current.length) { toast('Bảng vẽ đang trống, hãy vẽ gì đó trước nhé', 'info'); return null; }
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    els.current.forEach((e) => drawEl(ctx, e));
    let blob = await new Promise((r) => c.toBlob(r, 'image/png')); let ext = 'png';
    if (blob.size > 4 * 1024 * 1024 - 2048) { blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); ext = 'jpg'; } // quá giới hạn 4MB -> nén JPEG
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    return { blob, ext, name: `bang-ve-${room}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}` };
  }
  async function save() {
    const f = await exportImage(); if (!f) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Đã lưu ảnh về máy', 'success');
  }
  async function copy() {
    const f = await exportImage(); if (!f) return;
    try { await copyImageBlob(f.blob); toast('Đã copy ảnh vào clipboard', 'success'); }
    catch { toast('Trình duyệt chưa cho copy ảnh, hãy dùng nút Lưu ảnh', 'error'); }
  }
  async function sendToClipboard() {
    const f = await exportImage(); if (!f) return;
    setBusy(true);
    try {
      await uploadFile(token, new File([f.blob], f.name, { type: f.blob.type }), localStorage.getItem('cs_device_name') || 'Bảng vẽ');
      toast('Đã gửi ảnh vào Clipboard, mọi thiết bị của bạn đều thấy', 'success');
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  }

  return (
    <div className="draw">
      <div className="draw-toolbar">
        <div className="tool-group" role="radiogroup" aria-label="Công cụ">
          {TOOLS.map(([k, label, I]) => (
            <button key={k} role="radio" aria-checked={tool === k} className={`tool ${tool === k ? 'on' : ''}`} title={label} aria-label={label} onClick={() => setTool(k)}><I size={18} /></button>
          ))}
        </div>
        <div className={`tool-group ${tool === 'eraser' ? 'dim' : ''}`} role="radiogroup" aria-label="Màu">
          {COLORS.map((c) => <button key={c} role="radio" aria-checked={c === color} aria-label="Chọn màu" className={`sw ${c === color ? 'on' : ''}`} style={{ background: c }} onClick={() => { setColor(c); if (tool === 'eraser') setTool('pen'); }} />)}
        </div>
        <div className={`tool-group ${tool === 'eraser' ? 'dim' : ''}`} role="radiogroup" aria-label="Độ dày">
          {WIDTHS.map(([w, label]) => (
            <button key={w} role="radio" aria-checked={width === w} className={`tool ${width === w ? 'on' : ''}`} title={label} aria-label={`Nét ${label}`} onClick={() => setWidth(w)}>
              <i className="wdot" style={{ width: 4 + w * 0.9, height: 4 + w * 0.9 }} />
            </button>
          ))}
        </div>
        <div className="tool-group tool-right">
          <button className="tool" onClick={undo} title="Hoàn tác (Ctrl+Z)" aria-label="Hoàn tác"><Undo2 size={18} /></button>
          <button className="tool" onClick={() => (els.current.length ? setConfirmClear(true) : toast('Bảng vẽ đang trống', 'info'))} title="Xoá hết" aria-label="Xoá hết"><Trash2 size={18} /></button>
        </div>
        <div className="tool-group save-group">
          <button className="btn btn-soft btn-sm" onClick={save}><Download size={15} /><span className="hide-sm">Lưu ảnh</span></button>
          <button className="btn btn-soft btn-sm" onClick={copy} title="Copy ảnh"><Copy size={15} /><span className="hide-sm">Copy</span></button>
          {token && <button className="btn btn-primary btn-sm" onClick={sendToClipboard} disabled={busy}><Send size={15} />{busy ? 'Đang gửi…' : 'Gửi vào Clipboard'}</button>}
        </div>
      </div>

      <div className="draw-stage">
        <div className="draw-paper">
          <canvas
            ref={canvasRef} width={W} height={H}
            className={tool === 'eraser' ? 'eraser' : ''}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            aria-label="Bảng vẽ"
          />
        </div>
      </div>

      {confirmClear && (
        <Confirm danger title="Xoá hết bảng vẽ?" confirmText="Xoá hết" message="Toàn bộ nét vẽ trong phòng sẽ bị xoá với mọi người đang xem. Ghi chú không bị ảnh hưởng."
          onConfirm={onClear} onClose={() => setConfirmClear(false)} />
      )}
    </div>
  );
}
