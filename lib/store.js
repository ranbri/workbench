const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "projects.json");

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
    console.error("Failed to read projects.json, starting from an empty log:", err.message);
    return [];
  }
}

function save(projects) {
  ensureFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(projects, null, 2), "utf8");
}

function getAll() {
  return load();
}

function getBySlug(slug) {
  return load().find((p) => p.slug === slug) || null;
}

function allSlugs() {
  return load().map((p) => p.slug);
}

function insert(project) {
  const projects = load();
  projects.unshift(project);
  save(projects);
  return project;
}

function replace(slug, updatedProject) {
  const projects = load();
  const idx = projects.findIndex((p) => p.slug === slug);
  if (idx === -1) return null;
  projects[idx] = updatedProject;
  save(projects);
  return updatedProject;
}

function remove(slug) {
  const projects = load();
  const idx = projects.findIndex((p) => p.slug === slug);
  if (idx === -1) return false;
  projects.splice(idx, 1);
  save(projects);
  return true;
}

module.exports = { getAll, getBySlug, allSlugs, insert, replace, remove, DATA_DIR, DATA_FILE };
