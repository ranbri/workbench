const slug = new URLSearchParams(window.location.search).get("slug");
const content = qs("#content");

let inventoryParts = []; // GET /api/parts, for matching a material to its inventory image
let catalogParts = []; // GET /api/catalog, the prebuilt reference list — a fallback when a material was never marked "used"

// A material's own inventory part (once it's been marked "used") always
// wins; the prebuilt catalog fills in a reference photo/pinout even before
// that, so the popover has something to show the very first time.
function findPartVisual(name) {
  const needle = String(name || "").trim().toLowerCase();
  const invPart = inventoryParts.find((p) => p.name.trim().toLowerCase() === needle) || null;
  const catalogPart = catalogParts.find((c) => c.name.trim().toLowerCase() === needle) || null;
  return {
    image: (invPart && invPart.image) || (catalogPart && catalogPart.photo) || null,
    pinout: (invPart && invPart.pinout) || (catalogPart && catalogPart.pinout) || null,
  };
}

function section(title, innerHtml) {
  return `<div class="panel hud-frame"><h2>${escapeHtml(title)}</h2>${innerHtml}</div>`;
}

// A project with a gallery gets a swipeable multi-image strip; one with just
// a cover image keeps today's single, plain <img> — same markup as before,
// so nothing about existing projects changes.
function renderMedia(images) {
  if (!images.length) return "";
  if (images.length === 1) {
    return `<img class="project-cover zoomable" src="${escapeHtml(images[0])}" alt="" />`;
  }
  const slides = images.map((img) => `<div class="gallery-slide"><img class="zoomable" src="${escapeHtml(img)}" alt="" loading="lazy" /></div>`).join("");
  const dots = images.map((_, i) => `<button type="button" class="gallery-dot${i === 0 ? " active" : ""}" aria-label="Image ${i + 1}"></button>`).join("");
  return `<div class="gallery" id="gallery"><div class="gallery-track">${slides}</div><div class="gallery-dots">${dots}</div></div>`;
}

let materialsData = []; // current project's materials, index-aligned with data-material-idx

function renderBom(materials) {
  if (!materials.length) return "";
  const rows = materials.map((m, i) => `
    <tr data-material-idx="${i}">
      <td class="qty">${escapeHtml(m.qty)}</td>
      <td>${escapeHtml(m.name)}</td>
      <td>${escapeHtml(m.notes || "")}</td>
      <td>${m.link ? `<a href="${escapeHtml(m.link)}" target="_blank" rel="noopener">source ↗</a>` : ""}</td>
    </tr>`).join("");
  return section("Bill of Materials", `
    <table class="bom">
      <thead><tr><th>Qty</th><th>Item</th><th>Notes</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`);
}

let stepsData = []; // current steps, each tagged with a stable _idx (original order)

function stepHtml(s) {
  const images = (s.images || []).map((img) => `
    <div class="step-image-item">
      <img class="step-image zoomable" src="${escapeHtml(img)}" alt="" loading="lazy" />
      <a class="step-image-download" href="${escapeHtml(img)}" download title="Download image">⬇</a>
    </div>`).join("");
  const contentHtml = s.content ? `<div class="step-content">${renderContentWithCode(s.content)}</div>` : "";
  return `
    <div class="step${s.done ? " step-done" : ""}" data-step-idx="${s._idx}">
      <button type="button" class="step-drag-handle" title="Drag to reorder" aria-label="Drag to reorder">⠿</button>
      <label class="step-check" title="${s.done ? "Mark as not done" : "Mark as done"}">
        <input type="checkbox" class="step-check-input" data-step-idx="${s._idx}" ${s.done ? "checked" : ""} />
        <span class="step-num mono${s.done ? " step-num-done" : ""}">${s.done ? "✓" : s._idx + 1}</span>
      </label>
      <div class="step-body">
        ${s.title ? `<div class="step-title">${escapeHtml(s.title)}</div>` : ""}
        ${contentHtml}
        ${images ? `<div class="step-images">${images}</div>` : ""}
      </div>
    </div>`;
}

function renderStepsList() {
  const sorted = [...stepsData].sort((a, b) => (a.done === b.done ? a._idx - b._idx : a.done ? 1 : -1));
  return sorted.map(stepHtml).join("");
}

function renderSteps(steps) {
  if (!steps.length) return "";
  stepsData = steps.map((s, i) => ({
    ...s,
    // Projects stored before the images[] field existed still have the old
    // singular `image` on disk (normalizeTemplate only back-fills this on
    // write, not on read) — fall back so their step image isn't lost.
    images: (s.images && s.images.length) ? s.images : (s.image ? [s.image] : []),
    _idx: i,
  }));
  return section("Instructions", `<div class="steps" id="stepsList">${renderStepsList()}</div>`);
}

function reRenderSteps() {
  const container = qs("#stepsList");
  if (!container) return;
  const oldRects = {};
  qsa(".step", container).forEach((el) => { oldRects[el.dataset.stepIdx] = el.getBoundingClientRect(); });

  container.innerHTML = renderStepsList();
  wireLightbox(container);

  qsa(".step", container).forEach((el) => {
    const old = oldRects[el.dataset.stepIdx];
    if (!old) return;
    const deltaY = old.top - el.getBoundingClientRect().top;
    if (Math.abs(deltaY) < 1) return;
    let progress = 0;
    springTo(() => progress, (v) => {
      progress = v;
      el.style.transform = `translateY(${(deltaY * (1 - v)).toFixed(1)}px)`;
    }, 1, { damping: 1, response: 0.4, onDone: () => { el.style.transform = ""; } });
  });
}

function wireStepsList() {
  const container = qs("#stepsList");
  if (!container) return;
  container.addEventListener("change", (e) => {
    const input = e.target.closest(".step-check-input");
    if (!input) return;
    toggleStepDone(Number(input.dataset.stepIdx), input.checked);
  });
}

// ---- Manual drag-to-reorder — independent of the auto-sink-when-checked
// behavior above. A grip handle (not the whole row) is the only drag
// target, so the checkbox/images/links stay exactly as interactive as
// before. Adjacent-swap-on-cross using real measured heights (steps vary a
// lot — text vs. code vs. images), same "1:1 while under the pointer,
// settle via the existing FLIP on release" convention as the lightbox and
// gallery drags. ----
function wireStepDrag() {
  const container = qs("#stepsList");
  if (!container) return;

  const GAP = 22; // matches .steps { gap: 22px }
  let draggingIdx = null;
  let pointerId = null;
  let startY = 0;
  let order = []; // _idx values, current visual sequence, mutated as it swaps
  let originalTop = {}; // _idx -> rect.top at drag start
  let heights = {}; // _idx -> rect.height at drag start
  let shiftY = {}; // _idx -> currently-applied translateY for non-dragged steps

  function elFor(idx) {
    return qs(`.step[data-step-idx="${idx}"]`, container);
  }
  function centerOf(idx) {
    return originalTop[idx] + (shiftY[idx] || 0) + heights[idx] / 2;
  }
  function recomputeShifts() {
    let top = originalTop[order[0]];
    order.forEach((idx) => {
      if (idx !== draggingIdx) {
        shiftY[idx] = top - originalTop[idx];
        const el = elFor(idx);
        if (el) {
          el.style.transition = REDUCE_MOTION ? "" : "transform 150ms ease-out";
          el.style.transform = shiftY[idx] ? `translateY(${shiftY[idx]}px)` : "";
        }
      }
      top += heights[idx] + GAP;
    });
  }

  container.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest(".step-drag-handle");
    if (!handle) return;
    const stepEl = handle.closest(".step");
    if (!stepEl) return;

    draggingIdx = Number(stepEl.dataset.stepIdx);
    pointerId = e.pointerId;
    stepEl.setPointerCapture(pointerId);
    startY = e.clientY;

    // A pending checkbox-triggered reorder firing mid-drag would blow away
    // the DOM being dragged — cancel any of those.
    Object.values(reorderTimers).forEach(clearTimeout);

    order = qsa(".step", container).map((el) => Number(el.dataset.stepIdx));
    originalTop = {};
    heights = {};
    shiftY = {};
    qsa(".step", container).forEach((el) => {
      const idx = Number(el.dataset.stepIdx);
      const rect = el.getBoundingClientRect();
      originalTop[idx] = rect.top;
      heights[idx] = rect.height;
      shiftY[idx] = 0;
    });

    stepEl.classList.add("step-dragging");
  });

  container.addEventListener("pointermove", (e) => {
    if (draggingIdx === null || e.pointerId !== pointerId) return;
    const deltaY = e.clientY - startY;
    const el = elFor(draggingIdx);
    if (el) el.style.transform = `translateY(${deltaY}px)`;

    const draggedCenter = originalTop[draggingIdx] + deltaY + heights[draggingIdx] / 2;
    let pos = order.indexOf(draggingIdx);

    while (pos > 0 && draggedCenter < centerOf(order[pos - 1])) {
      [order[pos], order[pos - 1]] = [order[pos - 1], order[pos]];
      pos--;
    }
    while (pos < order.length - 1 && draggedCenter > centerOf(order[pos + 1])) {
      [order[pos], order[pos + 1]] = [order[pos + 1], order[pos]];
      pos++;
    }
    recomputeShifts();
  });

  function endDrag(e) {
    if (draggingIdx === null || e.pointerId !== pointerId) return;
    const el = elFor(draggingIdx);
    if (el) {
      try { el.releasePointerCapture(pointerId); } catch {}
      el.classList.remove("step-dragging");
      el.style.transform = "";
    }
    qsa(".step", container).forEach((stepEl) => {
      stepEl.style.transition = "";
      stepEl.style.transform = "";
    });

    const finalOrder = order.slice();
    draggingIdx = null;
    pointerId = null;

    // Renumber _idx to match the drag, then let the existing FLIP-based
    // re-render (reRenderSteps) settle everything — no bespoke release
    // animation needed. One accepted edge case: renderStepsList() always
    // sorts done-below-open regardless of _idx, so dragging a done step
    // above open ones (or vice versa) snaps to the correct group here,
    // consistent with "done steps always sink" already being a hard rule.
    const bySlot = {};
    stepsData.forEach((s) => { bySlot[s._idx] = s; });
    finalOrder.forEach((idx, newIdx) => { bySlot[idx]._newIdx = newIdx; });
    stepsData.forEach((s) => { s._idx = s._newIdx; delete s._newIdx; });
    reRenderSteps();
    persistStepOrder(finalOrder);
  }
  container.addEventListener("pointerup", endDrag);
  container.addEventListener("pointercancel", endDrag);
}

async function persistStepOrder(order) {
  try {
    await apiSendJson(`/api/projects/${encodeURIComponent(slug)}/steps/reorder`, "PATCH", { order });
  } catch (err) {
    alert(err.message);
    // The drag already renumbered several steps' _idx — refetch rather
    // than try to hand-unwind the permutation, so client and server can't
    // drift out of sync after a failed save.
    const fresh = await apiGet(`/api/projects/${encodeURIComponent(slug)}`).catch(() => null);
    if (fresh) {
      stepsData = fresh.steps.map((s, i) => ({
        ...s,
        images: (s.images && s.images.length) ? s.images : (s.image ? [s.image] : []),
        _idx: i,
      }));
      reRenderSteps();
    }
  }
}

const reorderTimers = {};

async function toggleStepDone(idx, done) {
  const step = stepsData.find((s) => s._idx === idx);
  if (!step) return;
  const previous = step.done;
  step.done = done;

  // Show the strikethrough/checkmark immediately, but delay the actual
  // reorder — sinking the step out from under the cursor the instant it's
  // checked reads as the list yanking itself away, not settling. Todo-list
  // apps (Things, Todoist) give the same beat before sinking a done item.
  const el = qs(`.step[data-step-idx="${idx}"]`);
  if (el) {
    el.classList.toggle("step-done", done);
    const badge = qs(".step-num", el);
    if (badge) {
      badge.classList.toggle("step-num-done", done);
      badge.textContent = done ? "✓" : String(idx + 1);
    }
  }
  clearTimeout(reorderTimers[idx]);
  reorderTimers[idx] = setTimeout(reRenderSteps, 550);

  try {
    const ordered = [...stepsData].sort((a, b) => a._idx - b._idx).map((s) => ({ done: s.done }));
    await apiSendJson(`/api/projects/${encodeURIComponent(slug)}/steps`, "PATCH", { steps: ordered });
  } catch (err) {
    step.done = previous;
    clearTimeout(reorderTimers[idx]);
    reRenderSteps();
    alert(err.message);
  }
}

function renderQA(qa) {
  if (!qa.length) return "";
  const items = qa.map((item) => `
    <div class="qa-item">
      <div class="qa-q">${escapeHtml(item.q)}</div>
      ${item.a ? `<div class="qa-a">${escapeHtml(item.a)}</div>` : ""}
    </div>`).join("");
  return section("Q&A", items);
}

function renderNotes(notes) {
  if (!notes.length) return "";
  const items = notes.map((n) => `<div class="note-item">${escapeHtml(n)}</div>`).join("");
  return section("Notes", `<div class="notes-list">${items}</div>`);
}

function renderLinks(links) {
  if (!links.length) return "";
  const items = links.map((l) => `
    <a class="link-item" href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label || l.url)}</a>`).join("");
  return section("Links", `<div class="links-list">${items}</div>`);
}

function renderFiles(files) {
  if (!files.length) return "";
  // Three affordances per row, all wired in filepreview.js: the leading
  // chevron expands the file inline below its own name, the filename opens
  // the popup preview, and the trailing ⬇ downloads — same body-previews/
  // button-downloads split a step image already uses.
  const items = files.map((f, i) => `
    <div class="file-row">
      <div class="file-row-head">
        <button type="button" class="file-expand" data-file-idx="${i}" aria-expanded="false" title="Show ${escapeHtml(f.name)} in the page">
          <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 5 L13 10 L7.5 15"/></svg>
        </button>
        <button type="button" class="file-item" data-file-idx="${i}" title="Preview ${escapeHtml(f.name)} in a popup">${escapeHtml(f.name)}</button>
        <a class="file-download" href="${escapeHtml(f.path)}" download title="Download ${escapeHtml(f.name)}">⬇</a>
      </div>
      <div class="file-inline" data-file-inline="${i}" hidden></div>
    </div>`).join("");
  return section("Files", `<div class="files-list">${items}</div>`);
}

async function load() {
  if (!slug) {
    content.innerHTML = `<div class="empty-state"><h2>No project specified</h2><p><a href="/">Back to all projects</a></p></div>`;
    return;
  }
  let p;
  try {
    p = await apiGet(`/api/projects/${encodeURIComponent(slug)}`);
  } catch (err) {
    content.innerHTML = `<div class="empty-state"><h2>Couldn't find that project</h2><p>${escapeHtml(err.message)}</p></div>`;
    return;
  }
  inventoryParts = await apiGet("/api/parts").catch(() => []);
  catalogParts = await apiGet("/api/catalog").catch(() => []);

  document.title = `${p.title} — Workbench`;
  const meta = statusMeta(p.status);
  materialsData = p.materials || [];

  const tags = (p.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("");
  const media = (p.images && p.images.length) ? p.images : (p.coverImage ? [p.coverImage] : []);

  content.innerHTML = `
    <div class="project-head">
      <div>
        <div class="status-pill"><span class="gauge ${meta.gauge}"></span><span class="status-label">${meta.label}</span></div>
        <h1>${escapeHtml(p.title)}</h1>
        ${p.tagline ? `<p class="project-tagline">${escapeHtml(p.tagline)}</p>` : ""}
        <div class="tag-row">${tags}</div>
      </div>
      <div id="headerActions">
        <a class="btn" href="/new.html?slug=${encodeURIComponent(p.slug)}"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 3.5l3 3-9 9-3.5 1 1-3.5z"/></svg>Edit</a>
        <a class="btn" href="/api/projects/${encodeURIComponent(p.slug)}/export"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3v9M6.5 9l3.5 3.5L13.5 9"/><line x1="4" y1="16" x2="16" y2="16"/></svg>Export</a>
        <button class="btn btn-danger" id="deleteBtn"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h12M8 6V4.5h4V6M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6"/></svg>Delete</button>
      </div>
    </div>
    ${renderMedia(media)}
    ${p.description ? section("Overview", `<div class="description-text">${escapeHtml(p.description)}</div>`) : ""}
    ${renderBom(p.materials)}
    ${renderCircuit(p.circuit)}
    ${renderSteps(p.steps)}
    ${renderQA(p.qa)}
    ${renderNotes(p.notes)}
    ${renderLinks(p.links)}
    ${renderFiles(p.files)}
  `;

  qs("#deleteBtn").addEventListener("click", () => removeProject(p.slug, p.title));
  wireLightbox();
  wireStepsList();
  wireStepDrag();
  wireBom();
  wireFilePreview(p.files || []);
  if (p.circuit && p.circuit.nodes && p.circuit.nodes.length) wireCircuit(p.circuit, p.slug);
  if (media.length > 1) wireGallery(media);
  enhanceTraces();
  refreshSectionRail();
}

// ---- Gallery — 1:1 drag, momentum flick-to-advance, tap opens the lightbox ----
function wireGallery(images) {
  const galleryEl = qs("#gallery");
  const track = qs(".gallery-track", galleryEl);
  const dots = qsa(".gallery-dot", galleryEl);
  let width = galleryEl.clientWidth;
  let index = 0;
  let trackX = 0;
  let stopTrack = () => {};
  let dragging = false;
  let pointerId = null;
  let dragStartX = 0;
  let baseX = 0;
  const history = [];

  function applyTrack(x) {
    trackX = x;
    track.style.transform = `translateX(${x}px)`;
  }
  function goTo(i, velocity) {
    index = Math.max(0, Math.min(images.length - 1, i));
    stopTrack();
    stopTrack = springTo(() => trackX, applyTrack, -index * width, { damping: 1, response: 0.4, velocity: velocity || 0 });
    dots.forEach((d, di) => d.classList.toggle("active", di === index));
  }

  galleryEl.addEventListener("pointerdown", (e) => {
    dragging = true;
    pointerId = e.pointerId;
    galleryEl.setPointerCapture(pointerId);
    stopTrack();
    dragStartX = e.clientX;
    baseX = trackX;
    history.length = 0;
    history.push({ x: e.clientX, t: e.timeStamp });
  });
  galleryEl.addEventListener("pointermove", (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    let dx = baseX + (e.clientX - dragStartX);
    const min = -(images.length - 1) * width;
    if (dx > 0) dx = rubberband(dx, width);
    if (dx < min) dx = min - rubberband(min - dx, width);
    applyTrack(dx);
    history.push({ x: e.clientX, t: e.timeStamp });
    if (history.length > 5) history.shift();
  });
  function endDrag(e) {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    try { galleryEl.releasePointerCapture(pointerId); } catch {}

    const first = history[0];
    const last = history[history.length - 1];
    const totalMove = last ? Math.abs(last.x - first.x) : 0;
    if (totalMove < 6) {
      // e.target is the *capturing* element (galleryEl) for every pointer
      // event once setPointerCapture is active, not whatever's visually
      // under the pointer — closest() only walks up, so it could never
      // find the image through that. Hit-test by coordinate instead.
      const real = document.elementFromPoint(e.clientX, e.clientY);
      const img = real && real.tagName === "IMG" ? real : null;
      if (img) openLightbox(img.src, img);
      applyTrack(-index * width);
      return;
    }
    const dt = last && first ? (last.t - first.t) / 1000 : 0;
    const velocity = dt > 0 ? (last.x - first.x) / dt : 0;
    const projected = trackX + project(velocity);
    goTo(Math.round(-projected / width), velocity);
  }
  galleryEl.addEventListener("pointerup", endDrag);
  galleryEl.addEventListener("pointercancel", endDrag);

  dots.forEach((d, i) => d.addEventListener("click", () => goTo(i)));
  window.addEventListener("resize", () => { width = galleryEl.clientWidth; applyTrack(-index * width); });

  applyTrack(0);
}

// ---- Material popover — click a BOM row to mark it used or queue a buy ----
const materialPopover = qs("#materialPopover");
let materialPopoverIdx = null;
let mpV = 0;
let mpScale = 0.92;
let stopMpV = () => {};
let stopMpScale = () => {};

function applyMpV(v) {
  mpV = v;
  materialPopover.style.opacity = v;
}
function applyMpScale(v) {
  mpScale = v;
  materialPopover.style.transform = `scale(${v.toFixed(4)})`;
}

function openMaterialPopover(idx, rowEl) {
  const material = materialsData[idx];
  if (!material) return;
  materialPopoverIdx = idx;
  qs("#materialPopoverName").textContent = material.name;

  const visual = findPartVisual(material.name);
  const thumb = qs("#materialPopoverThumb");
  if (visual.image) {
    thumb.src = visual.image;
    thumb.style.display = "block";
  } else {
    thumb.style.display = "none";
  }
  const pinoutThumb = qs("#materialPopoverPinout");
  if (visual.pinout) {
    pinoutThumb.src = visual.pinout;
    pinoutThumb.style.display = "block";
  } else {
    pinoutThumb.style.display = "none";
  }

  const rect = rowEl.getBoundingClientRect();
  materialPopover.style.display = "flex";
  materialPopover.classList.add("open");
  const popW = materialPopover.offsetWidth;
  const popH = materialPopover.offsetHeight;
  let left = rect.left;
  let top = rect.bottom + 8;
  if (left + popW > window.innerWidth - 12) left = window.innerWidth - popW - 12;
  if (top + popH > window.innerHeight - 12) top = rect.top - popH - 8;
  materialPopover.style.left = `${Math.max(12, left)}px`;
  materialPopover.style.top = `${Math.max(12, top)}px`;

  stopMpV();
  stopMpScale();
  applyMpV(0);
  applyMpScale(0.92);
  stopMpV = springTo(() => mpV, applyMpV, 1, { damping: 1, response: 0.28 });
  stopMpScale = springTo(() => mpScale, applyMpScale, 1, { damping: 0.86, response: 0.28 });
}

function closeMaterialPopover() {
  materialPopoverIdx = null;
  stopMpV();
  stopMpScale();
  stopMpV = springTo(() => mpV, applyMpV, 0, {
    damping: 1, response: 0.22,
    onDone: () => { materialPopover.style.display = "none"; materialPopover.classList.remove("open"); },
  });
  stopMpScale = springTo(() => mpScale, applyMpScale, 0.92, { damping: 1, response: 0.22 });
}

function flashPopoverButton(btn, label) {
  const original = btn.textContent;
  btn.textContent = label;
  btn.disabled = true;
  setTimeout(() => {
    closeMaterialPopover();
    btn.textContent = original;
    btn.disabled = false;
  }, 700);
}

function wireBom() {
  const table = qs(".bom");
  if (!table) return;
  qsa("tbody tr", table).forEach((row) => {
    row.addEventListener("click", (e) => {
      if (e.target.closest("a")) return; // let the source link navigate, don't also pop the menu
      const idx = Number(row.dataset.materialIdx);
      if (materialPopoverIdx === idx) closeMaterialPopover();
      else openMaterialPopover(idx, row);
    });
  });
}

qs("#materialMarkUsed").addEventListener("click", async () => {
  const material = materialsData[materialPopoverIdx];
  if (!material) return;
  try {
    await apiSendJson("/api/parts", "POST", { name: material.name, notes: material.notes, link: material.link });
    flashPopoverButton(qs("#materialMarkUsed"), "Marked ✓");
  } catch (err) {
    alert(err.message);
  }
});

qs("#materialAddToBuyList").addEventListener("click", async () => {
  const material = materialsData[materialPopoverIdx];
  if (!material) return;
  try {
    await apiSendJson("/api/buylist", "POST", {
      name: material.name, qty: material.qty, notes: material.notes, link: material.link, sourceProject: slug,
    });
    flashPopoverButton(qs("#materialAddToBuyList"), "Added ✓");
  } catch (err) {
    alert(err.message);
  }
});

document.addEventListener("click", (e) => {
  if (materialPopoverIdx === null) return;
  if (materialPopover.contains(e.target)) return;
  if (e.target.closest(".bom tr")) return; // the row's own handler decides whether to toggle
  closeMaterialPopover();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && materialPopoverIdx !== null) closeMaterialPopover();
});

async function removeProject(slug, title) {
  if (!confirm(`Delete "${title}"? This removes it and its uploaded files for good.`)) return;
  try {
    await apiSend(`/api/projects/${encodeURIComponent(slug)}`, "DELETE");
    window.location.href = "/";
  } catch (err) {
    alert(err.message);
  }
}

load();
