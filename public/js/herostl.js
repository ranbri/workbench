// Homepage hero: picks one STL at random from every .stl on the site
// (project attachments + hero-only uploads) on each page load, and renders
// it with stlview.js instead of the CSS chip. Empty pool → the chip stays.
//
// IIFE for the same reason stlview.js/filepreview.js are: `dragging` and
// `pointerId` are bare top-level `let`s in hero3d.js on this page.
(function () {
  const box = document.getElementById("heroStl");
  if (!box) return;
  const chip = document.querySelector(".hero3d");
  const canvas = document.getElementById("heroStlCanvas");
  const nameEl = document.getElementById("heroStlName");
  const delBtn = document.getElementById("heroStlDelete");
  const shuffleBtn = document.getElementById("heroStlShuffle");
  const expandBtn = document.getElementById("heroStlExpand");
  const input = document.getElementById("heroStlInput");

  let list = [];
  let current = null;
  let handle = null;

  // Only the canvas swaps with the CSS chip — the bar (and its "+ STL"
  // button) is always on screen. Hiding the whole block when the pool was
  // empty meant there was no way to upload the *first* STL.
  function useStlHero(on) {
    canvas.hidden = !on;
    if (chip) chip.hidden = on;
    shuffleBtn.hidden = list.length < 2; // nothing to shuffle to
    if (!on) {
      nameEl.textContent = "no STLs on the site yet";
      delBtn.hidden = true;
      expandBtn.hidden = true;
      if (handle) { handle.dispose(); handle = null; }
    }
  }

  // A project's STL says which project, and links to it. Hero-only uploads
  // have nowhere to link, so they say so instead of looking broken.
  function caption(item, suffix) {
    const name = escapeHtml(item.name);
    const tail = suffix ? ` · ${escapeHtml(suffix)}` : "";
    nameEl.innerHTML = item.slug
      ? `${name} · from <a href="/project.html?slug=${encodeURIComponent(item.slug)}">${escapeHtml(item.project)}</a>${tail}`
      : `${name} · hero-only upload${tail}`;
  }

  function show(item) {
    current = item;
    if (handle) { handle.dispose(); handle = null; }
    caption(item);
    delBtn.hidden = !item.heroOnly; // a project's STL isn't ours to delete
    shuffleBtn.hidden = list.length < 2;
    expandBtn.hidden = false;
    fetch(item.path)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        handle = mountStl(canvas, buf, { spin: true });
        if (!handle.ok) caption(item, "not a readable STL");
      })
      .catch(() => caption(item, "couldn't load"));
  }

  function shuffle() {
    // Never redraw the same model twice in a row when there's a choice.
    const pool = list.length > 1 ? list.filter((i) => i !== current) : list;
    if (pool.length) show(pool[Math.floor(Math.random() * pool.length)]);
  }

  async function load() {
    try { list = await apiGet("/api/stls"); } catch { list = []; }
    useStlHero(list.length > 0);
    if (list.length) shuffle();
  }

  shuffleBtn.addEventListener("click", shuffle);

  // Expands in place, downward — the canvas grows and pushes the toolbar and
  // grid down the page. Deliberately not a popup/overlay: "expand toward the
  // page" means inline, in the document flow.
  expandBtn.addEventListener("click", () => {
    const expanded = box.classList.toggle("expanded");
    expandBtn.textContent = expanded ? "Minimize" : "Expand";
    expandBtn.title = expanded ? "Shrink it back" : "Open this model bigger";
    // No resize event fires for a CSS-driven canvas resize, so repaint at
    // the new size — once now and once when the height transition lands.
    if (handle) {
      handle.redraw();
      canvas.addEventListener("transitionend", handle.redraw, { once: true });
    }
  });
  document.getElementById("heroStlAdd").addEventListener("click", () => input.click());

  input.addEventListener("change", async () => {
    if (!input.files.length) return;
    const fd = new FormData();
    fd.append("stl", input.files[0]);
    const prev = nameEl.textContent;
    nameEl.textContent = "uploading…";
    try {
      const added = await apiSend("/api/stls", "POST", fd);
      list.push(added);
      useStlHero(true);
      show(added); // show what was just added, not a random one
    } catch (err) {
      nameEl.textContent = err.message || prev;
    }
    input.value = "";
  });

  delBtn.addEventListener("click", async () => {
    if (!current || !current.heroOnly) return;
    await apiSend(`/api/stls/${encodeURIComponent(current.file)}`, "DELETE");
    list = list.filter((i) => i !== current);
    current = null;
    useStlHero(list.length > 0);
    if (list.length) shuffle();
    else if (handle) { handle.dispose(); handle = null; }
  });

  load();
})();
