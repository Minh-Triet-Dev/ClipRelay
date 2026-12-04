// Địa chỉ backend. Local: http://localhost:4000. Production: đặt VITE_API_URL trên Vercel.
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');

async function request(path, { token, ...options } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    });
  } catch {
    throw new Error('Không kết nối được máy chủ. Nếu dùng Render miễn phí, máy chủ có thể đang thức dậy — thử lại sau ~30 giây.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Có lỗi xảy ra, vui lòng thử lại');
  return data;
}

const body = (o) => JSON.stringify(o);
export const register = (username, password) => request('/api/auth/register', { method: 'POST', body: body({ username, password }) });
export const login = (username, password) => request('/api/auth/login', { method: 'POST', body: body({ username, password }) });
export const changePassword = (token, currentPassword, newPassword) => request('/api/auth/password', { token, method: 'POST', body: body({ currentPassword, newPassword }) });
export const deleteAccount = (token, password) => request('/api/auth/account', { token, method: 'DELETE', body: body({ password }) });
export const fetchClips = (token) => request('/api/clips', { token });
export const myRooms = (token) => request('/api/rooms', { token });
export const createRoom = (token, name) => request('/api/rooms', { token, method: 'POST', body: body({ name }) });
export const deleteRoom = (token, code) => request(`/api/rooms/${code}`, { token, method: 'DELETE' });

// Upload bằng XHR để có thanh tiến trình
export function uploadFile(token, file, deviceName, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}/api/files`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name || 'file'));
    xhr.setRequestHeader('X-Device', encodeURIComponent(deviceName || 'Thiết bị'));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = 'Không gửi được file';
      try { msg = JSON.parse(xhr.responseText).error || msg; } catch { /* bỏ qua */ }
      reject(new Error(xhr.status === 413 ? 'File quá lớn (tối đa 4MB)' : msg));
    };
    xhr.onerror = () => reject(new Error('Mất kết nối khi gửi file'));
    xhr.send(file);
  });
}

export async function fetchFileBlob(token, id, download = false) {
  const res = await fetch(`${API_URL}/api/files/${id}${download ? '?dl=1' : ''}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error('Không tải được file');
  return res.blob();
}
