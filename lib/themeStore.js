const fs = require("fs");
const path = require("path");

// Same tiny JSON-file "database" pattern as lib/store.js, kept as its own
// module rather than generalizing store.js into a factory — that file is
// small and already tested against real project data; duplicating ~25
// lines here is cheaper than the risk of refactoring it.
const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "themes.json");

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
    console.error("Failed to read themes.json, starting from an empty list:", err.message);
    return [];
  }
}

function save(themes) {
  ensureFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(themes, null, 2), "utf8");
}

function getAll() {
  return load();
}

function getById(id) {
  return load().find((t) => t.id === id) || null;
}

function insert(theme) {
  const themes = load();
  themes.push(theme);
  save(themes);
  return theme;
}

function replace(id, updatedTheme) {
  const themes = load();
  const idx = themes.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  themes[idx] = updatedTheme;
  save(themes);
  return updatedTheme;
}

function remove(id) {
  const themes = load();
  const idx = themes.findIndex((t) => t.id === id);
  if (idx === -1) return false;
  themes.splice(idx, 1);
  save(themes);
  return true;
}

module.exports = { getAll, getById, insert, replace, remove, DATA_DIR, DATA_FILE };
