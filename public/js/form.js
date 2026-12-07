const editSlug = new URLSearchParams(window.location.search).get("slug");
let existingFiles = []; // [{name, path}] retained attachments in edit mode

function animateRowIn(row) {
  let progress = 0;
  row.style.opacity = 0;
  springTo(() => progress, (v) => {
    progress = v;
    row.style.opacity = v;
    row.style.transform = `translateY(${(1 - v) * -6}px) scale(${0.98 + 0.02 * v})`;
  }, 1, { damping: 1, response: 0.32, onDone: () => { row.style.transform = ""; } });
}

function animateRowOut(row) {
  const height = row.getBoundingClientRect().height;
  const marginBottom = parseFloat(getComputedStyle(row).marginBottom) || 0;
  row.style.overflow = "hidden";
  row.style.height = `${height}px`;
  row.style.marginBottom = `${marginBottom}px`;
  let progress = 1;
  springTo(() => progress, (v) => {
    progress = v;
    row.style.opacity = v;
    row.style.height = `${height * v}px`;
    row.style.marginBottom = `${marginBottom * v}px`;
    row.style.transform = `scale(${0.98 + 0.02 * v})`;
  }, 0, { damping: 1, response: 0.26, onDone: () => row.remove() });
}

function makeRow(container, innerHtml) {
  const row = document.createElement("div");
  row.className = "repeat-row";
  row.innerHTML = `<button type="button" class="remove-row" title="Remove">&times;</button><div class="row-grid">${innerHtml}</div>`;
  row.querySelector(".remove-row").addEventListener("click", () => animateRowOut(row));
  container.appendChild(row);
  animateRowIn(row);
  return row;
}

function addMaterialRow(data = {}) {
  makeRow(qs("#materialsRows"), `
    <div class="two-col">
      <input type="text" class="mat-name" list="knownPartsList" placeholder="Part name" value="${escapeHtml(data.name || "")}" />
      <input type="text" class="mat-qty" placeholder="Qty" value="${escapeHtml(data.qty || "1")}" />
    </div>
    <input type="text" class="mat-notes" placeholder="Notes (optional)" value="${escapeHtml(data.notes || "")}" />
    <input type="url" class="mat-link" placeholder="Link to buy/reference (optional)" value="${escapeHtml(data.link || "")}" />
  `);
}

// ---- Circuit — a component/node list plus a from/to connection list.
// Wires reference other rows by identity (not free text), so unlike every
// other repeatable section here, the "to/from" dropdowns need their
// options kept in sync with the current node rows — see
// refreshCircuitWireOptions() and the MutationObserver below.
let circuitNodeSeq = 0;

function currentCircuitNodeOptions() {
  return qsa("#circuitNodesRows .repeat-row").map((row) => ({
    id: qs(".circuit-node-id", row).value,
    label: qs(".circuit-node-label", row).value.trim() || "(unnamed)",
  })).filter((n) => n.id);
}

function circuitNodeOptionsHtml(nodes, selected) {
  return nodes.map((n) => `<option value="${escapeHtml(n.id)}"${n.id === selected ? " selected" : ""}>${escapeHtml(n.label)}</option>`).join("");
}

function refreshCircuitWireOptions() {
  const nodes = currentCircuitNodeOptions();
  qsa("#circuitWiresRows .repeat-row").forEach((row) => {
    [".circuit-wire-from", ".circuit-wire-to"].forEach((sel) => {
      const select = qs(sel, row);
      const prevValue = select.value;
      select.innerHTML = circuitNodeOptionsHtml(nodes, prevValue);
    });
  });
}

function addCircuitNodeRow(data = {}) {
  const id = data.id || `cn-${Date.now()}-${circuitNodeSeq++}`;
  const row = makeRow(qs("#circuitNodesRows"), `
    <input type="hidden" class="circuit-node-id" value="${escapeHtml(id)}" />
    <input type="hidden" class="circuit-node-on" value="${data.on ? "true" : "false"}" />
    <div class="two-col">
      <input type="text" class="circuit-node-label" list="knownPartsList" placeholder="Component name" value="${escapeHtml(data.label || "")}" />
      <select class="circuit-node-role">
        <option value="power"${data.role === "power" ? " selected" : ""}>Power source</option>
        <option value="switch"${data.role === "switch" ? " selected" : ""}>Switch / button</option>
        <option value="output"${data.role === "output" ? " selected" : ""}>Output (LED, etc.)</option>
        <option value="passthrough"${!data.role || data.role === "passthrough" ? " selected" : ""}>Passthrough (resistor, wire)</option>
      </select>
    </div>
  `);
  qs(".circuit-node-label", row).addEventListener("input", refreshCircuitWireOptions);
  return row;
}

function addCircuitWireRow(data = {}) {
  const nodes = currentCircuitNodeOptions();
  const row = makeRow(qs("#circuitWiresRows"), `
    <div class="two-col">
      <select class="circuit-wire-from">${circuitNodeOptionsHtml(nodes, data.from)}</select>
      <select class="circuit-wire-to">${circuitNodeOptionsHtml(nodes, data.to)}</select>
    </div>
  `);
  return row;
}

function addStepRow(data = {}) {
  const row = makeRow(qs("#stepsRows"), `
    <input type="text" class="step-title" placeholder="Step title" value="${escapeHtml(data.title || "")}" />
    <textarea class="step-content" placeholder="What to do in this step (wrap code in \`\`\` fences)">${escapeHtml(data.content || "")}</textarea>
    <input type="file" class="step-image" accept="image/*" multiple />
    <div class="existing-thumb-list step-existing-images"></div>
  `);
  row.stepExistingImages = Array.isArray(data.images) ? data.images.slice() : (data.image ? [data.image] : []);
  renderStepExistingImages(row);
}

function renderStepExistingImages(row) {
  const box = qs(".step-existing-images", row);
  const images = row.stepExistingImages || [];
  if (!images.length) { box.innerHTML = ""; return; }
  box.innerHTML = images.map((img, i) => `
    <div class="existing-thumb"><img src="${escapeHtml(img)}" alt="" />
      <button type="button" class="remove-row" data-idx="${i}">&times;</button>
    </div>`).join("");
  qsa(".remove-row[data-idx]", box).forEach((btn) => {
    btn.addEventListener("click", () => {
      row.stepExistingImages.splice(Number(btn.dataset.idx), 1);
      renderStepExistingImages(row);
    });
  });
}

function addQaRow(data = {}) {
  makeRow(qs("#qaRows"), `
    <input type="text" class="qa-q" placeholder="Question" value="${escapeHtml(data.q || "")}" />
    <textarea class="qa-a" placeholder="Answer">${escapeHtml(data.a || "")}</textarea>
  `);
}

function addNoteRow(text = "") {
  makeRow(qs("#notesRows"), `<textarea class="note-text" placeholder="A note...">${escapeHtml(text)}</textarea>`);
}

function addLinkRow(data = {}) {
  makeRow(qs("#linksRows"), `
    <input type="text" class="link-label" placeholder="Label" value="${escapeHtml(data.label || "")}" />
    <input type="url" class="link-url" placeholder="https://..." value="${escapeHtml(data.url || "")}" />
  `);
}

function renderExistingFiles() {
  const box = qs("#existingFilesList");
  if (!existingFiles.length) { box.innerHTML = ""; return; }
  box.innerHTML = existingFiles.map((f, i) => `
    <div class="existing-thumb"><span>${escapeHtml(f.name)}</span>
      <button type="button" class="remove-row" data-idx="${i}" style="position:static;">&times;</button>
    </div>`).join("");
  qsa(".remove-row[data-idx]", box).forEach((btn) => {
    btn.addEventListener("click", () => {
      existingFiles.splice(Number(btn.dataset.idx), 1);
      renderExistingFiles();
    });
  });
}

let existingGalleryImages = []; // [url, ...] retained gallery images in edit mode

function renderExistingGalleryImages() {
  const box = qs("#existingGalleryList");
  if (!existingGalleryImages.length) { box.innerHTML = ""; return; }
  box.innerHTML = existingGalleryImages.map((img, i) => `
    <div class="existing-thumb"><img src="${escapeHtml(img)}" alt="" />
      <button type="button" class="remove-row" data-idx="${i}">&times;</button>
    </div>`).join("");
  qsa(".remove-row[data-idx]", box).forEach((btn) => {
    btn.addEventListener("click", () => {
      existingGalleryImages.splice(Number(btn.dataset.idx), 1);
      renderExistingGalleryImages();
    });
  });
}

qs("#addMaterial").addEventListener("click", () => addMaterialRow());
qs("#addCircuitNode").addEventListener("click", () => addCircuitNodeRow());
qs("#addCircuitWire").addEventListener("click", () => addCircuitWireRow());
new MutationObserver(refreshCircuitWireOptions).observe(qs("#circuitNodesRows"), { childList: true });
qs("#addStep").addEventListener("click", () => addStepRow());
qs("#addQa").addEventListener("click", () => addQaRow());
qs("#addNote").addEventListener("click", () => addNoteRow());
qs("#addLink").addEventListener("click", () => addLinkRow());

let existingCoverImage = "";

async function loadForEdit() {
  qs("#formTitle").textContent = "Edit project";
  qs("#backLink").href = `/project.html?slug=${encodeURIComponent(editSlug)}`;
  qs("#saveBtn").textContent = "Save changes";

  const p = await apiGet(`/api/projects/${encodeURIComponent(editSlug)}`);
  qs("#title").value = p.title || "";
  qs("#tagline").value = p.tagline || "";
  qs("#status").value = p.status || "planning";
  qs("#tags").value = (p.tags || []).join(", ");
  qs("#description").value = p.description || "";

  existingCoverImage = p.coverImage || "";
  if (existingCoverImage) {
    qs("#existingCoverPreview").innerHTML = `
      <div class="existing-thumb"><img src="${escapeHtml(existingCoverImage)}" alt="" /><span>current cover kept unless you choose a new one</span></div>`;
  }

  (p.materials || []).forEach(addMaterialRow);
  (p.circuit && p.circuit.nodes || []).forEach(addCircuitNodeRow);
  (p.circuit && p.circuit.wires || []).forEach(addCircuitWireRow);
  (p.steps || []).forEach(addStepRow);
  (p.qa || []).forEach(addQaRow);
  (p.notes || []).forEach((n) => addNoteRow(n));
  (p.links || []).forEach(addLinkRow);
  existingFiles = [...(p.files || [])];
  renderExistingFiles();
  existingGalleryImages = [...(p.images || [])];
  renderExistingGalleryImages();
}

async function loadKnownParts() {
  try {
    const [parts, catalog] = await Promise.all([apiGet("/api/parts"), apiGet("/api/catalog")]);
    const names = new Set([...parts.map((p) => p.name), ...catalog.map((c) => c.name)]);
    qs("#knownPartsList").innerHTML = [...names].map((n) => `<option value="${escapeHtml(n)}"></option>`).join("");
  } catch {
    // Autocomplete is a nice-to-have; a failed fetch just leaves it empty.
  }
}
loadKnownParts();

if (editSlug) {
  loadForEdit().catch((err) => {
    qs("#formMsg").className = "form-msg error";
    qs("#formMsg").textContent = err.message;
  });
} else {
  addStepRow();
}

qs("#projectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = qs("#formMsg");
  const saveBtn = qs("#saveBtn");
  msg.className = "form-msg";
  msg.textContent = "";

  const title = qs("#title").value.trim();
  if (!title) { msg.className = "form-msg error"; msg.textContent = "A title is required."; return; }

  const fd = new FormData();
  fd.append("title", title);
  fd.append("tagline", qs("#tagline").value.trim());
  fd.append("description", qs("#description").value.trim());
  fd.append("status", qs("#status").value);
  fd.append("tags", JSON.stringify(qs("#tags").value.split(",").map((t) => t.trim()).filter(Boolean)));

  const materials = qsa("#materialsRows .repeat-row").map((row) => ({
    name: qs(".mat-name", row).value.trim(),
    qty: qs(".mat-qty", row).value.trim() || "1",
    notes: qs(".mat-notes", row).value.trim(),
    link: qs(".mat-link", row).value.trim(),
  })).filter((m) => m.name);
  fd.append("materials", JSON.stringify(materials));

  const circuitNodes = qsa("#circuitNodesRows .repeat-row").map((row) => ({
    id: qs(".circuit-node-id", row).value,
    label: qs(".circuit-node-label", row).value.trim(),
    role: qs(".circuit-node-role", row).value,
    on: qs(".circuit-node-on", row).value === "true",
  })).filter((n) => n.label);
  const circuitWires = qsa("#circuitWiresRows .repeat-row").map((row) => ({
    from: qs(".circuit-wire-from", row).value,
    to: qs(".circuit-wire-to", row).value,
  }));
  fd.append("circuit", JSON.stringify({ nodes: circuitNodes, wires: circuitWires }));

  const stepRows = qsa("#stepsRows .repeat-row");
  const steps = [];
  const existingStepImages = [];
  stepRows.forEach((row, i) => {
    steps.push({
      title: qs(".step-title", row).value.trim(),
      content: qs(".step-content", row).value.trim(),
    });
    Array.from(qs(".step-image", row).files).forEach((f) => fd.append(`stepImages_${i}`, f));
    existingStepImages.push(row.stepExistingImages || []);
  });
  fd.append("steps", JSON.stringify(steps));
  fd.append("existingStepImages", JSON.stringify(existingStepImages));

  const qa = qsa("#qaRows .repeat-row").map((row) => ({
    q: qs(".qa-q", row).value.trim(),
    a: qs(".qa-a", row).value.trim(),
  })).filter((q) => q.q || q.a);
  fd.append("qa", JSON.stringify(qa));

  const notes = qsa("#notesRows .note-text").map((t) => t.value.trim()).filter(Boolean);
  fd.append("notes", JSON.stringify(notes));

  const links = qsa("#linksRows .repeat-row").map((row) => ({
    label: qs(".link-label", row).value.trim(),
    url: qs(".link-url", row).value.trim(),
  })).filter((l) => l.url);
  fd.append("links", JSON.stringify(links));

  const coverFile = qs("#cover").files[0];
  if (coverFile) fd.append("cover", coverFile);
  else fd.append("existingCoverImage", existingCoverImage || "");

  fd.append("existingFiles", JSON.stringify(existingFiles));
  Array.from(qs("#attachments").files).forEach((f) => fd.append("attachments", f));

  fd.append("existingGalleryImages", JSON.stringify(existingGalleryImages));
  Array.from(qs("#galleryImages").files).forEach((f) => fd.append("galleryImages", f));

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving…";
  try {
    const project = editSlug
      ? await apiSend(`/api/projects/${encodeURIComponent(editSlug)}`, "PUT", fd)
      : await apiSend("/api/projects", "POST", fd);
    window.location.href = `/project.html?slug=${encodeURIComponent(project.slug)}`;
  } catch (err) {
    saveBtn.disabled = false;
    saveBtn.textContent = editSlug ? "Save changes" : "Save project";
    msg.className = "form-msg error";
    msg.textContent = err.message;
  }
});
