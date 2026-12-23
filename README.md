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

## Chạy bản báo cáo với Gmail và blockchain cục bộ

Sau khi cài thư viện trong `blockchain` và `frontend` và điền `.securetoken/config.env`, mở PowerShell tại thư mục gốc và chạy `npm start`. Lệnh này kiểm tra cổng, biên dịch hợp đồng, mở dữ liệu blockchain rồi chạy web ở `http://localhost:5173`. Ctrl+C dừng cả hai dịch vụ.

Chạy `npm run doctor` ở cửa sổ thứ hai để kiểm tra SQLite, RPC, hợp đồng, khóa ký, web và cấu hình Gmail. Nếu cần kiểm tra cả kết nối và xác thực SMTP với Google, dùng `npm run doctor -- --smtp`. Bước SMTP không gửi email. Khi web và node đang tắt, các mục kiểm tra kết nối sẽ báo lỗi. Để chạy trên một bộ dữ liệu khác, đặt `$env:SECURETOKEN_DATA_DIR` thành đường dẫn tuyệt đối của thư mục đó trước khi chạy các lệnh.

Ứng dụng dùng Node.js 24. Mạng cục bộ có chain ID 31337 và lưu các block trong `.securetoken/chain`. Lệnh `npm run node` triển khai hợp đồng khi tạo mạng lần đầu và mở lại cùng hợp đồng ở những lần sau. Hardhat dùng cho biên dịch và kiểm thử.

**Khi chuyển từ bản cũ:** lần đầu dùng node lưu đĩa sẽ tạo mạng mới với cùng danh sách địa chỉ ví thử nghiệm. Tài khoản Gmail trong SQLite vẫn gắn với các địa chỉ đó. Số dư, vai trò và giao dịch chỉ có trên node Hardhat chạy trong RAM trước đây thuộc mạng cũ. Nếu node cũ vẫn đang chạy và bạn cần lịch sử cho báo cáo, hãy lưu lại bằng chứng giao dịch trước khi dừng.

### Truy cập bản demo qua Internet và dùng Google OAuth

1. Tạo tài khoản ngrok miễn phí rồi chép [authtoken](https://dashboard.ngrok.com/get-started/your-authtoken) vào dòng `NGROK_AUTHTOKEN=` trong `.securetoken/config.env`.
2. Giữ `npm run node` đang chạy. Trong `frontend`, chạy `npm ci` khi mới cài dự án, sau đó chạy `npm run public`. Lệnh này build giao diện, chạy API trên loopback và mở HTTPS qua ngrok.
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
cd frontend
npm ci
npm test
npm run dev
```

Mở [SecureToken](http://localhost:5173). Nếu đã cài thư viện và biên dịch hợp đồng thì có thể bỏ qua `npm ci` và `npm test`. Kiểm thử tích hợp dùng hộp thư giả lập và mạng tạm, không gửi email thật. Có thể chạy `npm run build` rồi `npm run preview` trong `frontend` để xem bản build có API.

### 3. Kiểm tra đăng ký, đăng nhập và chuyển token

1. Chọn **Tạo tài khoản mới** rồi nhập Gmail, tên hiển thị, tên đăng nhập và mật khẩu riêng. Chỉ cấp ví từ số 4 trở đi sau khi OTP chính xác. Tài khoản cũ chỉ lưu trong trình duyệt cần đăng ký lại. Hệ thống không nhập lại mật khẩu hoặc gán ví dựa vào dữ liệu trình duyệt.
2. Đăng nhập bằng Gmail hoặc tên đăng nhập, mật khẩu và OTP. Ví được cấp quyền quản trị hoặc đang chờ nhận quyền Owner cần thêm mã từ Gmail quản trị sau khi xác minh Gmail cá nhân. Nếu được cấp quyền trong phiên thường, hãy đăng nhập lại để xác nhận. F5 sẽ khôi phục phiên trong cùng tab với thời hạn ban đầu là 30 phút. Khởi động lại API sẽ yêu cầu đăng nhập lại.
3. Dùng tài khoản admin mở **User Wallet**. Chọn người nhận, nhập số SEC và bấm **Nhận OTP chuyển SEC**. Đối chiếu ví nguồn, ví nhận và số lượng trên email trước khi xác nhận. Thao tác chuyển theo hạn mức cũng yêu cầu OTP của tài khoản đang thao tác, đồng thời hợp đồng kiểm tra hạn mức.
4. Mỗi mã có 6 chữ số, dùng một lần trong 5 phút và tối đa 5 lần thử. Mã mới thay mã cũ khi gửi lại. Thời gian chờ gửi lại là 60 giây theo loại yêu cầu. Mỗi hộp thư nhận tối đa 12 yêu cầu mỗi giờ. Nếu gửi thư thất bại, hệ thống không cấp phiên hoặc ký lệnh chuyển.

### Trang Quản trị ví

Đăng nhập bằng tài khoản có quyền quản trị và xác nhận OTP, sau đó chọn **Quản trị ví**. Bảng sức chứa phân biệt ví hệ thống, ví đã cấp, ví còn cấp được và ví dành riêng. Khi còn tối đa hai ví, trang hiển thị cảnh báo. Ví chưa cấp đang bị đóng băng, có quyền quản trị hoặc đang chờ nhận Owner được xếp vào nhóm dành riêng. Hệ thống kiểm tra lại điều kiện cấp ví khi người dùng xác nhận OTP.

Tìm theo tên, tên đăng nhập hoặc địa chỉ, chọn ví để xem số dư, vai trò, hoạt động và thông tin đóng băng. Nút trên giao dịch mở biên nhận blockchain. Phần **Nhật ký thao tác quản trị** lưu thời điểm, tài khoản, ví liên quan, kết quả và mã giao dịch nếu có của các lệnh gửi qua ứng dụng kể từ phiên bản có nhật ký. Nhật ký được sao lưu cùng SQLite. Các sự kiện cũ và thao tác gửi trực tiếp lên hợp đồng vẫn có thể tra qua lịch sử on-chain trong Dashboard.

### Tra cứu khi mất kết nối trong lúc chuyển SEC

Từ **User Wallet → Xem và lọc lịch sử ví** hoặc tab **Lịch sử giao dịch**, bạn có thể kết hợp khoảng ngày, loại, trạng thái và tìm theo ví, tên, mã yêu cầu hoặc mã giao dịch. Bộ lọc ngày bao gồm cả hai ngày theo giờ địa phương. Với một yêu cầu chuyển, bảng dùng thời điểm tạo yêu cầu; với sự kiện chỉ có trên blockchain, bảng dùng thời điểm ghi block. Chọn một dòng để xem số lượng đầy đủ, địa chỉ, trạng thái và biên nhận khi có. Yêu cầu OTP thuộc về ví đã tạo, kể cả khi admin xem các sự kiện đã công khai trên toàn mạng.

Mỗi lần yêu cầu OTP chuyển SEC được gắn với một mã yêu cầu trong SQLite. Mã này xuất hiện trong email OTP và hộp xác nhận. Sau khi nhập OTP, nếu cửa sổ báo mất kết nối, bấm **Tra kết quả yêu cầu này**. Nếu đã đóng tab, đăng nhập lại vào cùng ví, mở **User Wallet → Yêu cầu chuyển SEC của bạn**. Bạn có thể xem 10 yêu cầu gần nhất hoặc nhập mã từ email để tìm yêu cầu cũ hơn.

Khi hiện **Chờ OTP**, bạn có thể nhập lại mã trong phiên đã yêu cầu nếu còn hạn. Khi hiện **Đang đối chiếu với blockchain**, hệ thống chỉ kiểm tra giao dịch đã gửi. Chỉ biên nhận thành công mới cho kết quả **Đã chuyển SEC**. Nhấn xác nhận lại cùng mã yêu cầu sẽ trả về tiến trình hoặc kết quả cũ. Quy tắc này áp dụng cho cả chuyển từ ví của mình và chuyển theo hạn mức. Giao dịch trước phiên bản này vẫn xem được trong lịch sử blockchain.

### Sao lưu và phục hồi dữ liệu

Nếu quên mật khẩu tài khoản tự đăng ký, chọn **Quên mật khẩu?**, nhập Gmail và mật khẩu mới, rồi xác nhận OTP. Các phiên của tài khoản đó sẽ hết hiệu lực sau khi đổi. Tài khoản Google tiếp tục dùng nút Google. Mật khẩu admin và các tài khoản mẫu được quản lý trong `.securetoken/config.env`.

1. Dừng web, node và chế độ public bằng Ctrl+C, đợi các tiến trình trở về dấu nhắc. Trong thư mục gốc, chạy `npm run backup`. Lệnh tạo bản sao trong `.securetoken-backups`, in đường dẫn, ghi phiên bản ứng dụng, Git commit và SHA-256 cho từng tệp. Bạn cũng có thể chỉ định một thư mục đích mới bằng `npm run backup -- "D:\SecureToken-private\snapshot-01"`.
2. Giữ bản sao ở nơi riêng có bảo vệ. Bản sao chứa dữ liệu blockchain, SQLite, khóa ký và cấu hình Gmail dưới dạng có thể đọc được. Nếu cấu hình bằng biến môi trường thay vì tệp, cần thiết lập lại các biến trên máy đích. Chạy `npm run backup:verify -- "D:\SecureToken-private\snapshot-01"` để kiểm tra bản sao sau khi di chuyển.
3. Phục hồi vào thư mục **chưa tồn tại**. Ví dụ PowerShell sau dùng một bản sao và đường dẫn đích riêng:

```powershell
npm run restore -- "D:\SecureToken-private\snapshot-01" "D:\SecureToken-private\recovered"
$env:SECURETOKEN_DATA_DIR = "D:\SecureToken-private\recovered"
npm start
```

4. Mở lại ví, đối chiếu số dư, một mã giao dịch và ghi chú quản trị. Ở cửa sổ PowerShell thứ hai, đặt cùng `SECURETOKEN_DATA_DIR` trước khi chạy `npm run doctor`. Để quay về bộ dữ liệu mặc định, dừng hệ thống, chạy `Remove-Item Env:SECURETOKEN_DATA_DIR` trong cửa sổ đã đặt biến rồi chạy lại `npm start`. Trên máy khác, dùng Node.js 24, cùng Git commit với bản sao và cài thư viện trong cả hai thư mục.

Chạy `npm run test:recovery` từ thư mục gốc để thử toàn bộ chu trình bằng dữ liệu mẫu, từ đăng ký, OTP, chuyển SEC, đóng băng, sao lưu đến đăng nhập lại sau phục hồi. Tên liên hệ lưu trong trình duyệt thuộc hồ sơ trình duyệt của người dùng.

Chọn vị trí dữ liệu và bản sao nằm ngoài thư mục `frontend`. Khi chỉ mục blockchain của mạng đã triển khai bị thiếu, lệnh chạy node và lệnh sao lưu sẽ dừng để bạn phục hồi từ bản sao còn nguyên vẹn. Lệnh `npm run doctor` kiểm tra cả các bảng tài khoản, yêu cầu chuyển SEC và khối đầu tiên của mạng qua API mà giao diện sử dụng.

Ghi chú đóng băng mới lưu trong SQLite theo mã giao dịch và chỉ hiển thị cho quản trị viên có quyền. Tên liên hệ tùy chỉnh lưu riêng theo ví trong trình duyệt. Danh bạ và ghi chú dùng chung của bản cũ vẫn nằm trong trình duyệt cũ và cần nhập lại nếu muốn sử dụng.

### Phạm vi bảo vệ

- Hợp đồng mới yêu cầu chữ ký của máy chủ trên đúng mạng, địa chỉ hợp đồng, ví thao tác, ví nguồn, ví đích, số lượng, nonce và hạn dùng. OTP và Gmail không xuất hiện trên blockchain. Các lệnh ERC-20 `transfer` và `transferFrom` thông thường sẽ báo `OTP required`. Ví và ứng dụng bên ngoài cần tích hợp `transferWithOtp`.
- Hợp đồng đã triển khai trước đây không tự cập nhật. Hãy giữ khóa ký và dữ liệu mạng trong cùng bộ sao lưu. Khi mất khóa ký, hợp đồng này không thể xác nhận lệnh chuyển mới.
- Đây là mô hình thử nghiệm cục bộ dùng ví mở khóa của Hardhat. Xác minh Gmail bảo vệ đăng nhập và các API quản trị. Người có quyền truy cập trực tiếp RPC hoặc khóa ví quản trị vẫn có thể gọi các hàm quản trị của hợp đồng. Không công khai cổng RPC hoặc dùng ví thử nghiệm cho tài sản thật.
