// Owns the light/dark toggle, the skin picker (built-in + server-stored
// custom themes), and the two theme modals (color-picker create + file
// import). Custom themes live server-side now (data/themes.json) — zip
// parsing only exists server-side (adm-zip), so a theme *file* import has
// to go through the server, and once that's true it's simpler for the
// color-picker-created ones to live there too rather than split across
// localStorage and the server.
//
// The initial theme/skin (localStorage, falling back to prefers-color-
// scheme for theme) is applied by an inline script in <head> on each page
// so there's no flash of the wrong look before this loads — that inline
// script only knows the two built-in skin names though, so a custom
// theme's actual colors/fonts get (re-)applied here, slightly after first
// paint. Same trade-off as before: duplicating this module's derivation
// logic into every page's inline <head> script isn't worth it just to
// avoid a brief flash on the less-common custom-theme path.
(function () {
  // The literal defaults from style.css's :root — used as the fallback
  // when a theme overrides these, instead of var(--font-display) /
  // var(--font-mono), which would be self-referential (a custom property
  // can't use itself, even indirectly through its own new value, as its
  // own fallback — CSS treats that as circular and makes the whole
  // declaration compute to invalid).
  const DEFAULT_FONT_DISPLAY = '"Plex Sans", "IBM Plex Sans", ui-sans-serif, system-ui, -apple-system, sans-serif';
  const DEFAULT_FONT_MONO = '"Plex Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

  const CUSTOM_PROPS = [
    "--bg", "--surface", "--surface-raised", "--line", "--line-strong",
    "--ink", "--ink-dim", "--ink-faint", "--orange", "--orange-dim",
    "--cyan", "--flow", "--amber", "--green", "--muted-led", "--danger",
    "--glow-hover", "--custom-bg", "--custom-surface", "--custom-ink",
    "--custom-accent", "--custom-accent2", "--font-display", "--font-hud", "--font-mono",
  ];

  let customThemes = [];
  let editingThemeId = null; // set while the create-modal is being reused to edit an existing theme
  let fontStyleEl = null;

  async function fetchThemes() {
    try { customThemes = await apiGet("/api/themes"); } catch { customThemes = []; }
    populateSkinSelects();
    // Lets themes.html (the dedicated manage-all-themes page) react to a
    // theme created/edited/imported/deleted via the shared modal, without
    // this file needing to know that page exists.
    document.dispatchEvent(new CustomEvent("workbench-themes-changed"));
  }

  function clearCustomOverrides() {
    const style = document.documentElement.style;
    CUSTOM_PROPS.forEach((p) => style.removeProperty(p));
  }

  // The whole point of picking just 5 colors: everything else (raised
  // surfaces, hairlines, dimmed text, dimmed accents) is derived from them
  // with color-mix() at apply time, the same technique already used
  // elsewhere in this stylesheet.
  function applyCustomTheme(theme) {
    const s = document.documentElement.style;
    // A theme's colorsLight is opt-in and per-field — a field left null
    // (every theme saved before this existed) just keeps using the dark
    // value in light mode too, same as before this feature existed.
    const isLight = document.documentElement.dataset.theme === "light";
    const light = theme.colorsLight || {};
    const pick = (field) => (isLight && light[field]) || theme.colors[field];
    s.setProperty("--custom-bg", pick("bg"));
    s.setProperty("--custom-surface", pick("surface"));
    s.setProperty("--custom-ink", pick("ink"));
    s.setProperty("--custom-accent", pick("accent"));
    s.setProperty("--custom-accent2", pick("accent2"));
    // The "higher contrast" toggle (global, applies to any theme) pulls
    // dim/faint text and hairlines closer to full-strength ink instead of
    // the normal blend — same color-mix() technique, just a stronger mix.
    const hc = document.documentElement.dataset.contrast === "high";
    s.setProperty("--bg", "var(--custom-bg)");
    s.setProperty("--surface", "var(--custom-surface)");
    s.setProperty("--surface-raised", "color-mix(in srgb, var(--custom-surface) 88%, var(--custom-ink) 12%)");
    s.setProperty("--line", `color-mix(in srgb, var(--custom-ink) ${hc ? 45 : 16}%, transparent)`);
    s.setProperty("--line-strong", `color-mix(in srgb, var(--custom-ink) ${hc ? 60 : 34}%, transparent)`);
    s.setProperty("--ink", "var(--custom-ink)");
    s.setProperty("--ink-dim", `color-mix(in srgb, var(--custom-ink) ${hc ? 88 : 65}%, var(--custom-bg) ${hc ? 12 : 35}%)`);
    s.setProperty("--ink-faint", `color-mix(in srgb, var(--custom-ink) ${hc ? 72 : 40}%, var(--custom-bg) ${hc ? 28 : 60}%)`);
    s.setProperty("--orange", "var(--custom-accent)");
    s.setProperty("--orange-dim", "color-mix(in srgb, var(--custom-accent) 70%, var(--custom-bg) 30%)");
    s.setProperty("--cyan", "var(--custom-accent2)");
    s.setProperty("--flow", "var(--custom-accent2)");
    // Status colors: a theme can fully own these (statusColors.*) instead
    // of only ever getting a 75%-fixed/25%-ink tint — that fixed-hex
    // default stays as the fallback so themes that don't set this (every
    // theme created before this field existed) look exactly as before.
    const status = theme.statusColors || {};
    s.setProperty("--amber", status.planning || "color-mix(in srgb, #dcab4c 75%, var(--custom-ink) 25%)");
    s.setProperty("--green", status.done || "color-mix(in srgb, #5fcf82 75%, var(--custom-ink) 25%)");
    s.setProperty("--muted-led", "color-mix(in srgb, var(--custom-ink) 45%, var(--custom-bg) 55%)");
    s.setProperty("--danger", status.danger || "color-mix(in srgb, #ff5f6d 75%, var(--custom-ink) 25%)");
    s.setProperty("--glow-hover", theme.glow
      ? "0 0 0 1px color-mix(in srgb, var(--custom-ink) 34%, transparent), 0 10px 28px -12px rgba(0,0,0,.7)"
      : "0 0 0 1px color-mix(in srgb, var(--custom-ink) 34%, transparent), 0 10px 24px -12px rgba(0,0,0,.22)");

    // Fonts: can't know the URL at CSS-author time, so inject @font-face
    // into a <style> tag. Named after the theme's id to avoid collisions
    // between different custom themes' fonts.
    if (!fontStyleEl) {
      fontStyleEl = document.createElement("style");
      fontStyleEl.id = "custom-theme-fonts";
      document.head.appendChild(fontStyleEl);
    }
    let fontCss = "";
    if (theme.fonts && theme.fonts.display) {
      const family = `theme-display-${theme.id}`;
      fontCss += `@font-face { font-family: "${family}"; src: url("${theme.fonts.display}"); font-display: swap; }`;
      s.setProperty("--font-display", `"${family}", ${DEFAULT_FONT_DISPLAY}`);
      s.setProperty("--font-hud", `"${family}", ${DEFAULT_FONT_DISPLAY}`);
    }
    if (theme.fonts && theme.fonts.mono) {
      const family = `theme-mono-${theme.id}`;
      fontCss += `@font-face { font-family: "${family}"; src: url("${theme.fonts.mono}"); font-display: swap; }`;
      s.setProperty("--font-mono", `"${family}", ${DEFAULT_FONT_MONO}`);
    }
    fontStyleEl.textContent = fontCss;
    applyThemeImages(theme);
  }

  // Background texture (fixed, low-opacity, injected/removed as a real DOM
  // node rather than a CSS var — an image needs an element to paint onto)
  // and the sidebar's home-icon chip swap.
  function applyThemeImages(theme) {
    const images = theme.images || {};
    let bgEl = document.getElementById("custom-theme-bg");
    if (images.background) {
      if (!bgEl) {
        bgEl = document.createElement("div");
        bgEl.id = "custom-theme-bg";
        document.body.prepend(bgEl);
      }
      bgEl.style.backgroundImage = `url("${images.background}")`;
    } else if (bgEl) {
      bgEl.remove();
    }
    document.querySelectorAll(".icon-nav-item .chip").forEach((el) => {
      if (images.logo) {
        el.style.backgroundImage = `url("${images.logo}")`;
        el.style.backgroundSize = "cover";
      } else {
        el.style.backgroundImage = "";
        el.style.backgroundSize = "";
      }
    });
  }

  const HERO_COLOR_VARS = { bg: "--custom-bg", surface: "--custom-surface", ink: "--custom-ink", accent: "--custom-accent", accent2: "--custom-accent2" };
  function resolveThemeColor(token) {
    if (HERO_COLOR_VARS[token]) return `var(${HERO_COLOR_VARS[token]})`;
    if (typeof token === "string" && /^#[0-9a-fA-F]{3,8}$/.test(token)) return token;
    return "var(--custom-accent)";
  }

  // One face's inline style text. The calc(-50% + Xpx) pair anchors the
  // face at the scene's center before applying its own offset — the same
  // centering trick .trace-pulse already used for its dot.
  function faceStyle(face, glowEnabled) {
    const fill = resolveThemeColor(face.fill);
    const glow = face.glow ? resolveThemeColor(face.glow) : null;
    let css = `width:${face.w}px;height:${face.h}px;` +
      `transform:translate3d(calc(-50% + ${face.x}px),calc(-50% + ${face.y}px),${face.z}px) rotateX(${face.rx}deg) rotateY(${face.ry}deg) rotateZ(${face.rz}deg);` +
      `background:${fill};`;
    css += face.shape === "circle" ? "border-radius:50%;" : "";
    css += glow ? `border:1px solid ${glow};` : "border:none;";
    css += glow && glowEnabled ? `box-shadow:0 0 10px -2px ${glow};` : "box-shadow:none;";
    return css;
  }

  let defaultChipHtml = null;
  function renderHeroModel(theme) {
    const chip = document.getElementById("hero3dChip");
    if (!chip) return; // homepage only
    if (defaultChipHtml === null) defaultChipHtml = chip.innerHTML;
    const faces = theme && theme.heroModel && theme.heroModel.faces;
    if (!faces || !faces.length) {
      chip.innerHTML = defaultChipHtml;
      return;
    }
    const glowEnabled = theme.glow !== false;
    chip.innerHTML = faces.map((f) => `<div class="hero-model-face" style="${faceStyle(f, glowEnabled)}"></div>`).join("");
  }

  function setSkin(skinId) {
    const custom = customThemes.find((t) => t.id === skinId);
    clearCustomOverrides();
    document.documentElement.dataset.skin = skinId;
    document.documentElement.dataset.glow = custom ? (custom.glow ? "on" : "off") : (skinId === "labnotebook" ? "off" : "on");
    if (custom) applyCustomTheme(custom);
    else applyThemeImages({}); // built-in skins never have images — clear any leftover ones
    renderHeroModel(custom || null);
    localStorage.setItem("workbench-skin", skinId);
    populateSkinSelects();
  }

  function populateSkinSelects() {
    const current = document.documentElement.dataset.skin || "cyberpunk";
    document.querySelectorAll(".skin-select").forEach((select) => {
      Array.from(select.querySelectorAll("option[data-custom]")).forEach((o) => o.remove());
      customThemes.forEach((t) => {
        const opt = document.createElement("option");
        opt.value = t.id;
        opt.textContent = t.name;
        opt.dataset.custom = "1";
        select.appendChild(opt);
      });
      select.value = current;
    });
  }

  // Built-in skins react to data-theme/data-contrast purely via CSS
  // (:root[data-theme="light"], :root[data-contrast="high"] overrides) —
  // only a custom theme (colors baked into an inline style, not a
  // stylesheet rule) needs a JS re-apply to pick up the new mode.
  function reapplyActiveCustomTheme() {
    const active = customThemes.find((t) => t.id === document.documentElement.dataset.skin);
    if (active) applyCustomTheme(active);
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".theme-toggle");
    if (!btn) return;
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("workbench-theme", next);
    reapplyActiveCustomTheme();
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".contrast-toggle");
    if (!btn) return;
    const next = document.documentElement.dataset.contrast === "high" ? "normal" : "high";
    document.documentElement.dataset.contrast = next;
    localStorage.setItem("workbench-contrast", next);
    reapplyActiveCustomTheme();
  });

  document.addEventListener("change", (e) => {
    const select = e.target.closest(".skin-select");
    if (!select) return;
    setSkin(select.value);
  });

  // Generic flyout toggle for the sidebar — any [data-flyout-toggle="id"]
  // button opens the .sidebar-flyout with that id (the nav menu and
  // Settings both use this; Settings' skin-select/theme-toggle are
  // unchanged elements, so the delegated listeners above keep working
  // regardless of where they physically sit). Opening one closes any
  // other open flyout; outside-click and Escape close whatever's open.
  document.addEventListener("click", (e) => {
    const toggle = e.target.closest("[data-flyout-toggle]");
    if (toggle) {
      const flyout = document.getElementById(toggle.dataset.flyoutToggle);
      const wasOpen = flyout && flyout.classList.contains("open");
      document.querySelectorAll(".sidebar-flyout.open").forEach((f) => f.classList.remove("open"));
      if (flyout && !wasOpen) flyout.classList.add("open");
      return;
    }
    document.querySelectorAll(".sidebar-flyout.open").forEach((f) => {
      if (!f.contains(e.target)) f.classList.remove("open");
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    document.querySelectorAll(".sidebar-flyout.open").forEach((f) => f.classList.remove("open"));
  });

  // ---- Shared open/close choreography for this file's two modals: same
  // opacity + backdrop-blur + scale materialize as the project-import
  // modal in main.js, via motion.js's springTo. Kept local to this file
  // rather than shared across files — only worth generalizing once two
  // modals in the *same* file needed the identical dance. ----
  function createModalController(overlayId) {
    let v = 0;
    let scale = 0.94;
    let stopV = () => {};
    let stopScale = () => {};
    const overlay = () => qs(`#${overlayId}`);
    function applyV(val) {
      v = val;
      const el = overlay();
      el.style.opacity = val;
      el.style.backdropFilter = `blur(${(16 * val).toFixed(1)}px)`;
      el.style.webkitBackdropFilter = el.style.backdropFilter;
    }
    function applyScale(val) {
      scale = val;
      qs(".modal", overlay()).style.transform = `scale(${val.toFixed(4)})`;
    }
    function open(onOpen) {
      const el = overlay();
      el.style.display = "flex";
      el.classList.add("open");
      if (onOpen) onOpen();
      stopV(); stopScale();
      stopV = springTo(() => v, applyV, 1, { damping: 1, response: 0.32 });
      stopScale = springTo(() => scale, applyScale, 1, { damping: 0.86, response: 0.32 });
    }
    function close() {
      stopV(); stopScale();
      stopV = springTo(() => v, applyV, 0, {
        damping: 1, response: 0.26,
        onDone: () => { const el = overlay(); el.style.display = "none"; el.classList.remove("open"); },
      });
      stopScale = springTo(() => scale, applyScale, 0.94, { damping: 1, response: 0.26 });
    }
    return { open, close };
  }

  const themeCreateModal = createModalController("themeModalOverlay");
  const themeImportModal = createModalController("importThemeModalOverlay");

  // ---- Create modal (color pickers + optional font file) ----
  function updateThemePreview() {
    const bg = qs("#themeBg").value;
    const surface = qs("#themeSurface").value;
    const ink = qs("#themeInk").value;
    const accent = qs("#themeAccent").value;
    const accent2 = qs("#themeAccent2").value;
    const glow = qs("#themeGlow").checked;
    const card = qs("#themePreviewCard");
    card.style.background = surface;
    card.style.borderColor = accent;
    card.style.color = ink;
    card.style.boxShadow = glow ? `0 0 16px -4px ${accent}` : "none";
    const badge = qs("#themePreviewBadge");
    badge.style.borderColor = accent2;
    badge.style.color = accent2;
    qs("#themePreviewTitle").style.color = ink;
    const btn = qs("#themePreviewBtn");
    btn.style.background = accent;
    btn.style.color = bg;
  }

  function wireThemeCreateModal() {
    const overlay = qs("#themeModalOverlay");
    if (!overlay) return;
    qsa("#themeBg, #themeSurface, #themeInk, #themeAccent, #themeAccent2, #themeGlow", overlay)
      .forEach((el) => el.addEventListener("input", updateThemePreview));
    qs("#closeThemeModal", overlay).addEventListener("click", themeCreateModal.close);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) themeCreateModal.close(); });
    qs("#themeStatusColorsToggle", overlay).addEventListener("change", (e) => {
      qs("#themeStatusColorsRow", overlay).style.display = e.target.checked ? "" : "none";
    });
    qs("#themeLightColorsToggle", overlay).addEventListener("change", (e) => {
      qs("#themeLightColorsRow", overlay).style.display = e.target.checked ? "" : "none";
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && overlay.classList.contains("open")) themeCreateModal.close();
    });
    qs("#saveThemeBtn", overlay).addEventListener("click", async () => {
      const name = qs("#themeName").value.trim();
      const msg = qs("#themeModalMsg");
      msg.className = "modal-msg";
      msg.textContent = "";
      if (!name) { msg.className = "modal-msg error"; msg.textContent = "Give it a name."; return; }

      const fd = new FormData();
      fd.append("name", name);
      fd.append("glow", qs("#themeGlow").checked ? "true" : "false");
      fd.append("colors", JSON.stringify({
        bg: qs("#themeBg").value, surface: qs("#themeSurface").value, ink: qs("#themeInk").value,
        accent: qs("#themeAccent").value, accent2: qs("#themeAccent2").value,
      }));
      fd.append("statusColors", JSON.stringify(qs("#themeStatusColorsToggle").checked ? {
        planning: qs("#themePlanningColor").value, done: qs("#themeDoneColor").value, danger: qs("#themeDangerColor").value,
      } : {}));
      fd.append("colorsLight", JSON.stringify(qs("#themeLightColorsToggle").checked ? {
        bg: qs("#themeLightBg").value, surface: qs("#themeLightSurface").value, ink: qs("#themeLightInk").value,
        accent: qs("#themeLightAccent").value, accent2: qs("#themeLightAccent2").value,
      } : {}));
      const fontFile = qs("#themeFontFile").files[0];
      if (fontFile) fd.append("fontFile", fontFile);
      const backgroundFile = qs("#themeBackgroundFile").files[0];
      if (backgroundFile) fd.append("backgroundFile", backgroundFile);
      const logoFile = qs("#themeLogoFile").files[0];
      if (logoFile) fd.append("logoFile", logoFile);

      try {
        const theme = editingThemeId
          ? await apiSend(`/api/themes/${encodeURIComponent(editingThemeId)}`, "PATCH", fd)
          : await apiSend("/api/themes", "POST", fd);
        editingThemeId = null;
        await fetchThemes();
        setSkin(theme.id);
        themeCreateModal.close();
      } catch (err) {
        msg.className = "modal-msg error";
        msg.textContent = err.message;
      }
    });
  }

  function resetThemeModalChrome() {
    qs("#themeModalOverlay h3").textContent = editingThemeId ? "Edit theme" : "Create a theme";
    qs("#saveThemeBtn").textContent = editingThemeId ? "Save changes" : "Create theme";
  }

  function openThemeCreateModal() {
    editingThemeId = null;
    qs("#themeModalMsg").textContent = "";
    qs("#themeModalMsg").className = "modal-msg";
    qs("#themeName").value = "";
    qs("#themeBg").value = "#0b0f14";
    qs("#themeSurface").value = "#161d26";
    qs("#themeInk").value = "#eef2f5";
    qs("#themeAccent").value = "#ff8a3d";
    qs("#themeAccent2").value = "#35d9e0";
    qs("#themeGlow").checked = true;
    qs("#themeLightColorsToggle").checked = false;
    qs("#themeLightColorsRow").style.display = "none";
    qs("#themeLightBg").value = "#e9e7ee";
    qs("#themeLightSurface").value = "#f3f1f7";
    qs("#themeLightInk").value = "#150c1f";
    qs("#themeLightAccent").value = "#7a1fe0";
    qs("#themeLightAccent2").value = "#0a8fa0";
    qs("#themeStatusColorsToggle").checked = false;
    qs("#themeStatusColorsRow").style.display = "none";
    qs("#themePlanningColor").value = "#dcab4c";
    qs("#themeDoneColor").value = "#5fcf82";
    qs("#themeDangerColor").value = "#ff5f6d";
    qs("#themeFontFile").value = "";
    qs("#themeBackgroundFile").value = "";
    qs("#themeLogoFile").value = "";
    resetThemeModalChrome();
    themeCreateModal.open(updateThemePreview);
  }

  function openThemeEditModal(theme) {
    editingThemeId = theme.id;
    qs("#themeModalMsg").textContent = "";
    qs("#themeModalMsg").className = "modal-msg";
    qs("#themeName").value = theme.name;
    qs("#themeBg").value = theme.colors.bg;
    qs("#themeSurface").value = theme.colors.surface;
    qs("#themeInk").value = theme.colors.ink;
    qs("#themeAccent").value = theme.colors.accent;
    qs("#themeAccent2").value = theme.colors.accent2;
    qs("#themeGlow").checked = theme.glow;
    const light = theme.colorsLight || {};
    const hasLightOverride = !!(light.bg || light.surface || light.ink || light.accent || light.accent2);
    qs("#themeLightColorsToggle").checked = hasLightOverride;
    qs("#themeLightColorsRow").style.display = hasLightOverride ? "" : "none";
    qs("#themeLightBg").value = light.bg || "#e9e7ee";
    qs("#themeLightSurface").value = light.surface || "#f3f1f7";
    qs("#themeLightInk").value = light.ink || "#150c1f";
    qs("#themeLightAccent").value = light.accent || "#7a1fe0";
    qs("#themeLightAccent2").value = light.accent2 || "#0a8fa0";
    const status = theme.statusColors || {};
    const hasStatusOverride = !!(status.planning || status.done || status.danger);
    qs("#themeStatusColorsToggle").checked = hasStatusOverride;
    qs("#themeStatusColorsRow").style.display = hasStatusOverride ? "" : "none";
    qs("#themePlanningColor").value = status.planning || "#dcab4c";
    qs("#themeDoneColor").value = status.done || "#5fcf82";
    qs("#themeDangerColor").value = status.danger || "#ff5f6d";
    qs("#themeFontFile").value = "";
    qs("#themeBackgroundFile").value = "";
    qs("#themeLogoFile").value = "";
    resetThemeModalChrome();
    themeCreateModal.open(updateThemePreview);
  }

  // ---- Import modal (drop a .json/.zip theme file) ----
  function wireThemeImportModal() {
    const overlay = qs("#importThemeModalOverlay");
    if (!overlay) return;
    const dropzone = qs("#themeDropzone", overlay);
    const fileInput = qs("#themeFileInput", overlay);
    const msg = qs("#importThemeMsg", overlay);

    qs("#closeImportThemeModal", overlay).addEventListener("click", themeImportModal.close);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) themeImportModal.close(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && overlay.classList.contains("open")) themeImportModal.close();
    });

    dropzone.addEventListener("click", () => fileInput.click());
    ["dragenter", "dragover"].forEach((evt) => dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add("drag"); }));
    ["dragleave", "drop"].forEach((evt) => dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove("drag"); }));
    dropzone.addEventListener("drop", (e) => { if (e.dataTransfer.files[0]) importThemeFile(e.dataTransfer.files[0]); });
    fileInput.addEventListener("change", () => { if (fileInput.files[0]) importThemeFile(fileInput.files[0]); });

    async function importThemeFile(file) {
      msg.className = "modal-msg";
      msg.textContent = "Importing…";
      const fd = new FormData();
      fd.append("themeFile", file);
      try {
        const theme = await apiSend("/api/themes/import", "POST", fd);
        await fetchThemes();
        setSkin(theme.id);
        msg.className = "modal-msg ok";
        msg.textContent = `Imported "${theme.name}".`;
        setTimeout(themeImportModal.close, 500);
      } catch (err) {
        msg.className = "modal-msg error";
        msg.textContent = err.message;
      }
    }
  }

  function openThemeImportModal() {
    qs("#importThemeMsg").textContent = "";
    qs("#importThemeMsg").className = "modal-msg";
    qs("#themeFileInput").value = "";
    themeImportModal.open();
  }

  document.addEventListener("DOMContentLoaded", async () => {
    wireThemeCreateModal();
    wireThemeImportModal();

    await fetchThemes();
    const active = customThemes.find((t) => t.id === document.documentElement.dataset.skin);
    if (active) {
      document.documentElement.dataset.glow = active.glow ? "on" : "off";
      applyCustomTheme(active);
    }
    renderHeroModel(active || null);
  });

  // A small public surface for themes.html — the dedicated "manage all
  // themes" page — to reuse this file's already-tested modal/switching
  // logic rather than duplicating it. Everything else here stays private.
  window.WorkbenchThemes = {
    fetchThemes,
    getCustomThemes: () => customThemes,
    setSkin,
    openThemeCreateModal,
    openThemeEditModal,
    openThemeImportModal,
  };
})();
