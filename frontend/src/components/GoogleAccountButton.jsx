import React, { useEffect, useRef, useState } from "react";
import { api } from "../utils/api";

let sdkPromise;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve(window.google.accounts.id);
      script.onerror = () => {
        sdkPromise = undefined;
        script.remove();
        reject(new Error("Không tải được nút Google. Hãy kiểm tra kết nối rồi tải lại trang."));
      };
      document.head.appendChild(script);
    });
  }
  return sdkPromise;
}

export function GoogleAccountButton({ register, busy, onCredential }) {
  const host = useRef(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    const element = host.current;
    async function render() {
      const { clientId } = await api("google-config");
      if (!active) return;
      if (!clientId) {
        setMessage("Đăng nhập bằng Google chưa được bật. Quản trị viên cần điền GOOGLE_CLIENT_ID trong .securetoken/config.env.");
        return;
      }
      const google = await loadGoogle();
      if (!active) return;
      setMessage("");
      google.initialize({ client_id: clientId, auto_select: false, ux_mode: "popup",
        callback: ({ credential }) => { if (active) callback.current(credential); } });
      google.renderButton(element, { type: "standard", text: register ? "signup_with" : "signin_with",
        size: "large", shape: "pill", locale: "vi" });
    }
    render().catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; element.replaceChildren(); };
  }, [register]);
  return (
    <div className="space-y-2 border-b border-slate-800 pb-5">
      <div ref={host} hidden={busy} />
      {busy && <p role="status" className="text-xs text-sky-300">Đang xử lý yêu cầu…</p>}
      {message && <p role="status" className="text-xs text-slate-400">{message}</p>}
      {register && !message && <p className="text-xs text-slate-400">Chọn Gmail để lấy tên và địa chỉ email, sau đó xác nhận OTP để nhận ví.</p>}
    </div>
  );
}
