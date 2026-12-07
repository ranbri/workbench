// Mirrors lib/template.js: the single place that enforces the theme-file
// shape from any raw input (the color-picker prompt's form fields or an
// uploaded theme.json/.zip).
const HEX_RE = /^#[0-9a-fA-F]{3,8}$/;

function str(v, fallback = "") {
  return typeof v === "string" ? v : fallback;
}

function color(v, fallback) {
  return typeof v === "string" && HEX_RE.test(v.trim()) ? v.trim() : fallback;
}

// Unlike colors.* (always required, defaulted if missing/invalid),
// statusColors.* are a true opt-in override — null means "no override,
// derive from the built-in default" (see applyCustomTheme() in theme.js),
// not "fall back to some other color."
function optionalColor(v) {
  return typeof v === "string" && HEX_RE.test(v.trim()) ? v.trim() : null;
}

function ref(v) {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

const FACE_COLOR_TOKENS = ["bg", "surface", "ink", "accent", "accent2"];

// A face's fill/glow can be one of the theme's own 5 color tokens (kept
// live via var(--custom-*) at render time, so the shape recolors
// automatically if the theme is edited later) or a literal hex for a
// one-off color the theme's own palette doesn't have.
function faceColor(v, fallback) {
  if (typeof v !== "string") return fallback;
  const t = v.trim();
  if (FACE_COLOR_TOKENS.includes(t)) return t;
  if (HEX_RE.test(t)) return t;
  return fallback;
}

function num(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

// null = "no custom shape, render the default static chip" — the same
// opt-in-only convention as statusColors. Guards (30-face cap, clamped
// numeric ranges) exist so a malformed or pathological theme can't break
// layout or tank paint performance; they don't guard against a shape
// just looking bad, same as this app already accepts a theme might pick
// clashing colors — schema validation isn't a taste filter.
function normalizeHeroModel(raw) {
  if (!raw || !Array.isArray(raw.faces) || !raw.faces.length) return null;
  const faces = raw.faces.slice(0, 30).map((f) => ({
    shape: f && f.shape === "circle" ? "circle" : "rect",
    w: num(f && f.w, 40, 4, 220),
    h: num(f && f.h, 40, 4, 220),
    x: num(f && f.x, 0, -150, 150),
    y: num(f && f.y, 0, -150, 150),
    z: num(f && f.z, 0, -150, 150),
    rx: num(f && f.rx, 0, -3600, 3600),
    ry: num(f && f.ry, 0, -3600, 3600),
    rz: num(f && f.rz, 0, -3600, 3600),
    fill: faceColor(f && f.fill, "surface"),
    glow: f && (f.glow === null || f.glow === false) ? null : faceColor(f && f.glow, "accent"),
  }));
  return { faces };
}

function normalizeThemeFile(raw) {
  raw = raw || {};
  const colors = raw.colors || {};
  const colorsLight = raw.colorsLight || {};
  const statusColors = raw.statusColors || {};
  const fonts = raw.fonts || {};
  const images = raw.images || {};
  return {
    name: str(raw.name).trim() || "Untitled theme",
    glow: raw.glow !== false,
    colors: {
      bg: color(colors.bg, "#0b0f14"),
      surface: color(colors.surface, "#151b23"),
      ink: color(colors.ink, "#eef2f5"),
      accent: color(colors.accent, "#ff8a3d"),
      accent2: color(colors.accent2, "#35d9e0"),
    },
    // Optional — a theme with no colorsLight (every theme saved before
    // this field existed) just keeps using `colors` in light mode too,
    // same as always. Each field is independently optional (same
    // null-means-no-override convention as statusColors) so a theme can
    // relighten only what actually needs it — e.g. just `bg`/`surface`
    // while keeping the same accent hues in both modes.
    colorsLight: {
      bg: optionalColor(colorsLight.bg),
      surface: optionalColor(colorsLight.surface),
      ink: optionalColor(colorsLight.ink),
      accent: optionalColor(colorsLight.accent),
      accent2: optionalColor(colorsLight.accent2),
    },
    // Optional — planning/done/danger status indicators otherwise fall
    // back to a fixed default tint (see applyCustomTheme() in theme.js).
    // "active"/"archived" aren't here: they already derive fully from
    // colors.accent2/colors.ink with no hardcoded component, so there's
    // nothing to override.
    statusColors: {
      planning: optionalColor(statusColors.planning),
      done: optionalColor(statusColors.done),
      danger: optionalColor(statusColors.danger),
    },
    fonts: {
      display: ref(fonts.display),
      mono: ref(fonts.mono),
    },
    images: {
      // A subtle full-page texture (shown at low, fixed opacity behind all
      // content) and/or a replacement for the small wordmark chip icon.
      // Same 3-way ref rules as fonts/project images: data URI, a filename
      // bundled in the theme's .zip, or an http(s) URL.
      background: ref(images.background),
      logo: ref(images.logo),
    },
    // Optional — replaces the homepage's decorative 3D chip with a shape
    // built from flat "faces" (see renderHeroModel() in theme.js). Only
    // ever set via a hand-authored/LLM-authored theme file (import), not
    // the simple color-picker modal — there's no field for it there.
    heroModel: normalizeHeroModel(raw.heroModel),
  };
}

module.exports = { normalizeThemeFile };
