const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "parts.json");

function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, "[]", "utf8");
}

function load() {
  ensureFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error("Failed to read parts.json, starting from an empty inventory:", err.message);
    return [];
  }
}

function save(parts) {
  ensureFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(parts, null, 2), "utf8");
}

function getAll() {
  return load();
}

function getById(id) {
  return load().find((p) => p.id === id) || null;
}

// Inserts a new part, or returns the existing one with the same name
// (case-insensitive) untouched — marking something "used" twice should
// confirm it's known, not create a duplicate inventory row.
function upsertByName({ name, notes, link }) {
  const parts = load();
  const needle = String(name || "").trim().toLowerCase();
  const existing = parts.find((p) => p.name.trim().toLowerCase() === needle);
  if (existing) return existing;

  const part = {
    id: `part-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
    name: String(name || "").trim(),
    notes: notes || "",
    link: link || "",
    image: null,
    pinout: null,
    createdAt: new Date().toISOString(),
  };
  parts.unshift(part);
  save(parts);
  return part;
}

function setImage(id, image) {
  const parts = load();
  const part = parts.find((p) => p.id === id);
  if (!part) return null;
  part.image = image;
  save(parts);
  return part;
}

function setPinout(id, pinout) {
  const parts = load();
  const part = parts.find((p) => p.id === id);
  if (!part) return null;
  part.pinout = pinout;
  save(parts);
  return part;
}

// Edits an existing part's name/notes/link — the fields upsertByName only
// ever sets once, on creation, and silently ignores on any later match.
function update(id, { name, notes, link }) {
  const parts = load();
  const part = parts.find((p) => p.id === id);
  if (!part) return null;
  if (typeof name === "string" && name.trim()) part.name = name.trim();
  if (typeof notes === "string") part.notes = notes;
  if (typeof link === "string") part.link = link;
  save(parts);
  return part;
}

function remove(id) {
  const parts = load();
  const idx = parts.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  parts.splice(idx, 1);
  save(parts);
  return true;
}

module.exports = { getAll, getById, upsertByName, setImage, setPinout, update, remove, DATA_DIR, DATA_FILE };
