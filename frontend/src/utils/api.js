let session;

export function setSession(token) {
  session = token;
}

export async function api(action, data = {}) {
  const headers = { "Content-Type": "application/json" };
  if (session) headers.Authorization = "Bearer " + session;
  const response = await fetch("/api/" + action, {
    method: "POST", headers, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (response.status === 401) window.dispatchEvent(new Event("session-expired"));
  if (!response.ok) throw new Error(result.error || "Không thể xử lý yêu cầu.");
  return result;
}
