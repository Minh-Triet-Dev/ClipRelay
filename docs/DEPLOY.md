# Hướng dẫn triển khai

Tài liệu này hướng dẫn đưa ClipRelay lên mạng bằng ba dịch vụ miễn phí:

| Thành phần | Dịch vụ |
|---|---|
| Database | [TiDB Cloud](https://tidbcloud.com) (gói Starter) |
| Backend | [Render](https://render.com) (gói Free) |
| Frontend | [Vercel](https://vercel.com) (gói Hobby) |

Thứ tự thực hiện: **TiDB → GitHub → Render → Vercel → nối hai bên**.

## Mục lục
1. [Tạo database trên TiDB Cloud](#1-tạo-database-trên-tidb-cloud)
2. [Đưa mã nguồn lên GitHub](#2-đưa-mã-nguồn-lên-github)
3. [Triển khai backend lên Render](#3-triển-khai-backend-lên-render)
4. [Triển khai frontend lên Vercel](#4-triển-khai-frontend-lên-vercel)
5. [Nối frontend với backend](#5-nối-frontend-với-backend)
6. [Cập nhật phiên bản mới](#6-cập-nhật-phiên-bản-mới)
7. [Xử lý lỗi thường gặp](#7-xử-lý-lỗi-thường-gặp)
8. [Giới hạn của các gói miễn phí](#8-giới-hạn-của-các-gói-miễn-phí)

## 1. Tạo database trên TiDB Cloud

1. Đăng ký tại <https://tidbcloud.com> và tạo cluster **Starter** (miễn phí), chọn khu vực gần bạn, ví dụ Singapore.
2. Mở cluster, vào **SQL Editor** và chạy:
   ```sql
   CREATE DATABASE cliprelay;
   ```
3. Bấm **Connect**, tạo mật khẩu và ghi lại bốn thông tin: **Host**, **Port** (thường là `4000`), **User**, **Password**.
   - User phải có tiền tố, dạng `xxxxxxxx.root`, không phải chỉ `root`.
   - Mật khẩu chỉ hiện một lần, hãy lưu lại ngay.
4. Điền vào `backend/.env` khi chạy trên máy:
   ```env
   DB_HOST=gateway01.xxxx.prod.aws.tidbcloud.com
   DB_PORT=4000
   DB_USER=xxxxxxxx.root
   DB_PASSWORD=<mật khẩu>
   DB_NAME=cliprelay
   DB_SSL=true
   JWT_SECRET=<chuỗi ngẫu nhiên dài>
   CLIENT_ORIGIN=http://localhost:5173
   ```
   Tạo `JWT_SECRET` bằng lệnh:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

Server tự tạo các bảng khi khởi động. Sau khi chạy lần đầu, bạn có thể kiểm tra bằng `USE cliprelay; SHOW TABLES;`.

> Nên dùng một database riêng cho máy bạn (ví dụ `clipdev`) và một database cho bản chạy thật (`cliprelay`), để dữ liệu thử nghiệm không lẫn vào dữ liệu thật.

## 2. Đưa mã nguồn lên GitHub

```bash
cd ClipRelay
git init
git add .
git commit -m "ClipRelay"
git branch -M main
git remote add origin https://github.com/<tên-bạn>/ClipRelay.git
git push -u origin main
```

File `.gitignore` đã loại `.env` và `node_modules`. **Không bao giờ đưa file `.env` lên GitHub** vì nó chứa mật khẩu database.

## 3. Triển khai backend lên Render

### Cách A: tạo thủ công
1. Vào Render, chọn **New → Web Service** và chọn repo GitHub của bạn.
2. Cấu hình:
   | Mục | Giá trị |
   |---|---|
   | Root Directory | `backend` |
   | Build Command | `npm install` |
   | Start Command | `npm start` |
   | Instance Type | Free |
3. Mục **Environment**, thêm các biến sau:

   | Biến | Giá trị |
   |---|---|
   | `DB_HOST`, `DB_USER`, `DB_PASSWORD` | Lấy từ TiDB |
   | `DB_PORT` | `4000` |
   | `DB_NAME` | `cliprelay` |
   | `DB_SSL` | `true` |
   | `JWT_SECRET` | Chuỗi bí mật dài, khác với bản chạy trên máy |
   | `CLIENT_ORIGIN` | Tạm để `http://localhost:5173`, đổi sau khi có địa chỉ Vercel |

4. Triển khai xong, bạn có địa chỉ dạng `https://xxx.onrender.com`. Mở `<địa chỉ>/api/health`, nếu thấy `{"ok":true,"db":true}` thì backend và database đã thông.

### Cách B: dùng Blueprint
Chọn **New → Blueprint**, chọn repo. Render đọc file `render.yaml` và chỉ hỏi các giá trị liên quan đến database.

> **Lưu ý về gói Free của Render:** dịch vụ ngủ sau 15 phút không có truy cập, lần mở đầu tiên sau đó cần khoảng 30–60 giây để khởi động lại. Có thể dùng một dịch vụ giám sát như UptimeRobot để gọi `/api/health` mỗi 5 phút nếu bạn muốn giữ máy chủ luôn thức.

## 4. Triển khai frontend lên Vercel

1. Vào Vercel, chọn **Add New → Project** và chọn repo.
2. Cấu hình:
   | Mục | Giá trị |
   |---|---|
   | Root Directory | `frontend` |
   | Framework Preset | Vite (tự nhận) |
   | Build Command | `npm run build` |
   | Output Directory | `dist` |
3. Mục **Environment Variables**, thêm:
   | Biến | Giá trị |
   |---|---|
   | `VITE_API_URL` | Địa chỉ Render, không có dấu `/` ở cuối |
4. Bấm **Deploy** và ghi lại địa chỉ web, ví dụ `https://cliprelay.vercel.app`.

## 5. Nối frontend với backend

Đây là bước hay bị bỏ sót. Quay lại Render, vào **Environment**, sửa `CLIENT_ORIGIN` thành địa chỉ Vercel (không có dấu `/` ở cuối). Render sẽ tự triển khai lại.

Nếu muốn cho phép cả các bản xem thử (preview) của Vercel, dùng ký tự `*`:
```
CLIENT_ORIGIN=https://cliprelay.vercel.app,https://cliprelay-*.vercel.app
```

Mỗi lần đổi `VITE_API_URL` trên Vercel, bạn phải **Redeploy** thì giá trị mới mới có hiệu lực.

## 6. Cập nhật phiên bản mới

Bạn không cần xoá hay tạo lại dịch vụ nào. Sau khi sửa code:

```bash
git add .
git commit -m "mô tả thay đổi"
git push
```

Cả Vercel và Render đã nối với GitHub nên tự triển khai lại. Muốn chỉ đưa một file lên thì thay `git add .` bằng tên file, ví dụ `git add frontend/src/App.jsx`.

| Thay đổi | Vercel | Render |
|---|---|---|
| Sửa code | Tự triển khai | Tự triển khai |
| Chỉ đổi biến môi trường | Phải bấm **Redeploy** | Tự triển khai lại |

Vì dữ liệu nằm trên TiDB, tài khoản, clip và phòng vẫn còn nguyên sau mỗi lần cập nhật. Khi có bảng hoặc cột mới, server tự nâng cấp cơ sở dữ liệu lúc khởi động.

Nếu một lần triển khai bị lỗi, bạn có thể quay lại bản cũ: trên Vercel chọn bản trước ở tab **Deployments**, trên Render chọn bản trước ở tab **Events** rồi **Rollback**.

## 7. Xử lý lỗi thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| Đăng nhập báo "Không kết nối được máy chủ" | Render đang ngủ (đợi 30–60 giây rồi thử lại) hoặc `VITE_API_URL` bị sai |
| Console trình duyệt báo lỗi CORS | `CLIENT_ORIGIN` chưa khớp địa chỉ Vercel (sai `http`/`https` hoặc thừa dấu `/`) |
| Log Render: `Access denied for user` | `DB_USER` thiếu tiền tố `xxxx.` của TiDB |
| Log Render: lỗi SSL hoặc `ECONNRESET` | Đặt `DB_SSL=true`, kiểm tra lại host và port `4000` |
| Server thoát ngay, báo thiếu `JWT_SECRET` | Chưa đặt `JWT_SECRET` hoặc ngắn hơn 16 ký tự |
| Mất kết nối liên tục | Render Free đang ngủ hoặc đang triển khai lại, đợi một lúc |
| Sửa biến `VITE_API_URL` mà web không đổi | Cần **Redeploy** trên Vercel |
| Push báo `no upstream branch` | Chạy `git push -u origin main` một lần |

## 8. Giới hạn của các gói miễn phí

Theo tài liệu của TiDB Cloud, mỗi cluster Starter miễn phí có hạn mức hằng tháng gồm **5 GiB** lưu trữ dạng hàng và **50 triệu Request Units**. Khi vượt hạn mức, các kết nối có thể bị chậm hoặc bị từ chối cho đến khi sang tháng mới hoặc bạn đặt giới hạn chi tiêu. Xem mục **Capacity used this month** ở trang Overview của cluster để theo dõi mức dùng thực tế.

Số liệu của các gói miễn phí có thể thay đổi theo thời gian, hãy kiểm tra lại trên trang giá của từng dịch vụ.
