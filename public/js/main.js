let allProjects = [];
let activeStatus = "all";
let activeTags = new Set();
let sortBy = "updated";

function cardHtml(p) {
  const meta = statusMeta(p.status);
  const media = p.coverImage
    ? `<img src="${escapeHtml(p.coverImage)}" alt="" loading="lazy" />`
    : `<div class="placeholder mono">no image</div>`;
  const tags = (p.tags || []).slice(0, 5).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("");
  const isActive = p.status === "active";
  return `
    <div class="card hud-frame${isActive ? " status-active" : ""}">
      <a class="card-media" href="/project.html?slug=${encodeURIComponent(p.slug)}">${media}</a>
      <div class="card-body">
        <div class="status-pill"><span class="gauge ${meta.gauge}"></span><span class="status-label">${meta.label}</span></div>
        <div class="card-title"><a href="/project.html?slug=${encodeURIComponent(p.slug)}">${escapeHtml(p.title)}</a></div>
        <p class="card-tagline">${escapeHtml(p.tagline || "")}</p>
        <div class="card-tags">${tags}</div>
        <div class="card-meta">
          <span>${p.stepCount} step${p.stepCount === 1 ? "" : "s"} · ${p.materialCount} part${p.materialCount === 1 ? "" : "s"}</span>
          <span>${timeAgo(p.updatedAt)}</span>
        </div>
      </div>
    </div>`;
}

const SORTERS = {
  updated: (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt),
  title: (a, b) => a.title.localeCompare(b.title),
  status: (a, b) => a.status.localeCompare(b.status) || a.title.localeCompare(b.title),
};

// ---- Tag filter ------------------------------------------------------
// Collapsed by default: 50+ chips is a wall of text between the toolbar and
// the grid. The head row always shows what's *selected*, so collapsing can
// never hide an active filter. Open/closed persists like the other UI prefs
// (skin/theme/contrast).
const TAGS_OPEN_KEY = "workbench-tags-open";
let tagsOpen = localStorage.getItem(TAGS_OPEN_KEY) === "1";
let tagCounts = new Map();

function tagChipHtml(t, selected) {
  return `<button type="button" class="tag-chip${selected ? " active" : ""}" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`;
}

function applyTagsOpen() {
  qs("#tagFilter").classList.toggle("open", tagsOpen);
  qs("#tagToggle").setAttribute("aria-expanded", String(tagsOpen));
  qs("#tagFilterRow").hidden = !tagsOpen;
}

function renderTagFilters() {
  tagCounts = new Map();
  allProjects.forEach((p) => (p.tags || []).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
  const all = [...tagCounts.keys()].sort();
  const selected = all.filter((t) => activeTags.has(t));

  qs("#tagFilter").hidden = all.length === 0;
  qs("#tagFilterRow").innerHTML = all.map((t) => tagChipHtml(t, activeTags.has(t))).join("");
  qs("#tagSelectedRow").innerHTML = selected.map((t) => tagChipHtml(t, true)).join("");
  qs("#tagToggleCount").textContent = selected.length
    ? `${selected.length} of ${all.length}`
    : String(all.length);
  qs("#tagClear").hidden = selected.length === 0;

  qsa(".tag-chip", qs("#tagFilter")).forEach((btn) => {
    btn.addEventListener("click", () => toggleTag(btn.dataset.tag));
  });
  applyTagsOpen();
}

function toggleTag(tag) {
  if (activeTags.has(tag)) activeTags.delete(tag);
  else activeTags.add(tag);
  renderTagFilters();
  render();
}

qs("#tagToggle").addEventListener("click", () => {
  tagsOpen = !tagsOpen;
  localStorage.setItem(TAGS_OPEN_KEY, tagsOpen ? "1" : "0");
  applyTagsOpen();
});
qs("#tagClear").addEventListener("click", () => {
  activeTags.clear();
  renderTagFilters();
  render();
});

// ---- Search → tag suggestions ----------------------------------------
// The box still filters projects by text (title/tagline/tags), and now also
// offers the matching *tags* as a clickable list, so "search a tag, click it,
// see everything under it" is one gesture instead of hunting the chip grid.
const MAX_SUGGEST = 8;
let suggestIndex = -1;

function matchingTags(q) {
  if (!q) return [];
  return [...tagCounts.keys()]
    .filter((t) => t.toLowerCase().includes(q) && !activeTags.has(t))
    .sort((a, b) => {
      // Prefix matches first — typing "esp" should surface ESP32 above
      // anything that merely contains "esp".
      const ap = a.toLowerCase().startsWith(q) ? 0 : 1;
      const bp = b.toLowerCase().startsWith(q) ? 0 : 1;
      return ap - bp || tagCounts.get(b) - tagCounts.get(a) || a.localeCompare(b);
    })
    .slice(0, MAX_SUGGEST);
}

function hideSuggest() {
  const box = qs("#searchSuggest");
  box.hidden = true;
  box.innerHTML = "";
  suggestIndex = -1;
}

function renderSuggest() {
  const box = qs("#searchSuggest");
  const hits = matchingTags(qs("#search").value.trim().toLowerCase());
  if (!hits.length) return hideSuggest();
  if (suggestIndex >= hits.length) suggestIndex = hits.length - 1;
  box.innerHTML =
    `<div class="search-suggest-label">Tags</div>` +
    hits.map((t, i) => {
      const n = tagCounts.get(t);
      return `<button type="button" class="search-suggest-item${i === suggestIndex ? " active" : ""}" data-tag="${escapeHtml(t)}">
        <span>${escapeHtml(t)}</span>
        <span class="search-suggest-n">${n} project${n === 1 ? "" : "s"}</span>
      </button>`;
    }).join("");
  box.hidden = false;
  qsa(".search-suggest-item", box).forEach((el) => {
    // mousedown + preventDefault, not click: a plain click lets the input
    // blur first, and a blur-driven close would remove this button before
    // the click ever lands on it.
    el.addEventListener("mousedown", (e) => { e.preventDefault(); pickTag(el.dataset.tag); });
  });
}

function pickTag(tag) {
  activeTags.add(tag);
  qs("#search").value = "";
  hideSuggest();
  renderTagFilters();
  render();
}

function render() {
  const q = qs("#search").value.trim().toLowerCase();
  const filtered = allProjects.filter((p) => {
    if (activeStatus !== "all" && p.status !== activeStatus) return false;
    if (activeTags.size && !(p.tags || []).some((t) => activeTags.has(t))) return false;
    if (!q) return true;
    const hay = [p.title, p.tagline, ...(p.tags || [])].join(" ").toLowerCase();
    return hay.includes(q);
  });
  filtered.sort(SORTERS[sortBy] || SORTERS.updated);

  const grid = qs("#grid");
  const empty = qs("#empty");
  if (filtered.length === 0) {
    grid.style.display = "none";
    empty.style.display = "block";
    empty.querySelector("h2").textContent = allProjects.length === 0 ? "Nothing on the bench yet" : "No matches";
  } else {
    grid.style.display = "grid";
    empty.style.display = "none";
    grid.innerHTML = filtered.map(cardHtml).join("");
  }
}

async function loadProjects() {
  try {
    allProjects = await apiGet("/api/projects");
  } catch (err) {
    allProjects = [];
  }
  renderTagFilters();
  render();
}

qs("#search").addEventListener("input", () => {
  suggestIndex = -1;
  renderSuggest();
  render();
});
qs("#search").addEventListener("focus", renderSuggest);
qs("#search").addEventListener("keydown", (e) => {
  const items = qsa(".search-suggest-item", qs("#searchSuggest"));
  if (e.key === "Escape") return hideSuggest();
  if (!items.length) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    suggestIndex = (suggestIndex + 1) % items.length;
    renderSuggest();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    suggestIndex = (suggestIndex - 1 + items.length) % items.length;
    renderSuggest();
  } else if (e.key === "Enter" && suggestIndex >= 0) {
    e.preventDefault();
    pickTag(items[suggestIndex].dataset.tag);
  }
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-wrap")) hideSuggest();
});
qs("#sortSelect").addEventListener("change", (e) => { sortBy = e.target.value; render(); });

// ---- Segmented filter — sliding indicator ----
const chipGroup = qs("#chipGroup");
const chipIndicator = qs("#chipIndicator");
let indicatorLeft = 0;
let indicatorWidth = 0;
let stopIndicatorLeft = () => {};
let stopIndicatorWidth = () => {};

function moveIndicatorTo(btn, animate) {
  const targetLeft = btn.offsetLeft - chipGroup.clientLeft;
  const targetWidth = btn.offsetWidth;
  stopIndicatorLeft();
  stopIndicatorWidth();
  if (!animate) {
    indicatorLeft = targetLeft;
    indicatorWidth = targetWidth;
    chipIndicator.style.left = `${indicatorLeft}px`;
    chipIndicator.style.width = `${indicatorWidth}px`;
    return;
  }
  stopIndicatorLeft = springTo(() => indicatorLeft, (v) => {
    indicatorLeft = v;
    chipIndicator.style.left = `${v}px`;
  }, targetLeft, { damping: 1, response: 0.32 });
  stopIndicatorWidth = springTo(() => indicatorWidth, (v) => {
    indicatorWidth = v;
    chipIndicator.style.width = `${v}px`;
  }, targetWidth, { damping: 1, response: 0.32 });
}

qsa(".chip-filter").forEach((btn) => {
  btn.addEventListener("click", () => {
    qsa(".chip-filter").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeStatus = btn.dataset.status;
    moveIndicatorTo(btn, true);
    render();
  });
});
moveIndicatorTo(qs(".chip-filter.active"), false);

// ---- Import modal — materializes in/out, interruptible ----
const overlay = qs("#importOverlay");
const modalPanel = overlay.querySelector(".modal");
const dropzone = qs("#dropzone");
const fileInput = qs("#fileInput");
const importMsg = qs("#importMsg");

let overlayV = 0; // 0 = closed, 1 = open — drives opacity + backdrop blur together
let panelScale = 0.94;
let stopOverlayAnim = () => {};
let stopPanelAnim = () => {};

function applyOverlayV(v) {
  overlayV = v;
  overlay.style.opacity = v;
  overlay.style.backdropFilter = `blur(${(16 * v).toFixed(1)}px)`;
  overlay.style.webkitBackdropFilter = overlay.style.backdropFilter;
}
function applyPanelScale(s) {
  panelScale = s;
  modalPanel.style.transform = `scale(${s.toFixed(4)})`;
}

function openImport() {
  overlay.style.display = "flex";
  overlay.classList.add("open");
  importMsg.textContent = "";
  importMsg.className = "modal-msg";
  qs("#closeImport").style.display = "";
  qs("#importDone").style.display = "none";
  stopOverlayAnim();
  stopPanelAnim();
  stopOverlayAnim = springTo(() => overlayV, applyOverlayV, 1, { damping: 1, response: 0.32 });
  stopPanelAnim = springTo(() => panelScale, applyPanelScale, 1, { damping: 0.86, response: 0.32 });
}
function closeImport() {
  fileInput.value = "";
  stopOverlayAnim();
  stopPanelAnim();
  stopOverlayAnim = springTo(() => overlayV, applyOverlayV, 0, {
    damping: 1, response: 0.26,
    onDone: () => { overlay.style.display = "none"; overlay.classList.remove("open"); },
  });
  stopPanelAnim = springTo(() => panelScale, applyPanelScale, 0.94, { damping: 1, response: 0.26 });
}

qs("#openImport").addEventListener("click", openImport);
qs("#emptyImport").addEventListener("click", openImport);
qs("#closeImport").addEventListener("click", closeImport);
overlay.addEventListener("click", (e) => { if (e.target === overlay) closeImport(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && overlay.classList.contains("open")) closeImport();
});

dropzone.addEventListener("click", () => fileInput.click());
["dragenter", "dragover"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add("drag"); })
);
["dragleave", "drop"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove("drag"); })
);
dropzone.addEventListener("drop", (e) => {
  if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files.length) importFiles(fileInput.files);
});

function importFiles(fileList) {
  const files = Array.from(fileList);
  if (files.length === 1) return importSingle(files[0]);
  return importBatch(files);
}

async function importSingle(file) {
  importMsg.className = "modal-msg";
  importMsg.textContent = "Importing…";
  const fd = new FormData();
  fd.append("templateFile", file);
  try {
    const project = await apiSend("/api/projects/import", "POST", fd);
    importMsg.className = "modal-msg ok";
    importMsg.textContent = `Imported "${project.title}" — opening it now…`;
    setTimeout(() => { window.location.href = `/project.html?slug=${encodeURIComponent(project.slug)}`; }, 600);
  } catch (err) {
    importMsg.className = "modal-msg error";
    importMsg.textContent = err.message;
  }
}

async function importBatch(files) {
  importMsg.className = "modal-msg";
  importMsg.innerHTML = files.map((f) => `<div data-file="${escapeHtml(f.name)}">⏳ ${escapeHtml(f.name)}</div>`).join("");
  qs("#closeImport").style.display = "none";
  qs("#importDone").style.display = "none";

  const fd = new FormData();
  files.forEach((f) => fd.append("templateFiles", f));

  try {
    const { results } = await apiSend("/api/projects/import-batch", "POST", fd);
    results.forEach((r) => {
      const row = importMsg.querySelector(`[data-file="${CSS.escape(r.filename)}"]`);
      if (!row) return;
      if (r.ok) {
        row.textContent = `✓ Imported "${r.project.title}"`;
        row.className = "ok";
      } else {
        row.textContent = `✗ ${r.filename} — ${r.error}`;
        row.className = "error";
      }
    });
  } catch (err) {
    importMsg.innerHTML = "";
    importMsg.className = "modal-msg error";
    importMsg.textContent = err.message;
  }
  qs("#importDone").style.display = "";
}

qs("#importDone").addEventListener("click", () => {
  closeImport();
  loadProjects();
});

loadProjects();
