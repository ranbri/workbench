const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");

const UPLOADS_ROOT = path.join(__dirname, "..", "uploads");

// If `ref` points at a local /uploads/<slug>/<file> URL this app generated,
// adds the real file into the zip and returns its basename so template.json
// stays self-contained and portable. External URLs pass through untouched.
function bundleLocalRef(zip, ref) {
  if (!ref || typeof ref !== "string") return ref;
  const match = /^\/uploads\/[^/]+\/([^/]+)$/.exec(ref);
  if (!match) return ref; // external URL or already a bare reference
  const basename = match[1];
  const fullPath = path.join(UPLOADS_ROOT, path.basename(path.dirname(ref)), basename);
  if (fs.existsSync(fullPath)) {
    zip.addLocalFile(fullPath, "", basename);
    return basename;
  }
  return ref;
}

function exportProjectAsZip(project) {
  const zip = new AdmZip();

  const portable = {
    title: project.title,
    tagline: project.tagline,
    description: project.description,
    status: project.status,
    tags: project.tags,
    coverImage: bundleLocalRef(zip, project.coverImage),
    images: (project.images || []).map((img) => bundleLocalRef(zip, img)),
    materials: project.materials,
    // `done` is deliberately left out — it's progress on this copy of the
    // project, not template content. A re-imported template starts fresh.
    steps: project.steps.map((s) => ({
      title: s.title,
      content: s.content,
      images: (s.images || []).map((img) => bundleLocalRef(zip, img)),
    })),
    qa: project.qa,
    notes: project.notes,
    links: project.links,
    files: project.files.map((f) => ({ ...f, path: bundleLocalRef(zip, f.path) })),
    // `on` is deliberately left out for the same reason `done` is above —
    // a switch's flipped state is progress on this copy, not template
    // content. Projects stored before the circuit feature existed have no
    // `circuit` key at all, hence the fallback.
    circuit: {
      nodes: ((project.circuit && project.circuit.nodes) || []).map((n) => ({ id: n.id, label: n.label, role: n.role })),
      wires: (project.circuit && project.circuit.wires) || [],
    },
  };

  zip.addFile("template.json", Buffer.from(JSON.stringify(portable, null, 2), "utf8"));
  return zip.toBuffer();
}

function exportThemeAsZip(theme) {
  const zip = new AdmZip();

  const portable = {
    name: theme.name,
    glow: theme.glow,
    colors: theme.colors,
    colorsLight: theme.colorsLight || { bg: null, surface: null, ink: null, accent: null, accent2: null },
    statusColors: theme.statusColors || { planning: null, done: null, danger: null },
    fonts: {
      display: bundleLocalRef(zip, theme.fonts.display),
      mono: bundleLocalRef(zip, theme.fonts.mono),
    },
    images: {
      background: bundleLocalRef(zip, theme.images && theme.images.background),
      logo: bundleLocalRef(zip, theme.images && theme.images.logo),
    },
    heroModel: theme.heroModel || null,
  };

  zip.addFile("theme.json", Buffer.from(JSON.stringify(portable, null, 2), "utf8"));
  return zip.toBuffer();
}

module.exports = { exportProjectAsZip, exportThemeAsZip };
