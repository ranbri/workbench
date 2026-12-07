const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "buylist.json");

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
    console.error("Failed to read buylist.json, starting from an empty list:", err.message);
    return [];
  }
}

function save(items) {
  ensureFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(items, null, 2), "utf8");
}

function getAll() {
  return load();
}

function getById(id) {
  return load().find((i) => i.id === id) || null;
}

function insert(item) {
  const items = load();
  items.unshift(item);
  save(items);
  return item;
}

// Bulk "mark N as added" (or back to pending) by id, ignoring everything
// else about the item — same lightweight shape as the steps-done PATCH.
function setAdded(ids, added) {
  const items = load();
  const idSet = new Set(ids);
  const updated = [];
  items.forEach((item) => {
    if (idSet.has(item.id)) {
      item.added = added;
      updated.push(item);
    }
  });
  save(items);
  return updated;
}

function remove(id) {
  const items = load();
  const idx = items.findIndex((i) => i.id === id);
  if (idx === -1) return false;
  items.splice(idx, 1);
  save(items);
  return true;
}

module.exports = { getAll, getById, insert, setAdded, remove, DATA_DIR, DATA_FILE };
