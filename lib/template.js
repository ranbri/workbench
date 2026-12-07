const VALID_STATUS = ["planning", "active", "done", "archived"];

function str(v, fallback = "") {
  return typeof v === "string" ? v : fallback;
}

function arr(v) {
  return Array.isArray(v) ? v : [];
}

function normalizeMaterials(list) {
  return arr(list)
    .map((m) => ({
      name: str(m && m.name).trim(),
      qty: str(m && m.qty, "1").trim() || "1",
      notes: str(m && m.notes).trim(),
      link: str(m && m.link).trim(),
    }))
    .filter((m) => m.name);
}

function normalizeImageList(list) {
  return arr(list)
    .map((img) => str(img).trim())
    .filter(Boolean);
}

function normalizeSteps(list) {
  return arr(list)
    .map((s) => {
      // Back-compat: older stored projects have a single `image` string
      // instead of an `images` array. Lift it in rather than lose it.
      let images = normalizeImageList(s && s.images);
      if (!images.length && s && s.image) images = normalizeImageList([s.image]);
      return {
        title: str(s && s.title).trim(),
        content: str(s && s.content).trim(),
        images,
        done: !!(s && s.done),
      };
    })
    .filter((s) => s.title || s.content);
}

function normalizeQA(list) {
  return arr(list)
    .map((q) => ({
      q: str(q && (q.q || q.question)).trim(),
      a: str(q && (q.a || q.answer)).trim(),
    }))
    .filter((q) => q.q || q.a);
}

function normalizeNotes(list) {
  return arr(list)
    .map((n) => (typeof n === "string" ? n.trim() : str(n && n.text).trim()))
    .filter(Boolean);
}

function normalizeLinks(list) {
  return arr(list)
    .map((l) => ({
      label: str(l && l.label).trim() || str(l && l.url).trim(),
      url: str(l && l.url).trim(),
    }))
    .filter((l) => l.url);
}

function normalizeFiles(list) {
  return arr(list)
    .map((f) => ({
      name: str(f && f.name).trim(),
      path: str(f && f.path).trim(),
    }))
    .filter((f) => f.name && f.path);
}

function normalizeTags(list) {
  return arr(list)
    .map((t) => str(t).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 20);
}

const VALID_CIRCUIT_ROLES = ["power", "switch", "output", "passthrough"];

// A circuit is a small boolean power-propagation model, not a real
// electrical simulation — nodes reference each other by id (not by
// material index, which would break if materials get reordered/edited).
function normalizeCircuit(raw) {
  raw = raw || {};
  const nodes = arr(raw.nodes)
    .map((n) => ({
      id: str(n && n.id).trim(),
      label: str(n && n.label).trim(),
      role: VALID_CIRCUIT_ROLES.includes(n && n.role) ? n.role : "passthrough",
      on: !!(n && n.on),
    }))
    .filter((n) => n.id && n.label);

  const nodeIds = new Set(nodes.map((n) => n.id));
  // A node deleted mid-edit shouldn't leave a dangling wire referencing it.
  const wires = arr(raw.wires)
    .map((w) => ({ from: str(w && w.from).trim(), to: str(w && w.to).trim() }))
    .filter((w) => w.from && w.to && w.from !== w.to && nodeIds.has(w.from) && nodeIds.has(w.to));

  return { nodes, wires };
}

// Takes a raw, loosely-structured object (from an uploaded template file or a
// parsed form submission) and returns a clean project payload matching the
// canonical schema. Does not set id / slug / timestamps / coverImage path —
// callers wire those up since they depend on where the project is stored.
function normalizeTemplate(raw) {
  raw = raw || {};
  const status = VALID_STATUS.includes(raw.status) ? raw.status : "planning";
  return {
    title: str(raw.title).trim() || "Untitled project",
    tagline: str(raw.tagline).trim(),
    description: str(raw.description).trim(),
    status,
    tags: normalizeTags(raw.tags),
    images: normalizeImageList(raw.images),
    materials: normalizeMaterials(raw.materials),
    steps: normalizeSteps(raw.steps),
    qa: normalizeQA(raw.qa),
    notes: normalizeNotes(raw.notes),
    links: normalizeLinks(raw.links),
    files: normalizeFiles(raw.files),
    circuit: normalizeCircuit(raw.circuit),
  };
}

module.exports = { normalizeTemplate, normalizeCircuit, VALID_STATUS, VALID_CIRCUIT_ROLES };
