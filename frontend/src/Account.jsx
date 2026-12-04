import React, { useState } from 'react';
import { AlertTriangle, KeyRound, LogOut, Trash2 } from 'lucide-react';
import { changePassword, deleteAccount } from './api';
import { Avatar, Modal, useToast } from './ui.jsx';

export default function Account({ token, username, onLogout, onDeleted, onClose }) {
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delPw, setDelPw] = useState('');
  const [sure, setSure] = useState(false);
  const [delErr, setDelErr] = useState('');
  const [delBusy, setDelBusy] = useState(false);

  async function submitPw(e) {
    e.preventDefault(); setPwErr('');
    if (next !== again) return setPwErr('Hai mật khẩu mới chưa giống nhau');
    setPwBusy(true);
    try {
      await changePassword(token, cur, next);
      setCur(''); setNext(''); setAgain('');
      toast('Đã đổi mật khẩu thành công', 'success');
    } catch (err) { setPwErr(err.message); }
    setPwBusy(false);
  }

  async function submitDelete(e) {
    e.preventDefault(); setDelErr(''); setDelBusy(true);
    try {
      await deleteAccount(token, delPw);
      toast('Đã xoá tài khoản và toàn bộ dữ liệu', 'success');
      onDeleted();
    } catch (err) { setDelErr(err.message); setDelBusy(false); }
  }

  return (
    <Modal title="Tài khoản" onClose={onClose} wide>
      <div className="acct-head">
        <Avatar name={username} size={44} />
        <div><b>{username}</b><span className="muted">Đang đăng nhập</span></div>
        <button className="btn btn-soft btn-sm" onClick={onLogout}><LogOut size={15} />Đăng xuất</button>
      </div>

      <section className="acct-sec">
        <h4><KeyRound size={16} /> Đổi mật khẩu</h4>
        <form className="form" onSubmit={submitPw}>
          <input className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} placeholder="Mật khẩu hiện tại" autoComplete="current-password" required />
          <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="Mật khẩu mới (6–64 ký tự)" autoComplete="new-password" minLength={6} maxLength={64} required />
          <input className="input" type="password" value={again} onChange={(e) => setAgain(e.target.value)} placeholder="Nhập lại mật khẩu mới" autoComplete="new-password" required />
          {pwErr && <div className="alert" role="alert">{pwErr}</div>}
          <button className="btn btn-primary" disabled={pwBusy}>{pwBusy ? <span className="spin" /> : null}Đổi mật khẩu</button>
        </form>
        <p className="fine">Ứng dụng không dùng email nên không có "quên mật khẩu". Hãy nhớ mật khẩu mới. Các thiết bị khác đang đăng nhập vẫn dùng được cho đến khi họ đăng xuất.</p>
      </section>

      <section className="acct-sec danger-zone">
        <h4><AlertTriangle size={16} /> Xoá tài khoản</h4>
        {!delOpen ? (
          <>
            <p className="fine" style={{ marginTop: 0 }}>Xoá vĩnh viễn tài khoản cùng toàn bộ clip, file và các phòng bảng trắng do bạn tạo (kể cả ghi chú và nét vẽ trong đó). Không thể khôi phục.</p>
            <button className="btn btn-soft btn-sm danger-btn" onClick={() => setDelOpen(true)}><Trash2 size={15} />Tôi muốn xoá tài khoản</button>
          </>
        ) : (
          <form className="form" onSubmit={submitDelete}>
            <input className="input" type="password" value={delPw} onChange={(e) => setDelPw(e.target.value)} placeholder="Nhập mật khẩu để xác nhận" autoComplete="current-password" required autoFocus />
            <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span>Tôi hiểu dữ liệu sẽ bị xoá vĩnh viễn</span></label>
            {delErr && <div className="alert" role="alert">{delErr}</div>}
            <div className="modal-actions" style={{ marginTop: 0 }}>
              <button type="button" className="btn btn-soft" onClick={() => { setDelOpen(false); setDelPw(''); setSure(false); setDelErr(''); }}>Huỷ</button>
              <button className="btn btn-danger" disabled={!sure || !delPw || delBusy}>{delBusy ? <span className="spin" /> : null}Xoá vĩnh viễn</button>
            </div>
          </form>
        )}
      </section>
    </Modal>
  );
}
