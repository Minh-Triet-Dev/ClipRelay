import React, { useCallback, useState } from 'react';
import { ClipboardList, Eye, EyeOff, LayoutDashboard, Layers, LogOut, Moon, ShieldCheck, Sun, UserRound, Zap } from 'lucide-react';
import Stream from './Stream.jsx';
import Board from './Board.jsx';
import Account from './Account.jsx';
import { login, register } from './api';
import { Avatar, Logo, ToastProvider, useToast } from './ui.jsx';
import { useTheme } from './utils';

const TOKEN_KEY = 'cs_token';
const USERNAME_KEY = 'cs_username';

function ThemeButton() {
  const [theme, toggle] = useTheme();
  return (
    <button className="icon-btn" onClick={toggle} aria-label="Đổi giao diện sáng/tối" title={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}>
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

function AuthScreen({ onAuthed }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const data = await (mode === 'login' ? login : register)(username.trim(), password);
      onAuthed(data.token, data.username);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  const features = [
    [Zap, 'Đồng bộ tức thời', 'Nội dung xuất hiện trên mọi thiết bị của bạn ngay khi gửi, không cần tải lại trang.'],
    [Layers, 'Đa dạng định dạng', 'Hỗ trợ văn bản, liên kết, hình ảnh và tệp đến 4MB, kể cả ảnh chụp màn hình.'],
    [LayoutDashboard, 'Cộng tác nhóm', 'Bảng trắng với ghi chú và công cụ vẽ, cả nhóm cùng làm việc theo thời gian thực.'],
    [ShieldCheck, 'Chủ động kiểm soát dữ liệu', 'Đặt hẹn giờ tự xoá cho nội dung nhạy cảm; dữ liệu cũ được dọn tự động sau 30 ngày.']
  ];

  return (
    <div className="auth-page">
      <div className="auth-top"><ThemeButton /></div>
      <section className="auth-hero">
        <div className="brand big"><Logo size={44} /><span>Clip<b>Relay</b></span></div>
        <h1>Mọi thiết bị của bạn,<br /><em>một clipboard duy nhất.</em></h1>
        <p>Chuyển văn bản, liên kết, hình ảnh và tệp tin giữa máy tính và điện thoại gần như tức thì. Cộng tác cùng nhóm trên bảng trắng theo thời gian thực. Chạy ngay trên trình duyệt, không cần cài đặt.</p>
        <ul className="feature-list">
          {features.map(([I, t, d]) => (
            <li key={t}><span className="feature-ico"><I size={18} /></span><div><b>{t}</b><span>{d}</span></div></li>
          ))}
        </ul>
      </section>

      <section className="auth-card-wrap">
        <div className="card auth-card">
          <div className="seg" role="tablist">
            <button role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setError(''); }}>Đăng nhập</button>
            <button role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setError(''); }}>Tạo tài khoản</button>
          </div>
          <h2>{mode === 'login' ? 'Đăng nhập vào ClipRelay' : 'Tạo tài khoản ClipRelay'}</h2>
          <p className="muted">{mode === 'login' ? 'Truy cập clipboard đồng bộ của bạn.' : 'Đăng ký trong chưa đầy một phút, chỉ cần tên đăng nhập và mật khẩu.'}</p>

          <form onSubmit={submit} className="form">
            <label className="field">
              <span>Tên đăng nhập</span>
              <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="vd: minh_pc" autoComplete="username" autoCapitalize="none" required />
            </label>
            <label className="field">
              <span>Mật khẩu</span>
              <div className="input-wrap">
                <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Ít nhất 6 ký tự" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
                <button type="button" className="input-btn" onClick={() => setShow((s) => !s)} aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </div>
            </label>
            {error && <div className="alert" role="alert">{error}</div>}
            <button className="btn btn-primary btn-lg" disabled={loading}>
              {loading ? <span className="spin" /> : null}{loading ? 'Đang xử lý…' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
            </button>
          </form>
          <p className="fine">Sử dụng cùng một tài khoản trên mọi thiết bị để đồng bộ clipboard của bạn.</p>
        </div>
      </section>
    </div>
  );
}

function Shell({ token, username, onLogout, onDeleted }) {
  const [account, setAccount] = useState(false);
  const [tab, setTab] = useState(() => (new URLSearchParams(location.search).get('board') ? 'board' : 'clips'));
  const toast = useToast();
  const expired = useCallback(() => { toast('Phiên đăng nhập đã hết hạn, hãy đăng nhập lại', 'error'); onLogout(); }, [onLogout, toast]);

  const tabs = [['clips', 'Clipboard', ClipboardList], ['board', 'Bảng trắng', LayoutDashboard]];
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><Logo /><span>Clip<b>Relay</b></span></div>
        <nav className="seg nav-desk" aria-label="Điều hướng">
          {tabs.map(([k, label, I]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><I size={16} />{label}</button>
          ))}
        </nav>
        <div className="top-right">
          <ThemeButton />
          <button className="user-chip" onClick={() => setAccount(true)} title="Tài khoản của bạn" aria-label="Mở tài khoản"><Avatar name={username} size={26} /><span>{username}</span></button>
          <button className="icon-btn only-sm" onClick={() => setAccount(true)} aria-label="Tài khoản" title="Tài khoản"><UserRound size={18} /></button>
          <button className="icon-btn hide-sm" onClick={onLogout} aria-label="Đăng xuất" title="Đăng xuất"><LogOut size={18} /></button>
        </div>
      </header>

      <main className="shell-body">
        <div className="pane" hidden={tab !== 'clips'}><Stream token={token} active={tab === 'clips'} onExpired={expired} /></div>
        <div className="pane" hidden={tab !== 'board'}><Board username={username} token={token} /></div>
      </main>

      {account && <Account token={token} username={username} onLogout={onLogout} onDeleted={onDeleted} onClose={() => setAccount(false)} />}

      <nav className="nav-mobile" aria-label="Điều hướng">
        {tabs.map(([k, label, I]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><I size={20} /><span>{label}</span></button>
        ))}
      </nav>
    </div>
  );
}

function Root() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [username, setUsername] = useState(() => localStorage.getItem(USERNAME_KEY));

  const onAuthed = (t, u) => {
    localStorage.setItem(TOKEN_KEY, t); localStorage.setItem(USERNAME_KEY, u);
    setToken(t); setUsername(u);
  };
  const onLogout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USERNAME_KEY);
    setToken(null); setUsername(null);
  }, []);

  const roomParam = new URLSearchParams(location.search).get('board');
  if (!token && roomParam) {
    return (
      <div className="shell">
        <header className="topbar">
          <div className="brand"><Logo /><span>Clip<b>Relay</b></span></div>
          <div className="top-right">
            <span className="muted hide-sm">Bạn đang tham gia với tư cách khách</span>
            <ThemeButton />
            <a className="btn btn-soft" href="/">Đăng nhập</a>
          </div>
        </header>
        <main className="shell-body"><Board username="" token={null} /></main>
      </div>
    );
  }
  if (!token) return <AuthScreen onAuthed={onAuthed} />;
  return <Shell token={token} username={username} onLogout={onLogout} onDeleted={onLogout} />;
}

export default function App() {
  return <ToastProvider><Root /></ToastProvider>;
}
