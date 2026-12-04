import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  ArrowDown, Check, Copy, Download, ExternalLink, Eraser, FileText, Image as ImageIcon, Inbox, Laptop, Link2, Monitor,
  Paperclip, Pencil, Pin, PinOff, Search, Send, Smartphone, Timer, Trash2, Wifi, WifiOff
} from 'lucide-react';
import { API_URL, fetchClips, fetchFileBlob, uploadFile } from './api';
import { Avatar, Confirm, Modal, useToast } from './ui.jsx';
import { colorFor, copyImageBlob, copyText, dayLabel, fmtSize, isImage, isPhone, isUrl, timeAgo, useTick } from './utils';

const DEVICE_KEY = 'cs_device_name';
const MAX_FILE = 4 * 1024 * 1024;
// Điện thoại / máy tính bảng: Enter xuống dòng (đã có nút Gửi). Máy tính: Enter gửi, Shift+Enter xuống dòng.
const IS_TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const FILTERS = [['all', 'Tất cả'], ['pinned', 'Đã ghim'], ['links', 'Liên kết'], ['files', 'Ảnh & file']];

const DeviceIcon = ({ name, size = 16 }) => (isPhone(name) ? <Smartphone size={size} /> : <Laptop size={size} />);

/* ---------- Hiển thị file / ảnh trong clip ---------- */
function FileView({ token, item, onOpenImage }) {
  const toast = useToast();
  const img = isImage(item.file_mime);
  const [url, setUrl] = useState(null);
  const blobRef = useRef(null);

  useEffect(() => {
    if (!img) return;
    let off = false, u;
    fetchFileBlob(token, item.id).then((b) => {
      if (off) return;
      blobRef.current = b; u = URL.createObjectURL(b); setUrl(u);
    }).catch(() => {});
    return () => { off = true; if (u) URL.revokeObjectURL(u); };
  }, [item.id, token, img]);

  async function download() {
    try {
      const b = await fetchFileBlob(token, item.id, true);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = item.file_name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) { toast(e.message, 'error'); }
  }
  async function copyImg() {
    try { await copyImageBlob(blobRef.current); toast('Đã copy ảnh vào clipboard', 'success'); }
    catch { toast('Trình duyệt chưa cho copy ảnh, hãy dùng Tải xuống', 'error'); }
  }

  return (
    <div className="file-box">
      {img && (url
        ? <button className="img-btn" onClick={() => onOpenImage(url, item.file_name)} aria-label="Xem ảnh lớn"><img src={url} alt={item.file_name} /></button>
        : <div className="img-skel skeleton" />)}
      <div className="file-row">
        <span className="file-ico">{img ? <ImageIcon size={18} /> : <FileText size={18} />}</span>
        <div className="file-info"><b>{item.file_name}</b><span>{fmtSize(item.file_size)}</span></div>
        {img && url && <button className="icon-btn sm" onClick={copyImg} title="Copy ảnh" aria-label="Copy ảnh"><Copy size={16} /></button>}
        <button className="icon-btn sm" onClick={download} title="Tải xuống" aria-label="Tải xuống"><Download size={16} /></button>
      </div>
    </div>
  );
}

/* ---------- Thẻ clip ---------- */
const ClipCard = memo(function ClipCard({ item, token, now, onPin, onDelete, onOpenImage }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const color = colorFor(item.device_name);
  const long = item.content.length > 420 || item.content.split('\n').length > 8;
  const link = isUrl(item.content);

  async function copy() {
    if (await copyText(item.content)) { setCopied(true); setTimeout(() => setCopied(false), 1400); }
    else toast('Không copy được, hãy bôi đen và copy thủ công', 'error');
  }

  return (
    <article className={`clip ${item.pinned ? 'is-pinned' : ''}`}>
      <div className="clip-head">
        <span className="dev-badge" style={{ '--c': color }}><DeviceIcon name={item.device_name} size={14} />{item.device_name}</span>
        <span className="clip-time">
          {item.expires ? <span className="chip-mini"><Timer size={12} />tự xoá</span> : null}
          {timeAgo(item.created_at, now)}
        </span>
      </div>

      {item.file_name && <FileView token={token} item={item} onOpenImage={onOpenImage} />}

      {item.content && (link
        ? <a className="link-card" href={item.content.trim()} target="_blank" rel="noreferrer noopener"><Link2 size={16} /><span>{item.content.trim()}</span><ExternalLink size={14} /></a>
        : <>
            <pre className={`clip-text ${long && !open ? 'clamp' : ''}`}>{item.content}</pre>
            {long && <button className="more" onClick={() => setOpen((o) => !o)}>{open ? 'Thu gọn' : 'Xem thêm'}</button>}
          </>)}

      <div className="clip-actions">
        {item.content && <button className={`act ${copied ? 'ok' : ''}`} onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Đã copy' : 'Copy'}</button>}
        <button className={`act ${item.pinned ? 'on' : ''}`} onClick={() => onPin(item)}>{item.pinned ? <PinOff size={15} /> : <Pin size={15} />}{item.pinned ? 'Bỏ ghim' : 'Ghim'}</button>
        <button className="act danger" onClick={() => onDelete(item)} aria-label="Xoá"><Trash2 size={15} /><span className="act-label">Xoá</span></button>
      </div>
    </article>
  );
});

/* ---------- Trang Clipboard ---------- */
export default function Stream({ token, active, onExpired }) {
  const toast = useToast();
  const now = useTick(30000);
  const [clips, setClips] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [devices, setDevices] = useState([]);
  const [connected, setConnected] = useState(false);
  const [deviceName, setDeviceName] = useState(() => localStorage.getItem(DEVICE_KEY) || '');
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState('');
  const [ttl, setTtl] = useState(0);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [upload, setUpload] = useState(null); // { name, pct }
  const [dragOver, setDragOver] = useState(false);
  const [viewer, setViewer] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showJump, setShowJump] = useState(false);

  const socketRef = useRef(null);
  const nameRef = useRef(deviceName); nameRef.current = deviceName;
  const activeRef = useRef(active); activeRef.current = active;
  const scrollRef = useRef(null);
  const stick = useRef(true);
  const firstScroll = useRef(true);
  const taRef = useRef(null);
  const dragDepth = useRef(0);

  /* --- Socket --- */
  const ready = Boolean(deviceName);
  useEffect(() => {
    if (!ready) return undefined;
    let cancelled = false;
    const load = () => fetchClips(token)
      .then((d) => { if (!cancelled) { setClips(d.clips.slice().reverse()); setLoaded(true); } })
      .catch(() => { if (!cancelled) setLoaded(true); });

    const socket = io(API_URL, { auth: { token, deviceName: nameRef.current } });
    socketRef.current = socket;
    socket.on('connect', () => { setConnected(true); load(); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (err) => {
      setConnected(false);
      if (/token/i.test(err.message)) onExpired?.();
    });
    socket.on('devices', setDevices);
    socket.on('clip:new', (item) => {
      setClips((p) => (p.some((c) => c.id === item.id) ? p : [...p, item]));
      if (item.device_name !== nameRef.current && !activeRef.current) toast(`Nhận được clip mới từ ${item.device_name}`, 'info');
    });
    socket.on('clip:pin', ({ id, pinned }) => setClips((p) => p.map((c) => (c.id === id ? { ...c, pinned } : c))));
    socket.on('clip:delete', ({ id }) => setClips((p) => p.filter((c) => c.id !== id)));
    socket.on('clip:clear', () => setClips((p) => p.filter((c) => c.pinned)));
    socket.on('clip:error', (e) => toast(e.error, 'error'));
    return () => { cancelled = true; socket.disconnect(); };
  }, [token, ready, onExpired, toast]);

  /* --- Cuộn xuống clip mới nhất (chỉ khi người dùng đang ở gần đáy) --- */
  const onScroll = () => {
    const el = scrollRef.current; if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 180;
    stick.current = near; setShowJump(!near);
  };
  const jump = (smooth = true) => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  useEffect(() => {
    if (!loaded) return;
    if (firstScroll.current) { firstScroll.current = false; requestAnimationFrame(() => jump(false)); return; }
    if (stick.current) requestAnimationFrame(() => jump(true));
  }, [clips.length, loaded]);

  /* --- Gửi --- */
  const send = useCallback(() => {
    const text = draft.trim();
    if (!text) return;
    if (!socketRef.current?.connected) return toast('Chưa kết nối máy chủ, thử lại sau giây lát', 'error');
    socketRef.current.emit('clip:new', { content: text, deviceName: nameRef.current, ttlMinutes: ttl });
    setDraft(''); stick.current = true;
    requestAnimationFrame(() => taRef.current?.focus());
  }, [draft, ttl, toast]);

  const uploadFiles = useCallback(async (files) => {
    for (const f of files) {
      if (f.size > MAX_FILE) { toast(`"${f.name}" lớn hơn 4MB nên chưa gửi được`, 'error'); continue; }
      setUpload({ name: f.name, pct: 0 });
      try { await uploadFile(token, f, nameRef.current, (pct) => setUpload({ name: f.name, pct })); stick.current = true; }
      catch (e) { toast(e.message, 'error'); }
    }
    setUpload(null);
  }, [token, toast]);

  // Dán ảnh / file (Ctrl+V) ở bất kỳ đâu trong trang Clipboard là gửi luôn; dán chữ vẫn như thường
  useEffect(() => {
    const onPaste = (e) => {
      if (!activeRef.current) return;
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) { e.preventDefault(); uploadFiles(files); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [uploadFiles]);

  // Ô nhập tự giãn chiều cao
  useEffect(() => {
    const ta = taRef.current; if (!ta) return;
    ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 180)}px`;
  }, [draft]);

  const onPin = useCallback((it) => socketRef.current?.emit('clip:pin', { id: it.id, pinned: it.pinned ? 0 : 1 }), []);
  const onDelete = useCallback((it) => socketRef.current?.emit('clip:delete', { id: it.id }), []);
  const onOpenImage = useCallback((url, name) => setViewer({ url, name }), []);

  function saveName(name) {
    const n = name.trim().slice(0, 40) || (/Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'Điện thoại' : 'Máy tính');
    localStorage.setItem(DEVICE_KEY, n); setDeviceName(n); setRenaming(false);
    if (socketRef.current) { socketRef.current.auth = { ...socketRef.current.auth, deviceName: n }; socketRef.current.emit('device:rename', n); }
  }

  /* --- Lọc & nhóm --- */
  const { pinned, rest, total } = useMemo(() => {
    const t = q.trim().toLowerCase();
    const match = (c) => {
      if (t && !`${c.content} ${c.file_name || ''} ${c.device_name}`.toLowerCase().includes(t)) return false;
      if (filter === 'pinned') return !!c.pinned;
      if (filter === 'links') return isUrl(c.content);
      if (filter === 'files') return !!c.file_name;
      return true;
    };
    const f = clips.filter(match);
    return { pinned: f.filter((c) => c.pinned), rest: f.filter((c) => !c.pinned), total: f.length };
  }, [clips, q, filter]);

  const unpinnedCount = clips.filter((c) => !c.pinned).length;
  const myColor = colorFor(deviceName || 'me');

  const renderRest = () => {
    const out = []; let last = '';
    rest.forEach((c) => {
      const label = dayLabel(c.created_at);
      if (label !== last) { out.push(<div className="day-sep" key={`d-${label}`}><span>{label}</span></div>); last = label; }
      out.push(<ClipCard key={c.id} item={c} token={token} now={now} onPin={onPin} onDelete={onDelete} onOpenImage={onOpenImage} />);
    });
    return out;
  };

  return (
    <div
      className="stream"
      onDragEnter={(e) => { e.preventDefault(); dragDepth.current++; setDragOver(true); }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => { if (--dragDepth.current <= 0) { dragDepth.current = 0; setDragOver(false); } }}
      onDrop={(e) => { e.preventDefault(); dragDepth.current = 0; setDragOver(false); uploadFiles([...e.dataTransfer.files]); }}
    >
      {dragOver && <div className="drop"><div><Paperclip size={34} /><b>Thả file vào đây để gửi</b><span>Tối đa 4MB mỗi file</span></div></div>}

      <div className="stream-bar">
        <div className="search-box">
          <Search size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trong clip, tên file, thiết bị…" aria-label="Tìm kiếm" />
        </div>
        <div className="chips" role="tablist">
          {FILTERS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
        <div className="presence">
          <span className={`status ${connected ? 'on' : 'off'}`}>{connected ? <Wifi size={14} /> : <WifiOff size={14} />}{connected ? 'Đã kết nối' : 'Mất kết nối'}</span>
          <div className="dev-stack" title={devices.map((d) => d.name).join(', ')}>
            {devices.slice(0, 4).map((d) => <Avatar key={d.id} name={d.name} size={24} ring />)}
            {devices.length > 4 && <span className="avatar more-av">+{devices.length - 4}</span>}
          </div>
          <button className="me-chip" onClick={() => setRenaming(true)} title="Đổi tên thiết bị này"><Monitor size={14} style={{ color: myColor }} /><span>{deviceName}</span><Pencil size={12} /></button>
          {unpinnedCount > 0 && <button className="icon-btn sm" onClick={() => setConfirmClear(true)} title="Xoá tất cả clip chưa ghim" aria-label="Xoá tất cả"><Eraser size={16} /></button>}
        </div>
      </div>

      <div className="stream-scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="stream-col">
          {!loaded && [0, 1, 2].map((i) => <div key={i} className="clip skeleton-card"><div className="skeleton" style={{ width: '30%', height: 14 }} /><div className="skeleton" style={{ width: '90%', height: 14 }} /><div className="skeleton" style={{ width: '60%', height: 14 }} /></div>)}

          {loaded && clips.length === 0 && (
            <div className="empty">
              <div className="empty-ico"><Inbox size={30} /></div>
              <h3>Chưa có gì ở đây</h3>
              <p>Gõ hoặc dán gì đó bên dưới rồi gửi. Mọi thiết bị đang đăng nhập cùng tài khoản sẽ nhận được ngay.</p>
              <div className="tips"><kbd>Ctrl</kbd>+<kbd>V</kbd> để dán ảnh chụp màn hình · Kéo thả file vào trang</div>
            </div>
          )}
          {loaded && clips.length > 0 && total === 0 && <div className="empty small"><p>Không có clip nào khớp bộ lọc.</p></div>}

          {pinned.length > 0 && (
            <section className="pin-zone">
              <div className="zone-label"><Pin size={13} /> Đã ghim</div>
              {pinned.map((c) => <ClipCard key={c.id} item={c} token={token} now={now} onPin={onPin} onDelete={onDelete} onOpenImage={onOpenImage} />)}
            </section>
          )}
          {renderRest()}
        </div>
        {showJump && <button className="jump" onClick={() => jump(true)} aria-label="Xuống clip mới nhất"><ArrowDown size={18} /></button>}
      </div>

      <div className="composer-wrap">
        <div className="composer">
          {upload && (
            <div className="upload-bar">
              <span>Đang gửi <b>{upload.name}</b></span>
              <div className="progress"><i style={{ width: `${upload.pct}%` }} /></div>
              <span>{upload.pct}%</span>
            </div>
          )}
          <textarea
            ref={taRef} rows={1} value={draft} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return; // không chen ngang khi đang gõ dấu tiếng Việt
              if ((IS_TOUCH && !e.ctrlKey && !e.metaKey) || (e.shiftKey && !e.ctrlKey && !e.metaKey)) return; // xuống dòng
              e.preventDefault(); send();
            }}
            placeholder="Gõ chữ, dán ảnh (Ctrl+V) hoặc kéo file vào đây…"
            aria-label="Nội dung cần gửi"
          />
          <div className="composer-row">
            <div className="composer-left">
              <label className="btn btn-soft btn-sm" title="Đính kèm file">
                <Paperclip size={16} /><span className="hide-sm">Đính kèm</span>
                <input type="file" multiple hidden onChange={(e) => { uploadFiles([...e.target.files]); e.target.value = ''; }} />
              </label>
              <label className="select-pill" title="Hẹn giờ tự xoá">
                <Timer size={15} />
                <select value={ttl} onChange={(e) => setTtl(+e.target.value)} aria-label="Hẹn giờ tự xoá">
                  <option value={0}>Giữ lại</option>
                  <option value={10}>Xoá sau 10 phút</option>
                  <option value={60}>Xoá sau 1 giờ</option>
                  <option value={1440}>Xoá sau 1 ngày</option>
                </select>
              </label>
            </div>
            <div className="composer-right">
              {!IS_TOUCH && <span className="kbd-hint hide-sm"><kbd>Enter</kbd> gửi · <kbd>Shift</kbd>+<kbd>Enter</kbd> xuống dòng</span>}
              <button className="btn btn-primary" onClick={send} disabled={!draft.trim()}><Send size={16} />Gửi<span className="hide-sm"> tới mọi thiết bị</span></button>
            </div>
          </div>
        </div>
      </div>

      {(!deviceName || renaming) && <DeviceModal initial={deviceName} onSave={saveName} onClose={deviceName ? () => setRenaming(false) : undefined} />}
      {viewer && (
        <Modal bare onClose={() => setViewer(null)}>
          <div className="lightbox" onClick={() => setViewer(null)}><img src={viewer.url} alt={viewer.name} /><span>{viewer.name}</span></div>
        </Modal>
      )}
      {confirmClear && (
        <Confirm danger title="Xoá tất cả clip?" confirmText="Xoá tất cả"
          message={`${unpinnedCount} clip chưa ghim sẽ bị xoá khỏi mọi thiết bị. Clip đã ghim được giữ lại.`}
          onConfirm={() => socketRef.current?.emit('clip:clear')} onClose={() => setConfirmClear(false)} />
      )}
    </div>
  );
}

function DeviceModal({ initial, onSave, onClose }) {
  const guess = /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'Điện thoại' : 'Máy tính';
  const [v, setV] = useState(initial || guess);
  return (
    <Modal title={initial ? 'Đổi tên thiết bị' : 'Đặt tên cho thiết bị này'} onClose={onClose}>
      <p className="modal-text">Tên này hiện trên mỗi clip bạn gửi để biết nó đến từ máy nào.</p>
      <form onSubmit={(e) => { e.preventDefault(); onSave(v); }} className="form">
        <input autoFocus className="input" value={v} maxLength={40} onChange={(e) => setV(e.target.value)} placeholder="vd: PC văn phòng, Laptop cá nhân" onFocus={(e) => e.target.select()} />
        <div className="modal-actions">
          {onClose && <button type="button" className="btn btn-soft" onClick={onClose}>Huỷ</button>}
          <button className="btn btn-primary">Lưu</button>
        </div>
      </form>
    </Modal>
  );
}
