import { ethers } from "ethers";

export const FREEZE_REASON_OPTIONS = [
  { code: 1, label: "Suspicious Activity", vi: "Hoạt động đáng ngờ" },
  { code: 2, label: "Account Compromised", vi: "Tài khoản có dấu hiệu bị xâm nhập" },
  { code: 3, label: "Security Investigation", vi: "Đang điều tra sự cố bảo mật" },
  { code: 4, label: "Other", vi: "Lý do khác" },
];

export function shortenAddress(address, start = 6, end = 4) {
  if (!address) return "";
  if (address === ethers.ZeroAddress) return "0x0000...0000 (Burn/Mint)";
  return `${address.slice(0, start)}...${address.slice(-end)}`;
}

export function formatToken(value, decimals = 18, maxFractionDigits = 4) {
  if (value === null || value === undefined) return "0";
  try {
    const formatted = ethers.formatUnits(value, decimals);
    const rounded = new Intl.NumberFormat("en-US", { maximumFractionDigits: maxFractionDigits }).format(formatted);
    if (rounded === "0" && BigInt(value) > 0n) {
      return maxFractionDigits ? "< 0." + "0".repeat(maxFractionDigits - 1) + "1" : "< 1";
    }
    return rounded;
  } catch {
    return "—";
  }
}

export function formatTimestamp(unixSeconds) {
  if (!unixSeconds) return "—";
  const date = new Date(Number(unixSeconds) * 1000);
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function parseWeb3Error(error) {
  if (!error) return "Đã xảy ra lỗi không xác định.";

  if (error.code === "ACTION_REJECTED" || error.code === 4001) {
    return "Bạn đã hủy xác nhận giao dịch.";
  }

  const raw =
    error.reason ||
    error?.info?.error?.message ||
    error?.data?.message ||
    error.shortMessage ||
    error.message ||
    "";

  const mapping = [
    ["Sender account is frozen", "Giao dịch bị chặn bởi Smart Contract: Ví gửi đang bị ĐÓNG BĂNG!"],
    ["Recipient account is frozen", "Giao dịch bị chặn bởi Smart Contract: Ví nhận đang bị ĐÓNG BĂNG!"],
    ["Spender account is frozen", "Giao dịch bị chặn: Ví được ủy quyền (spender) đang bị ĐÓNG BĂNG!"],
    ["Account is frozen", "Tài khoản của bạn đang bị ĐÓNG BĂNG nên không thể thực hiện thao tác này."],
    ["Token transfers are paused", "Hệ thống đang ở chế độ TẠM DỪNG KHẨN CẤP (Emergency Pause)."],
    ["Account is already frozen", "Địa chỉ ví này hiện đã bị đóng băng từ trước."],
    ["Account is not frozen", "Địa chỉ ví này hiện không ở trạng thái đóng băng."],
    ["Cannot freeze owner account", "Không thể tự đóng băng tài khoản Admin (Owner)."],
    ["Invalid address", "Địa chỉ ví không hợp lệ."],
    ["Cannot mint to zero address", "Không thể phát hành token tới địa chỉ 0x0."],
    ["Amount must be greater than 0", "Số lượng token phải lớn hơn 0."],
    ["OwnableUnauthorizedAccount", "Từ chối truy cập: Chỉ tài khoản Owner mới có quyền thực hiện!"],
    ["Access denied: missing required admin role", "Từ chối truy cập: Ví của bạn không có quyền Admin tương ứng cho thao tác này!"],
    ["Exceeds max supply", "Không thể phát hành vượt quá tổng cung tối đa (MAX_SUPPLY = 10,000,000 SEC)!"],
    ["Invalid freeze reason code", "Mã lý do đóng băng không hợp lệ (chỉ chấp nhận mã 1–4)."],
    ["ERC20InsufficientBalance", "Số dư SEC Token không đủ để thực hiện giao dịch."],
    ["ERC20InsufficientAllowance", "Hạn mức ủy quyền (Allowance) không đủ."],
    ["EnforcedPause", "Hệ thống đang ở trạng thái tạm dừng (Paused)."],
    ["ExpectedPause", "Hệ thống hiện không ở trạng thái tạm dừng."],
  ];

  for (const [key, viMsg] of mapping) {
    if (raw.includes(key)) {
      return viMsg;
    }
  }

  return raw.length > 180 ? `${raw.slice(0, 180)}...` : raw || "Giao dịch thất bại.";
}
