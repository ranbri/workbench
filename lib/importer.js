const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");
const { normalizeTemplate } = require("./template");

const MIME_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/yaml": "yaml",
  "application/octet-stream": "bin",
};

// Parses an uploaded template file (.json or .zip) into a raw template object
// plus a lookup of any bundled asset files (basename -> Buffer), keyed
// case-sensitively as they appeared in the archive.
function parseUploadedTemplate(buffer, originalFilename) {
  const lower = String(originalFilename || "").toLowerCase();

  if (lower.endsWith(".json")) {
    const raw = JSON.parse(buffer.toString("utf8"));
    return { raw, assets: new Map() };
  }

  if (lower.endsWith(".zip")) {
    const zip = new AdmZip(buffer);
    const entries = zip.getEntries().filter((e) => !e.isDirectory);
    const jsonEntry =
      entries.find((e) => path.basename(e.entryName).toLowerCase() === "template.json") ||
      entries.find((e) => e.entryName.toLowerCase().endsWith(".json"));

    if (!jsonEntry) {
      throw new Error("The .zip didn't contain a template.json file.");
    }

    const raw = JSON.parse(zip.readAsText(jsonEntry));
    const assets = new Map();
    for (const entry of entries) {
      if (entry === jsonEntry) continue;
      assets.set(path.basename(entry.entryName), entry.getData());
    }
    return { raw, assets };
  }

  throw new Error("Unsupported file type — upload a .json or .zip template.");
}

function extFromMime(mime) {
  return MIME_EXT[mime] || "bin";
}

// Resolves a reference string found in a template (coverImage, a step's
// image, or a file's path) into a URL the app can actually serve.
//   - "data:<mime>;base64,<data>"  -> base64-decoded and written to uploadDir
//   - "data:<mime>,<data>"          -> percent-encoded (or raw) text, written
//                                      as-is — the natural form for an
//                                      LLM-authored inline SVG, since SVG is
//                                      text and doesn't need base64 at all
//   - a bare filename                -> looked up in the bundled assets map
//   - "http://" / "https://"         -> left as-is (best effort, needs network)
//   - anything else / not found      -> null
function resolveRef(ref, assets, uploadDir, slug, preferredName) {
  if (!ref || typeof ref !== "string") return null;

  if (ref.startsWith("data:")) {
    const b64Match = /^data:([^,]+);base64,(.+)$/s.exec(ref);
    if (b64Match) {
      const [, mime, data] = b64Match;
      const ext = extFromMime(mime.replace(/;.*$/, ""));
      const filename = `${preferredName || "asset"}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
      fs.mkdirSync(uploadDir, { recursive: true });
      fs.writeFileSync(path.join(uploadDir, filename), Buffer.from(data, "base64"));
      return `/uploads/${slug}/${filename}`;
    }
    const plainMatch = /^data:([^,]+),(.+)$/s.exec(ref);
    if (plainMatch) {
      const [, mime, data] = plainMatch;
      const ext = extFromMime(mime.replace(/;.*$/, ""));
      let text;
      try { text = decodeURIComponent(data); } catch { text = data; }
      const filename = `${preferredName || "asset"}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
      fs.mkdirSync(uploadDir, { recursive: true });
      fs.writeFileSync(path.join(uploadDir, filename), text, "utf8");
      return `/uploads/${slug}/${filename}`;
    }
    return null;
  }

  if (/^https?:\/\//i.test(ref)) {
    return ref;
  }

  const basename = path.basename(ref);
  if (assets.has(basename)) {
    fs.mkdirSync(uploadDir, { recursive: true });
    fs.writeFileSync(path.join(uploadDir, basename), assets.get(basename));
    return `/uploads/${slug}/${basename}`;
  }

  return null;
}

// Takes the normalized template + bundled assets and materializes any
// referenced images/files onto disk, rewriting the object's fields to point
// at their final /uploads/<slug>/... URLs.
function materializeAssets(normalized, assets, uploadDir, slug) {
  normalized.coverImage = resolveRef(normalized.coverImage, assets, uploadDir, slug, "cover");

  normalized.images = normalized.images
    .map((img, i) => resolveRef(img, assets, uploadDir, slug, `gallery-${i + 1}`))
    .filter(Boolean);

  normalized.steps = normalized.steps.map((step, i) => ({
    ...step,
    images: step.images
      .map((img, j) => resolveRef(img, assets, uploadDir, slug, `step-${i + 1}-${j + 1}`))
      .filter(Boolean),
  }));

  normalized.files = normalized.files
    .map((file) => {
      const resolved = resolveRef(file.path, assets, uploadDir, slug, "file");
      return resolved ? { name: file.name, path: resolved } : null;
    })
    .filter(Boolean);

  return normalized;
}

// Full pipeline: raw upload buffer -> normalized, materialized project fields.
function buildProjectFromUpload(buffer, originalFilename, uploadDir, slug) {
  const { raw, assets } = parseUploadedTemplate(buffer, originalFilename);
  const normalized = normalizeTemplate(raw);
  normalized.coverImage = typeof raw.coverImage === "string" ? raw.coverImage.trim() : null;
  return materializeAssets(normalized, assets, uploadDir, slug);
}

module.exports = { buildProjectFromUpload, parseUploadedTemplate, materializeAssets, resolveRef };
