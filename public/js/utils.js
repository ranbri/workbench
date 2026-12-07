const STATUS_META = {
  planning: { label: "Planning", gauge: "gauge-planning" },
  active: { label: "Active", gauge: "gauge-active" },
  done: { label: "Done", gauge: "gauge-done" },
  archived: { label: "Archived", gauge: "gauge-archived" },
};

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function timeAgo(iso) {
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

function statusMeta(status) {
  return STATUS_META[status] || STATUS_META.planning;
}

async function apiGet(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await safeJson(res))?.error || `Request failed (${res.status})`);
  return res.json();
}

async function apiSend(url, method, body, headers) {
  const res = await fetch(url, { method, body, headers });
  if (!res.ok) throw new Error((await safeJson(res))?.error || `Request failed (${res.status})`);
  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? res.json() : null;
}

async function apiSendJson(url, method, data) {
  return apiSend(url, method, JSON.stringify(data), { "Content-Type": "application/json" });
}

async function safeJson(res) {
  try { return await res.json(); } catch { return null; }
}

function qs(sel, root = document) { return root.querySelector(sel); }
function qsa(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
