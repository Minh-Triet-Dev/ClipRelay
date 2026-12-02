import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { colorFor, initial } from './utils';

/* ---------- Toast ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const seq = useRef(0);
  const push = useCallback((message, type = 'info') => {
    const id = ++seq.current;
    setItems((p) => [...p.slice(-3), { id, message, type }]);
    setTimeout(() => setItems((p) => p.filter((t) => t.id !== id)), 3600);
  }, []);
  const Icon = { info: Info, success: CheckCircle2, error: AlertCircle };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => {
          const I = Icon[t.type] || Info;
          return (
            <div key={t.id} className={`toast ${t.type}`} role="status">
              <I size={18} /> <span>{t.message}</span>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Modal ---------- */
export function Modal({ title, onClose, children, wide, bare }) {
  useEffect(() => {
    if (!onClose) return;
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''} ${bare ? 'bare' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        {!bare && title && (
          <div className="modal-head">
            <h3>{title}</h3>
            {onClose && <button className="icon-btn" onClick={onClose} aria-label="Đóng"><X size={18} /></button>}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, message, confirmText = 'Xác nhận', danger, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="modal-text">{message}</p>
      <div className="modal-actions">
        <button className="btn btn-soft" onClick={onClose}>Huỷ</button>
        <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => { onConfirm(); onClose(); }}>{confirmText}</button>
      </div>
    </Modal>
  );
}

/* ---------- Avatar / Logo ---------- */
export function Avatar({ name, size = 28, ring }) {
  return (
    <span className="avatar" title={name} style={{ width: size, height: size, fontSize: size * 0.42, background: colorFor(name), ...(ring ? { boxShadow: `0 0 0 2px var(--surface)` } : {}) }}>
      {initial(name)}
    </span>
  );
}

export function Logo({ size = 34 }) {
  return (
    <span className="logo-mark" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 64 64" width={size * 0.62} height={size * 0.62} fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="14" y="14" width="36" height="42" rx="7" />
        <rect x="23" y="7" width="18" height="12" rx="4" fill="#fff" />
        <path d="M24 34h16M24 44h10" />
      </svg>
    </span>
  );
}
