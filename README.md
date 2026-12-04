<h1 align="center">ClipRelay</h1>

<p align="center">
  Đồng bộ clipboard giữa mọi thiết bị và cộng tác nhóm trên bảng trắng, ngay trên trình duyệt.
</p>

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white" />
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-%E2%89%A518-339933?logo=nodedotjs&logoColor=white" />
  <img alt="Socket.io" src="https://img.shields.io/badge/Socket.io-4-010101?logo=socketdotio&logoColor=white" />
  <img alt="MySQL / TiDB" src="https://img.shields.io/badge/MySQL%20%2F%20TiDB-compatible-4479A1?logo=mysql&logoColor=white" />
</p>

<p align="center">
  <img src="docs/images/clipboard.png" alt="Giao diện Clipboard" width="860" />
</p>

## Giới thiệu

ClipRelay giúp bạn chuyển văn bản, liên kết, hình ảnh và tệp giữa máy tính và điện thoại gần như tức thì, mà không cần cài đặt hay tự nhắn tin cho chính mình. Ứng dụng có thêm bảng trắng thời gian thực để cả nhóm cùng dán ghi chú và vẽ phác thảo.

## Tính năng

**Clipboard đồng bộ**
- Gửi chữ, link, ảnh và tệp (tối đa 4MB) tới mọi thiết bị đang đăng nhập, nhận ngay không cần tải lại trang.
- Dán ảnh chụp màn hình bằng `Ctrl+V`, kéo thả tệp, có thanh tiến trình khi tải lên.
- Ghim, tìm kiếm, lọc theo loại (đã ghim, liên kết, ảnh và tệp), xem ảnh phóng to, copy ảnh.
- Hẹn giờ tự xoá (10 phút, 1 giờ, 1 ngày), xoá nhanh các clip chưa ghim.
- Hiển thị các thiết bị đang online, đặt tên cho từng thiết bị.
- `Enter` để gửi, `Shift+Enter` để xuống dòng.

**Bảng trắng cộng tác**
- Tạo phòng và mời bằng link hoặc mã phòng. Khách vào chỉ cần nhập tên, không cần tài khoản.
- **Ghi chú dán:** thêm, sửa, đổi màu, kéo thả, mọi người cùng thấy theo thời gian thực.
- **Bảng vẽ:** bút vẽ tay, đường thẳng, mũi tên, hình chữ nhật, hình elip, tẩy, hoàn tác (`Ctrl+Z`), xoá hết.
- Lưu bảng vẽ thành ảnh PNG 1920×1080, copy ảnh, hoặc gửi thẳng vào Clipboard.

**Tài khoản và giao diện**
- Đăng ký, đăng nhập, đổi mật khẩu, xoá tài khoản cùng toàn bộ dữ liệu.
- Giao diện sáng và tối, hiển thị tốt trên điện thoại.

## Ảnh minh hoạ

<table>
  <tr>
    <td width="50%"><img src="docs/images/whiteboard-notes.png" alt="Bảng trắng với ghi chú" /></td>
    <td width="50%"><img src="docs/images/whiteboard-draw.png" alt="Bảng vẽ ở chế độ tối" /></td>
  </tr>
  <tr>
    <td align="center">Ghi chú dán trên bảng trắng</td>
    <td align="center">Bảng vẽ (chế độ tối)</td>
  </tr>
</table>

<p align="center"><img src="docs/images/mobile.png" alt="Giao diện trên điện thoại" width="280" /></p>

## Công nghệ

| Thành phần | Công nghệ |
|---|---|
| Giao diện | React 18, Vite, Lucide Icons |
| Máy chủ | Node.js, Express, Socket.io |
| Cơ sở dữ liệu | MySQL tương thích (TiDB Cloud, MySQL, MariaDB) |
| Xác thực | JWT, bcrypt |
| Triển khai | Vercel (frontend), Render (backend), TiDB Cloud (database) |

## Bắt đầu nhanh

**Yêu cầu:** Node.js 18 trở lên và một database MySQL tương thích.

```bash
# Tải mã nguồn
git clone https://github.com/Minh-Triet-Dev/ClipRelay.git
cd ClipRelay

# Chạy backend
cd backend
cp .env.example .env      # Windows: copy .env.example .env, rồi điền thông tin database
npm install
npm run dev               # http://localhost:4000

# Chạy frontend (mở terminal khác)
cd frontend
cp .env.example .env
npm install
npm run dev               # http://localhost:5173
```

Server tự tạo các bảng cần thiết khi khởi động, bạn không phải chạy SQL thủ công. Bạn chỉ cần tạo sẵn một database trống, ví dụ `CREATE DATABASE cliprelay;`.

## Cấu hình

**Backend** (`backend/.env`)

| Biến | Mô tả |
|---|---|
| `PORT` | Cổng máy chủ (mặc định `4000`) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Thông tin kết nối database |
| `DB_SSL` | `true` với TiDB Cloud, `false` với MySQL chạy trên máy |
| `JWT_SECRET` | Chuỗi bí mật ký token, tối thiểu 16 ký tự (bắt buộc) |
| `CLIENT_ORIGIN` | Địa chỉ frontend được phép gọi API, nhiều địa chỉ cách nhau bằng dấu phẩy, hỗ trợ ký tự `*` |

**Frontend** (`frontend/.env`)

| Biến | Mô tả |
|---|---|
| `VITE_API_URL` | Địa chỉ backend, ví dụ `http://localhost:4000` |

## Triển khai

Hướng dẫn từng bước đưa ứng dụng lên mạng bằng TiDB Cloud, Render và Vercel, cách cập nhật phiên bản và xử lý lỗi thường gặp nằm ở **[docs/DEPLOY.md](docs/DEPLOY.md)**. Repo cũng có sẵn `render.yaml` để tạo backend trên Render bằng Blueprint.

## Cấu trúc dự án

```
ClipRelay/
├── backend/
│   └── src/
│       ├── server.js        # Khởi tạo Express, Socket.io, dọn dẹp định kỳ
│       ├── board.js         # Bảng trắng: ghi chú và bảng vẽ thời gian thực
│       ├── db.js            # Kết nối database, tự tạo bảng
│       ├── middleware/      # Xác thực JWT
│       └── routes/          # auth, clips, files, rooms
├── frontend/
│   └── src/
│       ├── App.jsx          # Đăng nhập, khung ứng dụng
│       ├── Stream.jsx       # Trang Clipboard
│       ├── Board.jsx        # Phòng bảng trắng và ghi chú
│       ├── Draw.jsx         # Bảng vẽ
│       ├── Account.jsx      # Đổi mật khẩu, xoá tài khoản
│       └── styles.css
├── docs/                    # Tài liệu và ảnh minh hoạ
└── render.yaml              # Cấu hình Blueprint cho Render
```

## Giới hạn và quy tắc dữ liệu

| Hạng mục | Giá trị |
|---|---|
| Kích thước mỗi tệp | 4MB |
| Dung lượng tệp mỗi tài khoản | 100MB |
| Độ dài mỗi clip chữ | 15.000 ký tự |
| Clip thường | Tự xoá sau 30 ngày (clip đã ghim được giữ lại) |
| Ghi chú và nét vẽ trên bảng trắng | Tự xoá sau 7 ngày không ai chỉnh sửa |
| Số phòng mỗi tài khoản | 20 |
| Dữ liệu bảng vẽ mỗi phòng | Tối đa khoảng 1,5MB hoặc 3.000 nét |

## Bảo mật

- Mật khẩu được băm bằng bcrypt, phiên đăng nhập dùng JWT có hạn 30 ngày.
- Có giới hạn tần suất đăng nhập và tải tệp, CORS chỉ cho các địa chỉ được cấu hình, thêm `helmet` cho các header bảo mật.
- Chỉ ảnh định dạng an toàn mới được xem trực tiếp, các loại tệp khác luôn ở chế độ tải xuống.
- Máy chủ kiểm tra lại toàn bộ dữ liệu bảng vẽ và ghi chú, không tin dữ liệu từ trình duyệt.

> **Lưu ý:** nội dung clip được lưu trong database ở dạng văn bản thường, chưa mã hoá đầu cuối. Hãy cân nhắc trước khi dùng cho thông tin quá nhạy cảm.

## API chính

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| `POST` | `/api/auth/register`, `/api/auth/login` | Đăng ký, đăng nhập |
| `POST` | `/api/auth/password` | Đổi mật khẩu |
| `DELETE` | `/api/auth/account` | Xoá tài khoản |
| `GET` | `/api/clips` | Lấy danh sách clip |
| `POST`, `GET` | `/api/files`, `/api/files/:id` | Tải lên và tải xuống tệp |
| `GET`, `POST`, `DELETE` | `/api/rooms` | Quản lý phòng bảng trắng |
| `GET` | `/api/health` | Kiểm tra máy chủ và database |

Đồng bộ thời gian thực (clip, ghi chú, nét vẽ) chạy qua Socket.io.

Link web thực nghiệm https://cliprelayfrontend.vercel.app/
