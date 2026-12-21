const storageKey = "securetoken.tab-session";
let session = null;
try { session = sessionStorage.getItem(storageKey); } catch {}

export function hasSession() { return Boolean(session); }

export function setSession(token) {
  session = token;
  try {
    if (token) sessionStorage.setItem(storageKey, token);
    else sessionStorage.removeItem(storageKey);
  } catch {}
}

export async function api(action, data = {}, signal) {
  const headers = { "Content-Type": "application/json" };
  const requestSession = session;
  if (requestSession) headers.Authorization = "Bearer " + requestSession;
  const response = await fetch("/api/" + action, {
    method: "POST", headers, body: JSON.stringify(data), signal,
  });
  const result = await response.json();
  if (response.status === 401 && requestSession && requestSession === session) window.dispatchEvent(new Event("session-expired"));
  if (!response.ok) throw new Error(result.error || "Không thể xử lý yêu cầu.");
  return result;
}
