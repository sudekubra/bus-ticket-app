function normalizeDetail(detail) {
  if (Array.isArray(detail)) {
    return detail.map((item) => {
      if (typeof item === "string") return item;
      if (item?.msg) {
        const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : "";
        const label = field ? `${field}: ` : "";
        return `${label}${item.msg}`;
      }
      return JSON.stringify(item);
    }).join(" | ");
  }

  if (detail && typeof detail === "object") {
    if (detail.msg) return detail.msg;
    return JSON.stringify(detail);
  }

  return detail || "Islem basarisiz.";
}

export async function api(path, options = {}) {
  const token = localStorage.getItem("otobus_token") || "";
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(normalizeDetail(data.detail));
  }
  return data;
}

export function showMessage(text, isError = false) {
  const div = document.createElement("div");
  div.className = `message${isError ? " error" : ""}`;
  div.textContent = text;
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 3200);
}
