# ClipRelay v2.1

Clipboard đồng bộ giữa mọi thiết bị + bảng trắng ghi chú cho nhóm.
**React (Vite) + Express + Socket.io + MySQL/TiDB.**

## Tính năng
- Đăng ký / đăng nhập; gửi chữ, ảnh, file (≤ 4MB) tới mọi thiết bị, nhận ngay không cần F5.
- Dán ảnh chụp màn hình bằng `Ctrl+V` ở bất kỳ đâu trong trang, kéo thả file, thanh tiến trình upload.
- Ghim, tìm kiếm, lọc (ghim / liên kết / ảnh & file), copy ảnh, xem ảnh phóng to, thu gọn / xem thêm đoạn dài.
- Hẹn giờ tự xoá (10 phút / 1 giờ / 1 ngày), xoá tất cả clip chưa ghim, tự dọn clip quá 30 ngày.
- Hiện các thiết bị đang online, đổi tên thiết bị bất kỳ lúc nào.
- **Gõ xong bấm `Enter` để gửi**, `Shift+Enter` xuống dòng (điện thoại: Enter xuống dòng, dùng nút Gửi).
- **Bảng vẽ** kiểu Excalidraw trong mỗi phòng: bút vẽ tay, đường thẳng, mũi tên, chữ nhật, elip, tẩy, hoàn tác (`Ctrl+Z`), xoá hết; nhiều người vẽ cùng lúc thấy nhau ngay; **Lưu ảnh / Copy ảnh / Gửi vào Clipboard** (ảnh 1920×1080, nền trắng).
- **Tài khoản**: bấm tên ở góc phải để đổi mật khẩu hoặc xoá tài khoản (xoá luôn clip, file, phòng, ghi chú, nét vẽ).
- Bảng trắng nhóm: tạo phòng, gửi link `?board=MÃ`, khách vào bằng tên không cần tài khoản; thêm, sửa, đổi màu, kéo thả ghi chú; thấy ai đang online.
- Giao diện sáng / tối, responsive, thanh điều hướng dưới cùng trên điện thoại.
- Server tự tạo và nâng cấp bảng khi khởi động, không cần chạy SQL tay.

## Cập nhật lên v2.1 (không cần xoá / tạo lại Vercel, Render)
1. Chép đè code mới vào thư mục dự án cũ (giữ nguyên thư mục `.git` và các file `.env`).
2. `git add .` → `git commit -m "v2.1: Enter gửi, bảng vẽ, tài khoản"` → `git push`.
3. Vercel và Render tự deploy lại. **Không cần đổi biến môi trường nào.**
4. Database: server **tự tạo thêm 1 bảng mới `board_drawings`** (lưu nét vẽ) khi khởi động; dữ liệu cũ không bị đụng tới, không phải chạy SQL.

## Đã sửa so với bản cũ
- Upload file `.json` bị lỗi (JSON parser "ăn" mất nội dung) → đã sửa.
- Kéo ghi chú bị lệch khi cuộn / có thanh phía trên; ghi chú người khác thêm vào cướp focus → đã sửa.
- Mỗi phím gõ ghi 1 lần vào DB → giờ gộp sau 200ms.
- Cột `TEXT` có thể tràn khi có nhiều emoji → giới hạn lại 15.000 ký tự.
- Thay `prompt()` / `alert()` bằng hộp thoại và thông báo đẹp.
- Bảo mật: `helmet`, kiểm tra màu hợp lệ, giới hạn tốc độ gửi, hạn mức file 100MB / tài khoản, bắt buộc `JWT_SECRET`, tự đăng xuất khi token hết hạn, CORS hỗ trợ ký tự `*`.

---

## 1. Chạy trên máy (local)

Cần Node.js 18+ và một database MySQL tương thích (dùng luôn TiDB Cloud ở mục 2, hoặc MySQL / XAMPP có sẵn trên máy).

```bash
# Terminal 1 - backend
cd backend
cp .env.example .env        # Windows: copy .env.example .env
# mở .env, điền DB_* và đổi JWT_SECRET (xem mục 2)
npm install
npm run dev                 # thấy "Server đang chạy tại cổng 4000"

# Terminal 2 - frontend
cd frontend
cp .env.example .env
npm install
npm run dev                 # mở http://localhost:5173
```

Dùng MySQL / XAMPP local: `DB_HOST=localhost`, `DB_PORT=3306`, `DB_SSL=false`, và tạo DB trước: `CREATE DATABASE cliprelay;`.

Muốn thử đồng bộ giữa 2 thiết bị: mở `http://<IP-máy-bạn>:5173` trên điện thoại cùng wifi, đồng thời thêm `http://<IP-máy-bạn>:5173` vào `CLIENT_ORIGIN` trong `backend/.env` và đặt `VITE_API_URL=http://<IP-máy-bạn>:4000` trong `frontend/.env`.

## 2. Tạo database trên TiDB Cloud
1. Vào <https://tidbcloud.com>, đăng ký, tạo cluster miễn phí (Starter), chọn region gần bạn (vd Singapore).
2. Mở cluster → **SQL Editor** (hoặc dùng client bất kỳ) → chạy: `CREATE DATABASE cliprelay;`
3. Bấm **Connect** → tạo / đặt mật khẩu → ghi lại: Host, Port (4000), User, Password.
   - **User phải có prefix**, dạng `xxxxxxxx.root`, không phải chỉ `root`.
4. Điền vào `backend/.env`:
   ```
   DB_HOST=gateway01.xxxx.prod.aws.tidbcloud.com
   DB_PORT=4000
   DB_USER=xxxxxxxx.root
   DB_PASSWORD=...
   DB_NAME=cliprelay
   DB_SSL=true
   JWT_SECRET=<chuỗi ngẫu nhiên dài, tạo bằng lệnh bên dưới>
   ```
   Tạo `JWT_SECRET`: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## 3. Đẩy code lên GitHub
```bash
cd clipboard-sync
git init
git add .
git commit -m "ClipRelay v2"
git branch -M main
git remote add origin https://github.com/<tên-bạn>/clipboard-sync.git
git push -u origin main
```
`.gitignore` đã loại `.env` và `node_modules`, **không bao giờ commit `.env`** vì có mật khẩu DB.

## 4. Deploy backend lên Render
Cách A (thủ công):
1. <https://render.com> → **New → Web Service** → chọn repo GitHub.
2. **Root Directory**: `backend` · **Build Command**: `npm install` · **Start Command**: `npm start` · **Instance Type**: Free.
3. Mục **Environment** thêm:

| Biến | Giá trị |
|---|---|
| `DB_HOST` `DB_USER` `DB_PASSWORD` | lấy từ TiDB |
| `DB_PORT` | `4000` |
| `DB_NAME` | `cliprelay` |
| `DB_SSL` | `true` |
| `JWT_SECRET` | chuỗi bí mật dài (khác với local) |
| `CLIENT_ORIGIN` | tạm để `http://localhost:5173`, **sau khi có URL Vercel thì đổi** |

4. Deploy xong có URL dạng `https://cliprelay-api.onrender.com`. Mở `.../api/health`, thấy `{"ok":true,"db":true}` là backend và DB đã thông.

Cách B (nhanh hơn): **New → Blueprint** → chọn repo, Render đọc file `render.yaml` và chỉ hỏi các giá trị DB.

> Gói Free của Render **ngủ sau 15 phút không ai dùng**, lần mở đầu tiên sẽ chờ khoảng 30-60 giây. Có thể dùng UptimeRobot (miễn phí) ping `/api/health` mỗi 5 phút để giữ máy thức.

## 5. Deploy frontend lên Vercel
1. <https://vercel.com> → **Add New → Project** → chọn repo.
2. **Root Directory**: `frontend` (Framework tự nhận Vite; Build `npm run build`, Output `dist`).
3. **Environment Variables**: `VITE_API_URL` = URL Render (không có `/` cuối).
4. Deploy. Ghi lại URL, ví dụ `https://cliprelay.vercel.app`.

## 6. Nối hai bên (bước hay bị quên)
Quay lại Render → Environment → sửa `CLIENT_ORIGIN` = URL Vercel (không có `/` cuối) → Render tự deploy lại.
Muốn cho cả bản preview của Vercel: `CLIENT_ORIGIN=https://cliprelay.vercel.app,https://cliprelay-*.vercel.app`.
Mỗi lần đổi `VITE_API_URL` trên Vercel phải **Redeploy** thì mới có hiệu lực.

## Lỗi thường gặp
| Triệu chứng | Cách xử lý |
|---|---|
| Đăng nhập báo "Không kết nối được máy chủ" | Render đang ngủ (đợi 30-60s thử lại) hoặc `VITE_API_URL` sai |
| Console có lỗi CORS | `CLIENT_ORIGIN` chưa khớp URL Vercel (sai http/https hoặc thừa dấu `/`) |
| Render log: `Access denied for user` | `DB_USER` thiếu prefix `xxxx.` của TiDB |
| Render log: `connect ... SSL` / `ECONNRESET` | Đặt `DB_SSL=true`, kiểm tra host và port 4000 |
| Server thoát ngay với "Thiếu JWT_SECRET" | Chưa đặt `JWT_SECRET` (≥ 16 ký tự) |
| Mất kết nối liên tục | Render Free đang ngủ / đang deploy lại; đợi hoặc dùng UptimeRobot |

## Cấu trúc
```
backend/   Express + Socket.io + MySQL (src/server.js, board.js, db.js, routes/)
frontend/  React + Vite (src/App.jsx, Stream.jsx, Board.jsx, styles.css)
render.yaml  Blueprint cho Render
```
