# SecureToken (SEC) — Hệ thống phát hành & quản lý ERC-20 Token có chức năng Đóng băng tài khoản

Dự án xây dựng Smart Contract **ERC-20 Freezable + Pausable** bằng **Solidity ^0.8.20** (OpenZeppelin v5) kết hợp **Web Dashboard** (**ReactJS + TailwindCSS + Ethers.js v6 + Node.js**).

## Tính năng chính

### 1. Smart Contract (`blockchain/contracts/SecureToken.sol`)
- **Token dựa trên ERC-20** `Secure Token` (`SEC`), nguồn cung khởi tạo `1,000,000 SEC`, giới hạn tối đa **`MAX_SUPPLY = 10,000,000 SEC`**. Hỗ trợ `approve`, `mint`, `burn` và `transferWithOtp` cho cả hai kiểu chuyển.
- **Quản trị an toàn (`Ownable2Step` + `AccessControl` Multi-Admin)**:
  - Chuyển quyền Owner 2 bước (`transferOwnership` → `acceptOwnership`) tránh mất quyền do nhập nhầm ví.
  - Phân quyền chi tiết theo vai trò: `MINTER_ROLE`, `FREEZER_ROLE`, `PAUSER_ROLE` giúp không phụ thuộc vào 1 ví duy nhất.
- **Account Freeze / Unfreeze (Mã lý do 1–4 + Event-driven)**:
  - Đóng băng tài khoản bằng **Mã lý do chuẩn hóa (`Code 1–4`)**: `1: Suspicious Activity`, `2: Account Compromised`, `3: Security Investigation`, `4: Other` (không lưu dữ liệu nhạy cảm công khai on-chain).
  - Không lưu mảng địa chỉ đóng băng tăng vô hạn trên Smart Contract; danh sách ví đóng băng được tổng hợp từ Event `AccountFrozen` / `AccountUnfrozen` kết hợp kiểm tra `isFrozen()`.
  - Kiểm soát chặt `approve()`, `transferFrom()` và `_update()`: chặn ví đóng băng gửi, nhận, burn, cấp quyền hoặc sử dụng allowance.
- **Emergency Pause (`Pausable`) & On-chain Admin Activity Log**: Phát đầy đủ sự kiện (`AccountFrozen`, `AccountUnfrozen`, `TokensMinted`, `AdminAction`, `Paused`, `Unpaused`).

### 2. Web Dashboard (`frontend/`)
- **Danh bạ Tên User tìm kiếm được (`AddressBookInput`)**: Khi điền địa chỉ người nhận, Spender, ví Mint, ví Freeze hoặc cấp quyền, người dùng có thể gõ **tên User** (VD: `User A`, `Admin`, hoặc tên tùy chỉnh tự lưu) hoặc địa chỉ `0x...` để tìm kiếm và chọn nhanh.
- **Blockchain Explorer tích hợp (`TxExplorerModal`)**: Bấm vào bất kỳ `Tx Hash` nào để xem chi tiết Transaction Hash, trạng thái, Block Number, Gas Used, tên User gửi/nhận và mở trực tiếp trên Sepolia Etherscan nếu deploy Testnet.
- **Trang 1 — Dashboard Admin**: KPI, **Token Analytics** (tiến độ `MAX_SUPPLY`, tỷ lệ Active/Frozen, khối lượng giao dịch, biểu đồ 10 giao dịch gần nhất, Top Holders), Mint, Emergency Pause, **Phân quyền Multi-Admin (RBAC)** và **Chuyển quyền Owner 2 bước (`Ownable2Step`)**.
- **Trang 2 — Quản lý Đóng băng**: Tìm theo tên User/địa chỉ, chọn Mã lý do `1–4` + ghi chú nội bộ off-chain, Unfreeze, danh sách ví đóng băng (Event-driven) và lịch sử Freeze/Unfreeze.
- **Trang 3 — User Wallet**: Đăng nhập qua Gmail và mật khẩu, số dư & Total Supply, kiểm tra trạng thái ví, cảnh báo **Wallet Frozen / Restricted**, Chuyển Token, Allowance, Burn và Lịch sử cá nhân.
- **Trang 4 — Lịch sử giao dịch (`TransactionHistory`)**: Tìm kiếm theo tên User, địa chỉ hoặc Tx Hash, lọc theo loại giao dịch và xem trực tiếp trên Explorer.

---

## Chạy thử với Gmail và Hardhat

### Truy cập bản demo qua Internet và dùng Google OAuth

1. Tạo tài khoản ngrok miễn phí rồi chép [authtoken](https://dashboard.ngrok.com/get-started/your-authtoken) vào dòng `NGROK_AUTHTOKEN=` trong `.securetoken/config.env`.
2. Giữ Hardhat node đang chạy và dùng hợp đồng đã deploy trên node đó. Trong `frontend`, chạy `npm ci` khi mới cài dự án, sau đó chạy `npm run public`. Lệnh này build giao diện, chạy API trên loopback và mở HTTPS qua ngrok.
3. Sao chép nguyên địa chỉ HTTPS in sau `Authorized JavaScript origins` vào mục cùng tên của OAuth client loại **Web application** trong Google Cloud. Để trống **Authorized redirect URIs** cho luồng popup này. Lưu Client ID vào `GOOGLE_CLIENT_ID=` trong tệp cấu hình riêng.
4. Dừng lệnh public bằng Ctrl+C rồi chạy lại để nạp Client ID. Gửi link HTTPS cho người dùng. Máy chạy dự án cần tiếp tục bật, có Internet, giữ tiến trình public và node blockchain hoạt động. Chỉ dùng dữ liệu và token thử nghiệm với ví Hardhat.

Dùng Node.js 24 và npm. API chạy cùng Vite trên máy cục bộ. Chỉ phục vụ thư mục `dist` sẽ thiếu API xác thực.

### 1. Cấu hình Gmail

Trong thư mục gốc, dùng tệp `.securetoken/config.env`. Nếu chưa có, tạo thư mục `.securetoken` và sao chép `config.env.example` vào đó với tên `config.env`.

- `ADMIN_EMAIL` là Gmail nhận mã xác nhận quyền quản trị. `GMAIL_USER` là hộp thư gửi mã, mặc định dùng `ADMIN_EMAIL`.
- `GMAIL_APP_PASSWORD` là [mật khẩu ứng dụng của Google](https://support.google.com/accounts/answer/185833?hl=vi) cho hộp thư gửi. Bật xác minh 2 bước của Google rồi [tạo mật khẩu ứng dụng](https://myaccount.google.com/apppasswords). Không dùng mật khẩu đăng nhập Gmail.
- `ADMIN_PASSWORD` là mật khẩu riêng của tài khoản admin trên SecureToken, tối thiểu 8 ký tự. Đăng nhập bằng `admin` hoặc địa chỉ trong `ADMIN_EMAIL`.
- Nếu dùng các ví thử nghiệm số 1–3, đặt `USER_A_EMAIL` và `USER_A_PASSWORD` cho `usera`, tương tự cho B và C. Mỗi tài khoản dùng một Gmail riêng. Để trống sẽ vô hiệu hóa đăng nhập tài khoản mẫu đó.

Giữ kín thư mục `.securetoken`. Thư mục này chứa cấu hình, khóa ký `authority.key` do script deploy tạo và dữ liệu tài khoản `accounts.sqlite`. Khởi động lại web sau khi sửa cấu hình hoặc deploy. Không đưa bí mật vào biến `VITE_*`.

### 2. Chạy node và triển khai hợp đồng

Để bật nút Google trong phần tạo tài khoản và đăng nhập, tạo OAuth Client ID loại **Web application** trong [Google Auth Platform](https://console.cloud.google.com/auth/clients). Thêm `http://localhost` và `http://localhost:5173` vào **Authorized JavaScript origins**. Điền Client ID vào `GOOGLE_CLIENT_ID=` trong `.securetoken/config.env` rồi khởi động lại frontend. Mặc định Vite dùng cổng 5173 và báo lỗi nếu cổng đó đang bận. [Hướng dẫn thiết lập của Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

Nếu dùng hai OAuth client, điền ID của Web client đã đăng ký cho localhost vào `GOOGLE_LOCAL_CLIENT_ID` trong cùng tệp rồi khởi động lại Vite. Bản public tiếp tục dùng `GOOGLE_CLIENT_ID`. Khi Google báo `origin_mismatch`, mở chi tiết lỗi trong popup và đối chiếu `origin` với danh sách **Authorized JavaScript origins** trên đúng client đang được API `POST /api/google-config` trả về.

Ở lần đầu, chọn **Tạo tài khoản mới**, chọn Gmail qua nút Google rồi nhập OTP được gửi về Gmail đó. Ứng dụng lấy tên hiển thị từ hồ sơ Google và cấp ví. Những lần sau, chọn Google ở tab **Đăng nhập** để vào lại cùng ví. Các tài khoản đã đăng ký bằng mật khẩu tiếp tục dùng cách đăng nhập ban đầu.

Ở cửa sổ thứ nhất, từ thư mục gốc chạy

```powershell
cd blockchain
npm ci
npm test
npm run node
```

Ở cửa sổ thứ hai, từ thư mục gốc chạy

```powershell
cd blockchain
npm run deploy:local
cd ../frontend
npm ci
npm test
npm run dev
```

Mở [SecureToken](http://localhost:5173). Nếu đã cài thư viện và biên dịch hợp đồng thì có thể bỏ qua `npm ci` và `npm test`. Kiểm thử tích hợp dùng hộp thư giả lập và mạng tạm, không gửi email thật. Có thể chạy `npm run build` rồi `npm run preview` trong `frontend` để xem bản build có API.

### 3. Kiểm tra đăng ký, đăng nhập và chuyển token

1. Chọn **Tạo tài khoản mới** rồi nhập Gmail, tên hiển thị, tên đăng nhập và mật khẩu riêng. Chỉ cấp ví từ số 4 trở đi sau khi OTP chính xác. Tài khoản cũ chỉ lưu trong trình duyệt cần đăng ký lại. Hệ thống không nhập lại mật khẩu hoặc gán ví dựa vào dữ liệu trình duyệt.
2. Đăng nhập bằng Gmail hoặc tên đăng nhập, mật khẩu và OTP. Ví được cấp quyền quản trị hoặc đang chờ nhận quyền Owner cần thêm mã từ Gmail quản trị sau khi xác minh Gmail cá nhân. Nếu được cấp quyền trong phiên thường, hãy đăng nhập lại để xác nhận. Phiên kéo dài 30 phút, kết thúc ở trình duyệt khi tải lại trang.
3. Dùng tài khoản admin mở **User Wallet**. Chọn người nhận, nhập số SEC và bấm **Nhận OTP chuyển SEC**. Đối chiếu ví nguồn, ví nhận và số lượng trên email trước khi xác nhận. Thao tác chuyển theo hạn mức cũng yêu cầu OTP của tài khoản đang thao tác, đồng thời hợp đồng kiểm tra hạn mức.
4. Mỗi mã có 6 chữ số, dùng một lần trong 5 phút và tối đa 5 lần thử. Mã mới thay mã cũ khi gửi lại. Thời gian chờ gửi lại là 60 giây theo loại yêu cầu. Mỗi hộp thư nhận tối đa 12 yêu cầu mỗi giờ. Nếu gửi thư thất bại, hệ thống không cấp phiên hoặc ký lệnh chuyển.

### Phạm vi bảo vệ

- Hợp đồng mới yêu cầu chữ ký của máy chủ trên đúng mạng, địa chỉ hợp đồng, ví thao tác, ví nguồn, ví đích, số lượng, nonce và hạn dùng. OTP và Gmail không xuất hiện trên blockchain. Các lệnh ERC-20 `transfer` và `transferFrom` thông thường sẽ báo `OTP required`. Ví và ứng dụng bên ngoài cần tích hợp `transferWithOtp`.
- Hợp đồng đã triển khai trước đây không tự cập nhật. `deploy:local` tạo hợp đồng mới với nguồn cung ban đầu, không chuyển số dư, hạn mức hay vai trò từ bản cũ. Khi mất khóa ký, hợp đồng này không thể xác nhận lệnh chuyển mới.
- Đây là mô hình thử nghiệm cục bộ dùng ví mở khóa của Hardhat. Xác minh Gmail bảo vệ đăng nhập và các API quản trị. Người có quyền truy cập trực tiếp RPC hoặc khóa ví quản trị vẫn có thể gọi các hàm quản trị của hợp đồng. Không công khai cổng RPC hoặc dùng ví thử nghiệm cho tài sản thật.
