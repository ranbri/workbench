let allParts = [];
let allBuylist = [];
const selected = new Set();
let editingPartId = null;

async function refresh() {
  [allParts, allBuylist] = await Promise.all([apiGet("/api/parts"), apiGet("/api/buylist")]);
  renderInventory();
  renderBuylist();
  populateDatalist();
}

function partRowHtml(p) {
  if (p.id === editingPartId) return partEditFormHtml(p);

  const metaParts = [];
  if (p.notes) metaParts.push(escapeHtml(p.notes));
  if (p.link) metaParts.push(`<a href="${escapeHtml(p.link)}" target="_blank" rel="noopener">source ↗</a>`);
  const meta = metaParts.join(" · ");
  const usedIn = (p.usedIn || []).length
    ? `<div class="parts-row-usedin">Used in: ${p.usedIn.map((proj) => `<a href="/project.html?slug=${encodeURIComponent(proj.slug)}">${escapeHtml(proj.title)}</a>`).join(", ")}</div>`
    : "";
  const thumb = p.image
    ? `<img class="parts-row-thumb zoomable" src="${escapeHtml(p.image)}" alt="" data-part-id="${p.id}" title="View / click + image below to replace" />`
    : `<button type="button" class="parts-row-add-image" data-part-id="${p.id}" title="Add a photo, render, or pinout diagram">+ image</button>`;
  const pinoutThumb = p.pinout
    ? `<img class="parts-row-thumb zoomable" src="${escapeHtml(p.pinout)}" alt="Pinout" data-part-id="${p.id}" title="View pinout / click + pinout below to replace" />`
    : `<button type="button" class="parts-row-add-pinout" data-part-id="${p.id}" title="Add a pinout diagram">+ pinout</button>`;
  return `
    <div class="parts-row" data-id="${p.id}">
      ${thumb}
      ${pinoutThumb}
      <div class="parts-row-main">
        <div class="parts-row-name">${escapeHtml(p.name)}</div>
        ${meta ? `<div class="parts-row-meta">${meta}</div>` : ""}
        ${usedIn}
      </div>
      <button type="button" class="parts-row-edit" data-part-id="${p.id}" title="Edit name/notes/link">edit</button>
      ${p.image ? `<button type="button" class="parts-row-add-image" data-part-id="${p.id}" title="Replace image">change</button>` : ""}
      ${p.pinout ? `<button type="button" class="parts-row-add-pinout" data-part-id="${p.id}" title="Replace pinout">change pinout</button>` : ""}
      <button type="button" class="parts-row-del" data-part-id="${p.id}" title="Remove from inventory">&times;</button>
    </div>`;
}

function partEditFormHtml(p) {
  return `
    <div class="parts-row" data-id="${p.id}">
      <div class="parts-row-editform">
        <div class="two-col">
          <input type="text" class="edit-part-name" value="${escapeHtml(p.name)}" placeholder="Part name" />
          <input type="url" class="edit-part-link" value="${escapeHtml(p.link || "")}" placeholder="Link (optional)" />
        </div>
        <input type="text" class="edit-part-notes" value="${escapeHtml(p.notes || "")}" placeholder="Notes (optional)" />
        <div class="parts-row-editform-actions">
          <button type="button" class="btn btn-primary" id="saveEditPartBtn" data-part-id="${p.id}">Save</button>
          <button type="button" class="btn btn-ghost" id="cancelEditPartBtn">Cancel</button>
        </div>
      </div>
    </div>`;
}

function filteredSortedParts() {
  const query = (qs("#inventorySearch").value || "").trim().toLowerCase();
  let list = allParts;
  if (query) {
    list = list.filter((p) => p.name.toLowerCase().includes(query) || (p.notes || "").toLowerCase().includes(query));
  }
  const sortMode = qs("#inventorySort").value;
  list = [...list];
  if (sortMode === "name") list.sort((a, b) => a.name.localeCompare(b.name));
  else list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return list;
}

function renderInventory() {
  const list = filteredSortedParts();
  qs("#inventoryList").innerHTML = list.length
    ? list.map(partRowHtml).join("")
    : `<div class="parts-empty">${allParts.length ? "No parts match your search." : "No known parts yet — mark a material as used in any project."}</div>`;
  wireLightbox(qs("#inventoryList"));
}

function buylistRowHtml(item, checkable) {
  const metaParts = [];
  if (item.qty) metaParts.push(`qty ${escapeHtml(item.qty)}`);
  if (item.notes) metaParts.push(escapeHtml(item.notes));
  if (item.sourceProject) metaParts.push(`from ${escapeHtml(item.sourceProject)}`);
  if (item.link) metaParts.push(`<a href="${escapeHtml(item.link)}" target="_blank" rel="noopener">source ↗</a>`);
  const meta = metaParts.join(" · ");
  return `
    <div class="parts-row${item.added ? " added" : ""}" data-id="${item.id}">
      ${checkable ? `<input type="checkbox" class="buylist-check" data-id="${item.id}" ${selected.has(item.id) ? "checked" : ""} />` : ""}
      <div class="parts-row-main">
        <div class="parts-row-name">${escapeHtml(item.name)}</div>
        ${meta ? `<div class="parts-row-meta">${meta}</div>` : ""}
      </div>
      ${item.added ? `<button type="button" class="parts-row-undo" data-buylist-id="${item.id}" title="Move back to Still need">undo</button>` : ""}
      <button type="button" class="parts-row-del" data-buylist-id="${item.id}" title="Remove">&times;</button>
    </div>`;
}

function renderBuylist() {
  const pending = allBuylist.filter((i) => !i.added);
  const added = allBuylist.filter((i) => i.added);
  qs("#pendingList").innerHTML = pending.length
    ? pending.map((i) => buylistRowHtml(i, true)).join("")
    : `<div class="parts-empty">Nothing pending — add an item below, or add one from a project's Bill of Materials.</div>`;
  qs("#addedList").innerHTML = added.length
    ? added.map((i) => buylistRowHtml(i, false)).join("")
    : `<div class="parts-empty">Nothing marked as added yet.</div>`;
  qs("#selectAllBtn").checked = pending.length > 0 && pending.every((i) => selected.has(i.id));
  updateMarkAddedBtn();
}

function updateMarkAddedBtn() {
  const btn = qs("#markAddedBtn");
  btn.textContent = `Mark ${selected.size} as added`;
  btn.disabled = selected.size === 0;
}

function populateDatalist() {
  qs("#knownPartsList").innerHTML = allParts.map((p) => `<option value="${escapeHtml(p.name)}"></option>`).join("");
}

qs("#pendingList").addEventListener("change", (e) => {
  const cb = e.target.closest(".buylist-check");
  if (!cb) return;
  if (cb.checked) selected.add(cb.dataset.id);
  else selected.delete(cb.dataset.id);
  updateMarkAddedBtn();
});

qs("#markAddedBtn").addEventListener("click", async () => {
  if (!selected.size) return;
  try {
    await apiSendJson("/api/buylist", "PATCH", { ids: [...selected], added: true });
    selected.clear();
    await refresh();
  } catch (err) {
    alert(err.message);
  }
});

let pendingImagePartId = null;
let pendingPinoutPartId = null;
const partImageInput = qs("#partImageInput");
const partPinoutInput = qs("#partPinoutInput");

document.addEventListener("click", async (e) => {
  const editBtn = e.target.closest(".parts-row-edit[data-part-id]");
  if (editBtn) {
    editingPartId = editBtn.dataset.partId;
    renderInventory();
    return;
  }
  const cancelEdit = e.target.closest("#cancelEditPartBtn");
  if (cancelEdit) {
    editingPartId = null;
    renderInventory();
    return;
  }
  const saveEdit = e.target.closest("#saveEditPartBtn[data-part-id]");
  if (saveEdit) {
    const row = saveEdit.closest(".parts-row");
    const name = qs(".edit-part-name", row).value.trim();
    if (!name) return;
    try {
      await apiSendJson(`/api/parts/${encodeURIComponent(saveEdit.dataset.partId)}`, "PATCH", {
        name,
        notes: qs(".edit-part-notes", row).value.trim(),
        link: qs(".edit-part-link", row).value.trim(),
      });
      editingPartId = null;
      await refresh();
    } catch (err) {
      alert(err.message);
    }
    return;
  }
  const addImage = e.target.closest(".parts-row-add-image[data-part-id]");
  if (addImage) {
    pendingImagePartId = addImage.dataset.partId;
    partImageInput.value = "";
    partImageInput.click();
    return;
  }
  const addPinout = e.target.closest(".parts-row-add-pinout[data-part-id]");
  if (addPinout) {
    pendingPinoutPartId = addPinout.dataset.partId;
    partPinoutInput.value = "";
    partPinoutInput.click();
    return;
  }
  const partDel = e.target.closest(".parts-row-del[data-part-id]");
  if (partDel) {
    try {
      await apiSend(`/api/parts/${encodeURIComponent(partDel.dataset.partId)}`, "DELETE");
      await refresh();
    } catch (err) {
      alert(err.message);
    }
    return;
  }
  const buyDel = e.target.closest(".parts-row-del[data-buylist-id]");
  if (buyDel) {
    try {
      selected.delete(buyDel.dataset.buylistId);
      await apiSend(`/api/buylist/${encodeURIComponent(buyDel.dataset.buylistId)}`, "DELETE");
      await refresh();
    } catch (err) {
      alert(err.message);
    }
    return;
  }
  const undoBtn = e.target.closest(".parts-row-undo[data-buylist-id]");
  if (undoBtn) {
    try {
      await apiSendJson("/api/buylist", "PATCH", { ids: [undoBtn.dataset.buylistId], added: false });
      await refresh();
    } catch (err) {
      alert(err.message);
    }
  }
});

qs("#inventorySearch").addEventListener("input", renderInventory);
qs("#inventorySort").addEventListener("change", renderInventory);

qs("#selectAllBtn").addEventListener("change", (e) => {
  const pending = allBuylist.filter((i) => !i.added);
  if (e.target.checked) pending.forEach((i) => selected.add(i.id));
  else pending.forEach((i) => selected.delete(i.id));
  renderBuylist();
});

partImageInput.addEventListener("change", async () => {
  const file = partImageInput.files[0];
  if (!file || !pendingImagePartId) return;
  const fd = new FormData();
  fd.append("image", file);
  try {
    await apiSend(`/api/parts/${encodeURIComponent(pendingImagePartId)}/image`, "POST", fd);
    await refresh();
  } catch (err) {
    alert(err.message);
  }
});

partPinoutInput.addEventListener("change", async () => {
  const file = partPinoutInput.files[0];
  if (!file || !pendingPinoutPartId) return;
  const fd = new FormData();
  fd.append("pinout", file);
  try {
    await apiSend(`/api/parts/${encodeURIComponent(pendingPinoutPartId)}/pinout`, "POST", fd);
    await refresh();
  } catch (err) {
    alert(err.message);
  }
});

qs("#addItemBtn").addEventListener("click", async () => {
  const name = qs("#newItemName").value.trim();
  if (!name) return;
  try {
    await apiSendJson("/api/buylist", "POST", {
      name,
      qty: qs("#newItemQty").value.trim() || "1",
      notes: qs("#newItemNotes").value.trim(),
      link: qs("#newItemLink").value.trim(),
    });
    qs("#newItemName").value = "";
    qs("#newItemQty").value = "1";
    qs("#newItemNotes").value = "";
    qs("#newItemLink").value = "";
    await refresh();
  } catch (err) {
    alert(err.message);
  }
});

// ---- Bulk add via JSON — same opacity + backdrop-blur + scale materialize
// as the theme modals in theme.js, kept local rather than shared (that
// file's own comment explains why: only worth generalizing once two modals
// in the *same* file need the identical dance, not across files). ----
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

const bulkAddModal = createModalController("bulkAddModalOverlay");

function openBulkAddModal() {
  qs("#bulkAddText").value = "";
  qs("#bulkAddMsg").className = "modal-msg";
  qs("#bulkAddMsg").textContent = "";
  qs("#bulkAddFileInput").value = "";
  bulkAddModal.open();
}

qs("#openBulkAddBtn").addEventListener("click", openBulkAddModal);
qs("#closeBulkAddModal").addEventListener("click", bulkAddModal.close);
qs("#bulkAddModalOverlay").addEventListener("click", (e) => {
  if (e.target === qs("#bulkAddModalOverlay")) bulkAddModal.close();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && qs("#bulkAddModalOverlay").classList.contains("open")) bulkAddModal.close();
});

const bulkAddDropzone = qs("#bulkAddDropzone");
const bulkAddFileInput = qs("#bulkAddFileInput");
bulkAddDropzone.addEventListener("click", () => bulkAddFileInput.click());
["dragenter", "dragover"].forEach((evt) => bulkAddDropzone.addEventListener(evt, (e) => { e.preventDefault(); bulkAddDropzone.classList.add("drag"); }));
["dragleave", "drop"].forEach((evt) => bulkAddDropzone.addEventListener(evt, (e) => { e.preventDefault(); bulkAddDropzone.classList.remove("drag"); }));
bulkAddDropzone.addEventListener("drop", (e) => { if (e.dataTransfer.files[0]) loadBulkAddFile(e.dataTransfer.files[0]); });
bulkAddFileInput.addEventListener("change", () => { if (bulkAddFileInput.files[0]) loadBulkAddFile(bulkAddFileInput.files[0]); });

async function loadBulkAddFile(file) {
  qs("#bulkAddText").value = await file.text();
}

qs("#submitBulkAddBtn").addEventListener("click", async () => {
  const msg = qs("#bulkAddMsg");
  msg.className = "modal-msg";
  let items;
  try {
    items = JSON.parse(qs("#bulkAddText").value);
  } catch {
    msg.className = "modal-msg error";
    msg.textContent = "That's not valid JSON.";
    return;
  }
  if (!Array.isArray(items)) {
    msg.className = "modal-msg error";
    msg.textContent = "Expected a JSON array of items.";
    return;
  }
  try {
    const created = await apiSendJson("/api/buylist/bulk", "POST", { items });
    msg.className = "modal-msg ok";
    msg.textContent = `Added ${created.length} item${created.length === 1 ? "" : "s"}.`;
    await refresh();
    setTimeout(bulkAddModal.close, 500);
  } catch (err) {
    msg.className = "modal-msg error";
    msg.textContent = err.message;
  }
});

refresh();
