// The dedicated "manage all themes" page — replaces the edit/delete icon
// buttons that used to sit next to the header dropdown (too cramped to be
// usable). Reuses theme.js's already-tested modal/switching logic via
// window.WorkbenchThemes rather than duplicating it.

// Real values from style.css's :root / :root[data-skin="labnotebook"] —
// not guessed, so the swatches are accurate.
const BUILTIN_SKINS = [
  { id: "cyberpunk", name: "Cyberpunk", colors: { bg: "#060309", surface: "#0c0714", ink: "#f1eefc", accent: "#9b4dff", accent2: "#2be9ff" } },
  { id: "labnotebook", name: "Lab Notebook", colors: { bg: "#10161d", surface: "#1a232c", ink: "#e9e4d8", accent: "#c97a3f", accent2: "#52a89f" } },
];

function themeSwatchHtml(colors) {
  return `<div class="theme-swatch">${["bg", "surface", "ink", "accent", "accent2"]
    .map((k) => `<span style="background:${escapeHtml(colors[k] || "transparent")}"></span>`).join("")}</div>`;
}

function themeRowHtml(theme, isBuiltin) {
  const active = document.documentElement.dataset.skin === theme.id;
  const actions = isBuiltin
    ? `<button type="button" class="btn theme-row-btn" data-apply="${theme.id}">Apply</button>`
    : `
      <button type="button" class="btn theme-row-btn" data-apply="${theme.id}">Apply</button>
      <button type="button" class="btn theme-row-btn" data-edit="${theme.id}">Edit</button>
      <a class="btn theme-row-btn" href="/api/themes/${encodeURIComponent(theme.id)}/export" download>Export</a>
      <button type="button" class="btn theme-row-btn" data-delete="${theme.id}">Delete</button>`;
  return `
    <div class="parts-row${active ? " theme-row-active" : ""}" data-id="${theme.id}">
      ${themeSwatchHtml(theme.colors)}
      <div class="parts-row-main">
        <div class="parts-row-name">${escapeHtml(theme.name)}${active ? ' <span class="hint">· active</span>' : ""}</div>
      </div>
      ${actions}
    </div>`;
}

function renderThemesPage() {
  const customThemes = window.WorkbenchThemes.getCustomThemes();
  qs("#builtinThemeList").innerHTML = BUILTIN_SKINS.map((s) => themeRowHtml(s, true)).join("");
  qs("#customThemeList").innerHTML = customThemes.length
    ? customThemes.map((t) => themeRowHtml(t, false)).join("")
    : `<div class="parts-empty">No custom themes yet — create or import one below.</div>`;
}

// Fires after any create/edit/import/delete goes through the shared modal
// in theme.js, so this page's list stays in sync without polling.
document.addEventListener("workbench-themes-changed", renderThemesPage);

document.addEventListener("click", async (e) => {
  const applyBtn = e.target.closest("[data-apply]");
  if (applyBtn) {
    window.WorkbenchThemes.setSkin(applyBtn.dataset.apply);
    renderThemesPage(); // setSkin() doesn't change the theme list, just the active one — render directly for the "· active" tag to move
    return;
  }
  const editBtn = e.target.closest("[data-edit]");
  if (editBtn) {
    const theme = window.WorkbenchThemes.getCustomThemes().find((t) => t.id === editBtn.dataset.edit);
    if (theme) window.WorkbenchThemes.openThemeEditModal(theme);
    return;
  }
  const deleteBtn = e.target.closest("[data-delete]");
  if (deleteBtn) {
    if (!confirm("Delete this theme? This can't be undone.")) return;
    const id = deleteBtn.dataset.delete;
    try {
      await apiSend(`/api/themes/${encodeURIComponent(id)}`, "DELETE");
      if (document.documentElement.dataset.skin === id) window.WorkbenchThemes.setSkin("cyberpunk");
      await window.WorkbenchThemes.fetchThemes();
    } catch (err) {
      alert(err.message);
    }
  }
});

qs("#newThemeBtn").addEventListener("click", () => window.WorkbenchThemes.openThemeCreateModal());
qs("#importThemeBtn").addEventListener("click", () => window.WorkbenchThemes.openThemeImportModal());

window.WorkbenchThemes.fetchThemes().then(renderThemesPage);
