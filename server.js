const fs = require("fs");
const os = require("os");
const path = require("path");
const express = require("express");
const multer = require("multer");

const store = require("./lib/store");
const themeStore = require("./lib/themeStore");
const partStore = require("./lib/partStore");
const buylistStore = require("./lib/buylistStore");
const { slugify, uniqueSlug } = require("./lib/slug");
const { normalizeTemplate, normalizeCircuit } = require("./lib/template");
const { normalizeThemeFile } = require("./lib/theme");
const { parseUploadedTemplate, materializeAssets, resolveRef } = require("./lib/importer");
const { exportProjectAsZip, exportThemeAsZip } = require("./lib/exporter");

const PORT = process.env.PORT || 3000;
const UPLOADS_ROOT = path.join(__dirname, "uploads");
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

const app = express();
app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static(UPLOADS_ROOT));
app.use(express.static(path.join(__dirname, "public")));

function parseJSONField(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function findFile(files, fieldname) {
  return (files || []).find((f) => f.fieldname === fieldname) || null;
}

function findFiles(files, fieldname) {
  return (files || []).filter((f) => f.fieldname === fieldname);
}

function writeUploadedFile(file, uploadDir, slug) {
  fs.mkdirSync(uploadDir, { recursive: true });
  const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  fs.writeFileSync(path.join(uploadDir, safeName), file.buffer);
  return `/uploads/${slug}/${safeName}`;
}

// The prebuilt component catalog — a shipped, read-only reference list
// (distinct from the user's own mutable data/parts.json), each entry's
// photo/pinout already downloaded once into public/catalog/<slug>/ so it's
// served like any other static asset and works fully offline from here on.
const CATALOG_FILE = path.join(__dirname, "catalog", "components.json");
function readCatalog() {
  try {
    const parsed = JSON.parse(fs.readFileSync(CATALOG_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toSummary(p) {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    tagline: p.tagline,
    status: p.status,
    tags: p.tags,
    coverImage: p.coverImage,
    stepCount: (p.steps || []).length,
    materialCount: (p.materials || []).length,
    updatedAt: p.updatedAt,
  };
}

// ---- Read ----

app.get("/api/projects", (req, res) => {
  res.json(store.getAll().map(toSummary));
});

app.get("/api/projects/:slug", (req, res) => {
  const project = store.getBySlug(req.params.slug);
  if (!project) return res.status(404).json({ error: "No project with that slug." });
  res.json(project);
});

app.get("/api/projects/:slug/export", (req, res) => {
  const project = store.getBySlug(req.params.slug);
  if (!project) return res.status(404).json({ error: "No project with that slug." });
  const buffer = exportProjectAsZip(project);
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${project.slug}-template.zip"`);
  res.send(buffer);
});

// ---- Create (manual form) ----

app.post("/api/projects", upload.any(), (req, res) => {
  try {
    const body = req.body;
    const rawSteps = parseJSONField(body.steps, []);

    const raw = {
      title: body.title,
      tagline: body.tagline,
      description: body.description,
      status: body.status,
      tags: parseJSONField(body.tags, []),
      materials: parseJSONField(body.materials, []),
      steps: rawSteps,
      qa: parseJSONField(body.qa, []),
      notes: parseJSONField(body.notes, []),
      links: parseJSONField(body.links, []),
      circuit: parseJSONField(body.circuit, { nodes: [], wires: [] }),
    };

    const normalized = normalizeTemplate(raw);
    const slug = uniqueSlug(slugify(raw.title), store.allSlugs());
    const uploadDir = path.join(UPLOADS_ROOT, slug);

    const coverFile = findFile(req.files, "cover");
    normalized.coverImage = coverFile ? writeUploadedFile(coverFile, uploadDir, slug) : null;

    normalized.images = findFiles(req.files, "galleryImages").map((f) => writeUploadedFile(f, uploadDir, slug));

    normalized.steps = normalized.steps.map((step, i) => {
      const files = findFiles(req.files, `stepImages_${i}`);
      return { ...step, images: files.map((f) => writeUploadedFile(f, uploadDir, slug)) };
    });

    const attachments = (req.files || []).filter((f) => f.fieldname === "attachments");
    normalized.files = attachments.map((f) => ({
      name: f.originalname,
      path: writeUploadedFile(f, uploadDir, slug),
    }));

    const now = new Date().toISOString();
    const project = {
      id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`,
      slug,
      ...normalized,
      createdAt: now,
      updatedAt: now,
    };

    store.insert(project);
    res.status(201).json(project);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message || "Could not create project." });
  }
});

// ---- Update (manual form edit) ----

app.put("/api/projects/:slug", upload.any(), (req, res) => {
  try {
    const existing = store.getBySlug(req.params.slug);
    if (!existing) return res.status(404).json({ error: "No project with that slug." });

    const body = req.body;
    const rawSteps = parseJSONField(body.steps, []);
    const existingStepImages = parseJSONField(body.existingStepImages, []);

    const raw = {
      title: body.title,
      tagline: body.tagline,
      description: body.description,
      status: body.status,
      tags: parseJSONField(body.tags, []),
      materials: parseJSONField(body.materials, []),
      steps: rawSteps,
      qa: parseJSONField(body.qa, []),
      notes: parseJSONField(body.notes, []),
      links: parseJSONField(body.links, []),
      circuit: parseJSONField(body.circuit, { nodes: [], wires: [] }),
    };

    const normalized = normalizeTemplate(raw);
    const slug = existing.slug; // slug stays stable so links/exports don't break
    const uploadDir = path.join(UPLOADS_ROOT, slug);

    const coverFile = findFile(req.files, "cover");
    normalized.coverImage = coverFile
      ? writeUploadedFile(coverFile, uploadDir, slug)
      : body.existingCoverImage || null;

    const existingGalleryImages = parseJSONField(body.existingGalleryImages, []);
    const newGalleryFiles = findFiles(req.files, "galleryImages").map((f) => writeUploadedFile(f, uploadDir, slug));
    normalized.images = [...existingGalleryImages, ...newGalleryFiles];

    normalized.steps = normalized.steps.map((step, i) => {
      const newFiles = findFiles(req.files, `stepImages_${i}`).map((f) => writeUploadedFile(f, uploadDir, slug));
      const kept = Array.isArray(existingStepImages[i]) ? existingStepImages[i] : [];
      // The form never submits `done` (it's a project-detail-page action, not
      // an authoring field) — carry over whatever this step was already
      // checked to, by index, so editing a project doesn't reset checklists.
      const done = existing.steps[i] ? existing.steps[i].done : false;
      return { ...step, images: [...kept, ...newFiles], done };
    });

    // Same reasoning as steps' `done` above: the editor form has no on/off
    // toggle (that's a project-detail-page action), so carry over whatever
    // each switch was already set to, by node id, rather than resetting it.
    const existingSwitchState = new Map((existing.circuit && existing.circuit.nodes || []).map((n) => [n.id, n.on]));
    normalized.circuit.nodes = normalized.circuit.nodes.map((n) => ({
      ...n,
      on: existingSwitchState.has(n.id) ? existingSwitchState.get(n.id) : n.on,
    }));

    const existingFiles = parseJSONField(body.existingFiles, []);
    const newAttachments = (req.files || [])
      .filter((f) => f.fieldname === "attachments")
      .map((f) => ({ name: f.originalname, path: writeUploadedFile(f, uploadDir, slug) }));
    normalized.files = [...existingFiles, ...newAttachments];

    const project = {
      ...existing,
      ...normalized,
      id: existing.id,
      slug,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };

    store.replace(slug, project);
    res.json(project);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message || "Could not update project." });
  }
});

// ---- Toggle step checkboxes (lightweight — no multipart resubmit) ----

app.patch("/api/projects/:slug/steps", (req, res) => {
  const existing = store.getBySlug(req.params.slug);
  if (!existing) return res.status(404).json({ error: "No project with that slug." });

  const updates = Array.isArray(req.body.steps) ? req.body.steps : [];
  const steps = existing.steps.map((step, i) => ({
    ...step,
    done: updates[i] && typeof updates[i].done === "boolean" ? updates[i].done : step.done,
  }));

  const project = { ...existing, steps, updatedAt: new Date().toISOString() };
  store.replace(existing.slug, project);
  res.json(project);
});

// Manual drag-to-reorder — permutes the steps array while keeping each
// step's full content intact; the client never needs to resend it.
app.patch("/api/projects/:slug/steps/reorder", (req, res) => {
  const existing = store.getBySlug(req.params.slug);
  if (!existing) return res.status(404).json({ error: "No project with that slug." });

  const order = Array.isArray(req.body.order) ? req.body.order : [];
  const validOrder = order.length === existing.steps.length && new Set(order).size === order.length
    && order.every((i) => Number.isInteger(i) && i >= 0 && i < existing.steps.length);
  if (!validOrder) return res.status(400).json({ error: "Order must include every step exactly once." });

  const steps = order.map((i) => existing.steps[i]);
  const project = { ...existing, steps, updatedAt: new Date().toISOString() };
  store.replace(existing.slug, project);
  res.json(project);
});

// Flipping a switch on the project detail page — lightweight, no full
// form resubmit, same shape as the steps-done PATCH above.
app.patch("/api/projects/:slug/circuit", (req, res) => {
  const existing = store.getBySlug(req.params.slug);
  if (!existing) return res.status(404).json({ error: "No project with that slug." });

  const circuit = normalizeCircuit(req.body.circuit);
  const project = { ...existing, circuit, updatedAt: new Date().toISOString() };
  store.replace(existing.slug, project);
  res.json(project);
});

// ---- Delete ----

app.delete("/api/projects/:slug", (req, res) => {
  const removed = store.remove(req.params.slug);
  if (!removed) return res.status(404).json({ error: "No project with that slug." });
  const dir = path.join(UPLOADS_ROOT, req.params.slug);
  fs.rm(dir, { recursive: true, force: true }, () => {});
  res.status(204).end();
});

// ---- Import template file(s) (.json or .zip) ----

// Shared by the single- and batch-import routes: parses+normalizes+
// materializes one uploaded template buffer and inserts it as a new project.
// Slug prefers the template's own title, falling back to the filename.
function insertProjectFromUpload(buffer, originalname) {
  const { raw, assets } = parseUploadedTemplate(buffer, originalname);
  const normalized = normalizeTemplate(raw);
  normalized.coverImage = typeof raw.coverImage === "string" ? raw.coverImage.trim() : null;

  const slug = uniqueSlug(slugify(raw.title || originalname), store.allSlugs());
  const uploadDir = path.join(UPLOADS_ROOT, slug);
  materializeAssets(normalized, assets, uploadDir, slug);

  const now = new Date().toISOString();
  const project = {
    id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`,
    slug,
    ...normalized,
    createdAt: now,
    updatedAt: now,
  };
  store.insert(project);
  return project;
}

app.post("/api/projects/import", upload.single("templateFile"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No template file was uploaded." });
    const project = insertProjectFromUpload(req.file.buffer, req.file.originalname);
    res.status(201).json(project);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message || "Could not import that template." });
  }
});

app.post("/api/projects/import-batch", upload.array("templateFiles", 25), (req, res) => {
  if (!req.files || !req.files.length) {
    return res.status(400).json({ error: "No template files were uploaded." });
  }
  const results = req.files.map((file) => {
    try {
      const project = insertProjectFromUpload(file.buffer, file.originalname);
      return { filename: file.originalname, ok: true, project: { slug: project.slug, title: project.title } };
    } catch (err) {
      console.error(err);
      return { filename: file.originalname, ok: false, error: err.message || "Could not import that template." };
    }
  });
  res.status(201).json({ results });
});

// ---- Template guide (human-facing page downloads the machine-facing doc) ----

app.get("/api/template-guide", (req, res) => {
  const guidePath = path.join(__dirname, "templates", "TEMPLATE_GUIDE.md");
  fs.readFile(guidePath, "utf8", (err, data) => {
    if (err) return res.status(404).json({ error: "Guide not found." });
    res.type("text/markdown").send(data);
  });
});

// ---- Themes (the color-picker prompt + importable theme files) ----

app.get("/api/themes", (req, res) => {
  res.json(themeStore.getAll());
});

app.get("/api/theme-guide", (req, res) => {
  const guidePath = path.join(__dirname, "themes", "THEME_GUIDE.md");
  fs.readFile(guidePath, "utf8", (err, data) => {
    if (err) return res.status(404).json({ error: "Guide not found." });
    res.type("text/markdown").send(data);
  });
});

// Created directly from the color-picker modal: discrete fields, an
// optional single font file (no zip needed for the common one-font case).
const themeFileFields = upload.fields([
  { name: "fontFile", maxCount: 1 },
  { name: "backgroundFile", maxCount: 1 },
  { name: "logoFile", maxCount: 1 },
]);

app.post("/api/themes", themeFileFields, (req, res) => {
  try {
    const raw = {
      name: req.body.name,
      glow: req.body.glow === "false" ? false : true,
      colors: parseJSONField(req.body.colors, {}),
      colorsLight: parseJSONField(req.body.colorsLight, {}),
      statusColors: parseJSONField(req.body.statusColors, {}),
    };
    const normalized = normalizeThemeFile(raw);
    const id = `custom-${Date.now()}-${Math.round(Math.random() * 1e4)}`;
    const uploadDir = path.join(UPLOADS_ROOT, `theme-${id}`);

    const fontFile = findFile(req.files && req.files.fontFile, "fontFile");
    const backgroundFile = findFile(req.files && req.files.backgroundFile, "backgroundFile");
    const logoFile = findFile(req.files && req.files.logoFile, "logoFile");
    if (fontFile) normalized.fonts.display = writeUploadedFile(fontFile, uploadDir, `theme-${id}`);
    if (backgroundFile) normalized.images.background = writeUploadedFile(backgroundFile, uploadDir, `theme-${id}`);
    if (logoFile) normalized.images.logo = writeUploadedFile(logoFile, uploadDir, `theme-${id}`);

    const theme = { id, ...normalized, createdAt: new Date().toISOString() };
    themeStore.insert(theme);
    res.status(201).json(theme);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message || "Could not create that theme." });
  }
});

// Imported as a whole file: .json (colors only) or .zip (theme.json plus
// bundled font/image files), exactly like the project template import.
app.post("/api/themes/import", upload.single("themeFile"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No theme file was uploaded." });
    const { raw, assets } = parseUploadedTemplate(req.file.buffer, req.file.originalname);
    // An LLM-authored theme.json that forgot its own `name` would otherwise
    // land as normalizeThemeFile's "Untitled theme" fallback, which is
    // useless once there's more than one of them. The uploaded filename is
    // almost always the theme's actual name ("rainy-tokyo-2am.zip"), so
    // prefer that over the generic fallback before normalizing.
    if (!String(raw && raw.name || "").trim()) {
      const fromFilename = path.basename(String(req.file.originalname || ""))
        .replace(/\.(json|zip)$/i, "")
        .replace(/[-_]+/g, " ")
        .trim();
      if (fromFilename && fromFilename.toLowerCase() !== "theme") raw.name = fromFilename;
    }
    const normalized = normalizeThemeFile(raw);
    const id = `custom-${Date.now()}-${Math.round(Math.random() * 1e4)}`;
    const uploadDir = path.join(UPLOADS_ROOT, `theme-${id}`);

    normalized.fonts.display = resolveRef(normalized.fonts.display, assets, uploadDir, `theme-${id}`, "font-display");
    normalized.fonts.mono = resolveRef(normalized.fonts.mono, assets, uploadDir, `theme-${id}`, "font-mono");
    normalized.images.background = resolveRef(normalized.images.background, assets, uploadDir, `theme-${id}`, "bg");
    normalized.images.logo = resolveRef(normalized.images.logo, assets, uploadDir, `theme-${id}`, "logo");

    const theme = { id, ...normalized, createdAt: new Date().toISOString() };
    themeStore.insert(theme);
    res.status(201).json(theme);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message || "Could not import that theme." });
  }
});

// Edits an existing theme's name/colors/glow/font/images — the color-
// picker modal reopens pre-filled and hits this instead of the create
// route when editing rather than creating. Same multipart shape as
// POST /api/themes; a font/image field only changes if a new file was
// actually uploaded, and replacing one cleans up the old file first
// (same pattern as the parts image/pinout upload routes).
app.patch("/api/themes/:id", themeFileFields, (req, res) => {
  try {
    const existing = themeStore.getById(req.params.id);
    if (!existing) return res.status(404).json({ error: "No theme with that id." });

    const raw = {
      name: req.body.name,
      glow: req.body.glow === "false" ? false : true,
      colors: parseJSONField(req.body.colors, existing.colors),
      colorsLight: parseJSONField(req.body.colorsLight, existing.colorsLight),
      statusColors: parseJSONField(req.body.statusColors, existing.statusColors),
    };
    const normalized = normalizeThemeFile(raw);
    const uploadDir = path.join(UPLOADS_ROOT, `theme-${existing.id}`);

    normalized.fonts.display = existing.fonts.display;
    normalized.fonts.mono = existing.fonts.mono;
    normalized.images.background = existing.images.background;
    normalized.images.logo = existing.images.logo;
    // The simple edit modal has no heroModel field either — same reason
    // fonts/images get carried over above, or re-coloring an imported
    // theme through the modal would silently wipe its custom 3D shape.
    normalized.heroModel = existing.heroModel;

    const fontFile = findFile(req.files && req.files.fontFile, "fontFile");
    const backgroundFile = findFile(req.files && req.files.backgroundFile, "backgroundFile");
    const logoFile = findFile(req.files && req.files.logoFile, "logoFile");
    if (fontFile) {
      if (existing.fonts.display) fs.unlink(path.join(uploadDir, path.basename(existing.fonts.display)), () => {});
      normalized.fonts.display = writeUploadedFile(fontFile, uploadDir, `theme-${existing.id}`);
    }
    if (backgroundFile) {
      if (existing.images.background) fs.unlink(path.join(uploadDir, path.basename(existing.images.background)), () => {});
      normalized.images.background = writeUploadedFile(backgroundFile, uploadDir, `theme-${existing.id}`);
    }
    if (logoFile) {
      if (existing.images.logo) fs.unlink(path.join(uploadDir, path.basename(existing.images.logo)), () => {});
      normalized.images.logo = writeUploadedFile(logoFile, uploadDir, `theme-${existing.id}`);
    }

    const theme = { ...existing, ...normalized, id: existing.id, createdAt: existing.createdAt };
    themeStore.replace(existing.id, theme);
    res.json(theme);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message || "Could not update that theme." });
  }
});

app.get("/api/themes/:id/export", (req, res) => {
  const theme = themeStore.getById(req.params.id);
  if (!theme) return res.status(404).json({ error: "No theme with that id." });
  const buffer = exportThemeAsZip(theme);
  const safeName = theme.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "theme";
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}-theme.zip"`);
  res.send(buffer);
});

app.delete("/api/themes/:id", (req, res) => {
  const removed = themeStore.remove(req.params.id);
  if (!removed) return res.status(404).json({ error: "No theme with that id." });
  const dir = path.join(UPLOADS_ROOT, `theme-${req.params.id}`);
  fs.rm(dir, { recursive: true, force: true }, () => {});
  res.status(204).end();
});

// ---- Parts inventory + buy list ----

// Joins in which projects reference each part (by material name, same
// case-insensitive rule as upsertByName) — computed at read time rather
// than stored, since it's just a live view over the projects.
app.get("/api/parts", (req, res) => {
  const projects = store.getAll();
  const parts = partStore.getAll().map((part) => {
    const needle = part.name.trim().toLowerCase();
    const usedIn = projects
      .filter((proj) => (proj.materials || []).some((m) => m.name.trim().toLowerCase() === needle))
      .map((proj) => ({ slug: proj.slug, title: proj.title }));
    return { ...part, usedIn };
  });
  res.json(parts);
});

app.get("/api/catalog", (req, res) => {
  res.json(readCatalog());
});

// ---- Hero STL library -------------------------------------------------
// The homepage hero shuffles one .stl from the whole site per page load.
// Project STLs need no new storage — they're already in data/projects.json's
// files[] and on disk under uploads/<slug>/. Hero-only uploads live in
// uploads/hero-stl/ and are listed by reading that directory, so they need
// no data/*.json store either: the filesystem IS the list.
const HERO_STL_DIR = path.join(UPLOADS_ROOT, "hero-stl");

app.get("/api/stls", (req, res) => {
  const fromProjects = store.getAll().flatMap((p) =>
    (p.files || [])
      .filter((f) => /\.stl$/i.test(f.name))
      .map((f) => ({ name: f.name, path: f.path, project: p.title, slug: p.slug }))
  );
  let heroOnly = [];
  try {
    heroOnly = fs
      .readdirSync(HERO_STL_DIR)
      .filter((n) => /\.stl$/i.test(n))
      .map((n) => ({
        name: n.replace(/^\d+-/, ""), // strip writeUploadedFile's timestamp prefix for display
        path: `/uploads/hero-stl/${n}`,
        file: n,
        heroOnly: true,
      }));
  } catch {} // no uploads yet — nothing to add
  res.json([...fromProjects, ...heroOnly]);
});

app.post("/api/stls", upload.single("stl"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file was uploaded." });
  if (!/\.stl$/i.test(req.file.originalname)) return res.status(400).json({ error: "Only .stl files." });
  const url = writeUploadedFile(req.file, HERO_STL_DIR, "hero-stl");
  res.status(201).json({ name: req.file.originalname, path: url, file: path.basename(url), heroOnly: true });
});

app.delete("/api/stls/:file", (req, res) => {
  // basename() first so a "../" in the param can't reach outside hero-stl/.
  // Project STLs are deliberately not deletable here — they belong to their
  // project and are removed by editing it.
  const target = path.join(HERO_STL_DIR, path.basename(req.params.file));
  if (path.dirname(target) !== HERO_STL_DIR) return res.status(400).json({ error: "Bad filename." });
  fs.unlink(target, (err) => (err ? res.status(404).json({ error: "No such file." }) : res.status(204).end()));
});

app.post("/api/parts", (req, res) => {
  const name = String(req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "A part needs a name." });
  const needle = name.toLowerCase();
  const isNew = !partStore.getAll().some((p) => p.name.trim().toLowerCase() === needle);

  let part = partStore.upsertByName({ name, notes: req.body.notes, link: req.body.link });

  // First time this part is created, equip it from the catalog if its name
  // matches a known component — a manual image/pinout upload later still
  // overrides this, same as any other part.
  if (isNew) {
    const catalogMatch = readCatalog().find((c) => c.name.trim().toLowerCase() === needle);
    if (catalogMatch) {
      if (catalogMatch.photo) part = partStore.setImage(part.id, catalogMatch.photo) || part;
      if (catalogMatch.pinout) part = partStore.setPinout(part.id, catalogMatch.pinout) || part;
    }
  }

  res.status(201).json(part);
});

app.patch("/api/parts/:id", (req, res) => {
  const part = partStore.getById(req.params.id);
  if (!part) return res.status(404).json({ error: "No part with that id." });
  const name = typeof req.body.name === "string" ? req.body.name.trim() : part.name;
  if (!name) return res.status(400).json({ error: "A part needs a name." });
  const collision = partStore.getAll().find((p) => p.id !== part.id && p.name.trim().toLowerCase() === name.toLowerCase());
  if (collision) return res.status(400).json({ error: `Another part is already named "${collision.name}".` });
  const updated = partStore.update(part.id, { name, notes: req.body.notes, link: req.body.link });
  res.json(updated);
});

app.post("/api/parts/:id/image", upload.single("image"), (req, res) => {
  const part = partStore.getById(req.params.id);
  if (!part) return res.status(404).json({ error: "No part with that id." });
  if (!req.file) return res.status(400).json({ error: "No image was uploaded." });

  const uploadDir = path.join(UPLOADS_ROOT, part.id);
  if (part.image) {
    const oldPath = path.join(UPLOADS_ROOT, part.id, path.basename(part.image));
    fs.unlink(oldPath, () => {});
  }
  const url = writeUploadedFile(req.file, uploadDir, part.id);
  const updated = partStore.setImage(part.id, url);
  res.json(updated);
});

app.post("/api/parts/:id/pinout", upload.single("pinout"), (req, res) => {
  const part = partStore.getById(req.params.id);
  if (!part) return res.status(404).json({ error: "No part with that id." });
  if (!req.file) return res.status(400).json({ error: "No pinout image was uploaded." });

  const uploadDir = path.join(UPLOADS_ROOT, part.id);
  if (part.pinout) {
    const oldPath = path.join(UPLOADS_ROOT, part.id, path.basename(part.pinout));
    fs.unlink(oldPath, () => {});
  }
  const url = writeUploadedFile(req.file, uploadDir, part.id);
  const updated = partStore.setPinout(part.id, url);
  res.json(updated);
});

app.delete("/api/parts/:id", (req, res) => {
  const removed = partStore.remove(req.params.id);
  if (!removed) return res.status(404).json({ error: "No part with that id." });
  const dir = path.join(UPLOADS_ROOT, req.params.id);
  fs.rm(dir, { recursive: true, force: true }, () => {});
  res.status(204).end();
});

app.get("/api/buylist", (req, res) => {
  res.json(buylistStore.getAll());
});

// Shared by the single-add and bulk-add routes. Returns null for an entry
// with no name (bulk-add just skips those rather than failing the batch).
function buildBuylistItem(raw) {
  raw = raw || {};
  const name = String(raw.name || "").trim();
  if (!name) return null;
  return {
    id: `buy-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
    name,
    qty: String(raw.qty || "1").trim(),
    notes: String(raw.notes || "").trim(),
    link: String(raw.link || "").trim(),
    sourceProject: raw.sourceProject || null,
    added: false,
    createdAt: new Date().toISOString(),
  };
}

app.post("/api/buylist", (req, res) => {
  const item = buildBuylistItem(req.body);
  if (!item) return res.status(400).json({ error: "A buy-list item needs a name." });
  buylistStore.insert(item);
  res.status(201).json(item);
});

// Mass-add from a pasted or uploaded JSON array — the "hand it a JSON blob"
// path next to the one-at-a-time form on the buy-list page.
app.post("/api/buylist/bulk", (req, res) => {
  const raw = Array.isArray(req.body.items) ? req.body.items : [];
  const created = raw.map(buildBuylistItem).filter(Boolean);
  created.forEach((item) => buylistStore.insert(item));
  res.status(201).json(created);
});

app.patch("/api/buylist", (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  const added = req.body.added === true;
  const updated = buylistStore.setAdded(ids, added);
  if (added) {
    updated.forEach((item) => partStore.upsertByName({ name: item.name, notes: item.notes, link: item.link }));
  }
  res.json(updated);
});

app.delete("/api/buylist/:id", (req, res) => {
  const removed = buylistStore.remove(req.params.id);
  if (!removed) return res.status(404).json({ error: "No buy-list item with that id." });
  res.status(204).end();
});

app.listen(PORT, "0.0.0.0", () => {
  const addresses = [];
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const iface of ifaces || []) {
      if (iface.family === "IPv4" && !iface.internal) addresses.push(iface.address);
    }
  }
  console.log(`\nWorkbench is running.`);
  console.log(`  On this machine: http://localhost:${PORT}`);
  addresses.forEach((addr) => console.log(`  On your LAN:      http://${addr}:${PORT}`));
  console.log("");
});
