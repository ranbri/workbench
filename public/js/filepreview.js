// File preview for a project's Files panel. Two views over the same set of
// renderers: the row's chevron expands the file *inline*, directly under its
// own name (several rows can be open at once), and clicking the filename
// opens a popup that can additionally fill the page. Handles source code
// (reusing codeblock.js's highlighter), Markdown, CSV, plain text, images,
// video and STL (via stlview.js).
//
// Wrapped in an IIFE: project.html also loads lightbox.js, which declares
// bare top-level `let dragging` / `let pointerId` in shared global scope,
// so a second top-level declaration of either name here would be a
// redeclaration SyntaxError that kills this file.
(function () {
  // Classify by EXTENSION, never by Content-Type. express.static uses
  // mime@1.6.0, which serves .py/.ino/.logql/.alloy as
  // application/octet-stream (all four exist in real uploads/) and .stl
  // as the legacy application/vnd.ms-pki.stl — so the served MIME type
  // can't be trusted for exactly the files we most need to classify.
  const CODE_EXTS = {
    js: "javascript", mjs: "javascript", ts: "typescript", jsx: "jsx", tsx: "tsx",
    py: "python", rb: "ruby", go: "go", rs: "rust", java: "java", kt: "kotlin",
    c: "c", h: "c", cpp: "c++", cc: "c++", hpp: "c++", cs: "c#", swift: "swift",
    php: "php", sh: "shell", bash: "shell", zsh: "shell", fish: "shell",
    json: "json", yaml: "yaml", yml: "yaml", toml: "toml", ini: "ini", cfg: "ini",
    css: "css", scss: "scss", html: "html", xml: "xml", sql: "sql",
    ino: "arduino", pde: "arduino", lua: "lua", pl: "perl", r: "r",
    dockerfile: "dockerfile", makefile: "makefile", logql: "logql", alloy: "alloy",
    gcode: "gcode", nc: "gcode",
  };
  const TEXT_EXTS = new Set(["txt", "log", "text", "env", "gitignore", "conf", "list", "nfo"]);
  const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "svg"]);
  const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);

  function extOf(name) {
    const base = String(name || "").split("/").pop();
    const dot = base.lastIndexOf(".");
    if (dot <= 0) return base.toLowerCase(); // "Makefile", "Dockerfile"
    return base.slice(dot + 1).toLowerCase();
  }

  function typeOf(name) {
    const ext = extOf(name);
    if (ext === "stl") return "stl";
    if (ext === "md" || ext === "markdown") return "markdown";
    if (ext === "csv" || ext === "tsv") return "csv";
    if (IMAGE_EXTS.has(ext)) return "image";
    if (VIDEO_EXTS.has(ext)) return "video";
    if (CODE_EXTS[ext]) return "code";
    if (TEXT_EXTS.has(ext)) return "text";
    return "unknown";
  }

  // ---- Renderers -------------------------------------------------------

  function codeBlockHtml(text, label) {
    // Reuses codeblock.js's highlightCode() (a pure string→HTML function
    // that escapes internally) and its .code-block chrome, so a previewed
    // .py looks identical to a ```py fence inside a step.
    return `<div class="code-block"><div class="code-block-bar">${escapeHtml(label)}</div><pre><code>${highlightCode(text)}</code></pre></div>`;
  }

  function safeHref(url) {
    // Only http(s), root-relative, or in-page — blocks javascript: and
    // data: hrefs coming out of a Markdown link in an untrusted file.
    return /^(https?:\/\/|\/|#|\.\/)/i.test(String(url || "")) ? url : "#";
  }

  function mdInline(escaped) {
    return escaped
      .replace(/`([^`]+)`/g, '<code class="md-code">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) =>
        `<a href="${escapeHtml(safeHref(url))}" target="_blank" rel="noopener">${label}</a>`);
  }

  // Small hand-rolled Markdown renderer — headings, lists, hr, blockquote,
  // inline emphasis/code/links, and fenced code delegated to
  // highlightCode. Everything is escaped before any tag is introduced.
  function markdownHtml(text) {
    const parts = [];
    const FENCE = /```([a-zA-Z0-9_+-]*)[ \t]*\n?([\s\S]*?)```/g;
    let last = 0;
    let m;
    while ((m = FENCE.exec(text))) {
      parts.push({ prose: text.slice(last, m.index) });
      parts.push({ code: m[2].replace(/\n$/, ""), lang: m[1] || "code" });
      last = m.index + m[0].length;
    }
    parts.push({ prose: text.slice(last) });

    let html = "";
    for (const part of parts) {
      if (part.code !== undefined) {
        html += codeBlockHtml(part.code, part.lang);
        continue;
      }
      if (!part.prose.trim()) continue;

      const lines = part.prose.split("\n");
      let listType = null;
      const closeList = () => {
        if (listType) {
          html += listType === "ul" ? "</ul>" : "</ol>";
          listType = null;
        }
      };
      let para = [];
      const flushPara = () => {
        if (para.length) {
          html += `<p>${mdInline(escapeHtml(para.join(" ")))}</p>`;
          para = [];
        }
      };

      for (const raw of lines) {
        const line = raw.replace(/\s+$/, "");
        const heading = line.match(/^(#{1,6})\s+(.*)$/);
        const ul = line.match(/^\s*[-*+]\s+(.*)$/);
        const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
        const quote = line.match(/^>\s?(.*)$/);

        if (!line.trim()) {
          flushPara();
          closeList();
        } else if (heading) {
          flushPara();
          closeList();
          const level = Math.min(heading[1].length + 1, 6); // h1 is the page title
          html += `<h${level} class="md-h">${mdInline(escapeHtml(heading[2]))}</h${level}>`;
        } else if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
          flushPara();
          closeList();
          html += "<hr />";
        } else if (ul || ol) {
          flushPara();
          const want = ul ? "ul" : "ol";
          if (listType !== want) {
            closeList();
            html += want === "ul" ? "<ul>" : "<ol>";
            listType = want;
          }
          html += `<li>${mdInline(escapeHtml((ul || ol)[1]))}</li>`;
        } else if (quote) {
          flushPara();
          closeList();
          html += `<blockquote>${mdInline(escapeHtml(quote[1]))}</blockquote>`;
        } else {
          closeList();
          para.push(line);
        }
      }
      flushPara();
      closeList();
    }
    return `<div class="md-body">${html}</div>`;
  }

  // Quote-aware CSV/TSV parse: handles "a,b" and "" escapes, plus CRLF.
  function parseDelimited(text, delimiter) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += ch;
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === delimiter) {
        row.push(field); field = "";
      } else if (ch === "\n") {
        row.push(field); field = "";
        rows.push(row); row = [];
      } else if (ch !== "\r") {
        field += ch;
      }
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.length && r.some((c) => c.trim() !== ""));
  }

  function csvHtml(text, ext) {
    const rows = parseDelimited(text, ext === "tsv" ? "\t" : ",");
    if (!rows.length) return `<div class="preview-empty">Empty file.</div>`;
    const [head, ...body] = rows;
    const th = head.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
    const tr = body
      .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
      .join("");
    return `<div class="preview-table-wrap"><table class="preview-table"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
  }

  // ---- Panel / state ---------------------------------------------------

  const overlay = qs("#previewOverlay");
  if (!overlay) return; // page without the markup — nothing to wire
  const panel = qs(".preview-panel", overlay);
  const titleEl = qs("#previewTitle", overlay);
  const bodyEl = qs("#previewBody", overlay);
  const dlEl = qs("#previewDownload", overlay);
  const expandBtn = qs("#previewExpand", overlay);
  const closeBtn = qs("#previewClose", overlay);

  const textCache = new Map();
  // Every renderer targets an arbitrary container, because the same file can
  // be shown in the popup *or* inline under its own row — and several inline
  // drawers can be open at once, so STL instances can't be a single global.
  const stlHandles = new Map();
  // Guards a slow fetch writing into a container the user already collapsed
  // (or a popup that's since moved on to a different file): each render
  // stamps a token and bails after every await if it's been superseded.
  let tokenSeq = 0;

  // Same spring choreography as the app's other modals — overlay opacity
  // + backdrop blur on one spring, panel scale 0.94→1 on another. Kept
  // local rather than shared, per theme.js's own note that this is only
  // worth generalizing once two modals in the *same* file need it (and
  // createModalController lives inside theme.js's IIFE, unreachable here).
  let v = 0;
  let scale = 0.94;
  let stopV = () => {};
  let stopScale = () => {};

  function applyV(val) {
    v = val;
    overlay.style.opacity = val;
    overlay.style.backdropFilter = `blur(${(16 * val).toFixed(1)}px)`;
    overlay.style.webkitBackdropFilter = overlay.style.backdropFilter;
  }
  function applyScale(val) {
    scale = val;
    panel.style.transform = `scale(${val.toFixed(4)})`;
  }

  function teardownContainer(container) {
    const stl = stlHandles.get(container);
    if (stl) { stl.dispose(); stlHandles.delete(container); }
    // Stop any playing media before it leaves the DOM, or its audio keeps
    // going after the panel is gone.
    qsa("video, audio", container).forEach((el) => { try { el.pause(); } catch {} el.removeAttribute("src"); });
    delete container.dataset.renderToken;
    container.innerHTML = "";
  }

  function openPanel() {
    overlay.style.display = "flex";
    overlay.classList.add("open");
    stopV(); stopScale();
    stopV = springTo(() => v, applyV, 1, { damping: 1, response: 0.32 });
    stopScale = springTo(() => scale, applyScale, 1, { damping: 0.86, response: 0.32 });
  }

  function closePanel() {
    stopV(); stopScale();
    stopV = springTo(() => v, applyV, 0, {
      damping: 1, response: 0.26,
      onDone: () => {
        overlay.style.display = "none";
        overlay.classList.remove("open");
        panel.classList.remove("expanded");
        teardownContainer(bodyEl);
      },
    });
    stopScale = springTo(() => scale, applyScale, 0.94, { damping: 1, response: 0.26 });
  }

  function setExpanded(on) {
    panel.classList.toggle("expanded", on);
    expandBtn.textContent = on ? "Minimize" : "Expand";
    expandBtn.title = on ? "Back to popup" : "Fill the page";
  }

  async function fetchText(path) {
    if (textCache.has(path)) return textCache.get(path);
    const res = await fetch(path);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const text = await res.text();
    textCache.set(path, text);
    return text;
  }

  // Renders `file` into `container`. Callers own the container's visibility;
  // an STL canvas in particular has to be laid out (not `hidden`) before this
  // runs, since stlview.js sizes itself from clientWidth/clientHeight.
  async function renderFileInto(file, container) {
    const kind = typeOf(file.name);
    const ext = extOf(file.name);
    const path = file.path;

    teardownContainer(container);
    const token = String(++tokenSeq);
    container.dataset.renderToken = token;
    const stale = () => container.dataset.renderToken !== token;
    container.innerHTML = `<div class="preview-empty">Loading…</div>`;

    try {
      if (kind === "unknown") {
        let size = "";
        try {
          const head = await fetch(path, { method: "HEAD" });
          const len = head.headers.get("content-length");
          if (len) size = ` · ${(Number(len) / 1024).toFixed(1)} KB`;
        } catch {}
        if (stale()) return;
        container.innerHTML = `<div class="preview-empty">No preview for <span class="mono">.${escapeHtml(ext)}</span> files${escapeHtml(size)}.<br />Use Download to open it locally.</div>`;
        return;
      }

      if (kind === "image") {
        // <img> only, never <object>/<iframe>: an .svg served same-origin as
        // image/svg+xml would execute embedded script in those, but not here.
        container.innerHTML = `<div class="preview-media"><img src="${escapeHtml(path)}" alt="${escapeHtml(file.name)}" /></div>`;
        return;
      }
      if (kind === "video") {
        container.innerHTML = `<div class="preview-media"><video src="${escapeHtml(path)}" controls preload="metadata"></video></div>`;
        return;
      }
      if (kind === "stl") {
        container.innerHTML = `<div class="preview-stl"><canvas class="preview-stl-canvas"></canvas><div class="preview-caption preview-stl-info">Loading…</div></div>`;
        const buf = await (await fetch(path)).arrayBuffer();
        if (stale()) return;
        const handle = mountStl(qs(".preview-stl-canvas", container), buf);
        stlHandles.set(container, handle);
        qs(".preview-stl-info", container).textContent = handle.ok
          ? `${handle.info} · drag to rotate`
          : "Couldn't read this STL (not valid binary or ASCII STL).";
        return;
      }

      const text = await fetchText(path);
      if (stale()) return;
      if (kind === "markdown") container.innerHTML = markdownHtml(text);
      else if (kind === "csv") container.innerHTML = csvHtml(text, ext);
      else if (kind === "code") container.innerHTML = codeBlockHtml(text, CODE_EXTS[ext] || ext);
      else container.innerHTML = `<pre class="preview-text">${escapeHtml(text)}</pre>`;
    } catch (err) {
      if (stale()) return;
      container.innerHTML = `<div class="preview-empty">Couldn't load this file — ${escapeHtml(err.message || "unknown error")}.</div>`;
    }
  }

  function openPreview(file) {
    titleEl.textContent = file.name;
    dlEl.href = file.path;
    dlEl.setAttribute("download", file.name);
    setExpanded(false);
    openPanel();
    renderFileInto(file, bodyEl);
  }

  expandBtn.addEventListener("click", () => setExpanded(!panel.classList.contains("expanded")));
  closeBtn.addEventListener("click", closePanel);
  overlay.addEventListener("click", (e) => {
    // Click-outside dismisses the popup, but in expanded state there is
    // no meaningful "outside" — the panel is the page.
    if (e.target === overlay && !panel.classList.contains("expanded")) closePanel();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && overlay.classList.contains("open")) closePanel();
  });

  // The inline ("in the page") view: the chevron expands the file directly
  // under its own row. Several rows can be open at once — collapsing one
  // because another was opened would be a surprising way to lose your place
  // in a long file list.
  function toggleInline(btn, file) {
    const row = btn.closest(".file-row");
    const drawer = qs(".file-inline", row);
    if (!drawer) return;
    const open = drawer.hasAttribute("hidden");
    btn.setAttribute("aria-expanded", String(open));
    btn.title = open ? `Hide ${file.name}` : `Show ${file.name} in the page`;
    row.classList.toggle("open", open);
    if (open) {
      drawer.removeAttribute("hidden"); // lay it out before mounting an STL
      renderFileInto(file, drawer);
    } else {
      teardownContainer(drawer);
      drawer.setAttribute("hidden", "");
    }
  }

  function wireFilePreview(files) {
    const fileFor = (el) => files[Number(el.dataset.fileIdx)];
    qsa(".file-item", document).forEach((el) => {
      if (el.dataset.previewWired) return;
      el.dataset.previewWired = "1";
      el.addEventListener("click", (e) => {
        e.preventDefault();
        const file = fileFor(el);
        if (file) openPreview(file);
      });
    });
    qsa(".file-expand", document).forEach((el) => {
      if (el.dataset.previewWired) return;
      el.dataset.previewWired = "1";
      el.addEventListener("click", (e) => {
        e.preventDefault();
        const file = fileFor(el);
        if (file) toggleInline(el, file);
      });
    });
  }

  window.wireFilePreview = wireFilePreview;
})();
