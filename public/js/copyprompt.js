// Copy-to-clipboard for the LLM prompt blocks on guide.html. The button
// sits as a sibling of .note-item (inside a shared .prompt-block
// wrapper), not a child of it — a child would copy its own "Copy" label
// along with the prompt text.
async function copyPlainText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to the fallback below
    }
  }
  // navigator.clipboard needs a secure context — Workbench is also meant
  // to be opened from other machines on the LAN over plain http://, which
  // isn't one. The old execCommand path still works there.
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  textarea.remove();
  return ok;
}

document.addEventListener("click", async (e) => {
  const btn = e.target.closest(".copy-prompt-btn");
  if (!btn) return;
  const noteItem = btn.parentElement.querySelector(".note-item");
  if (!noteItem) return;
  // The HTML source has plenty of insignificant indentation/newlines;
  // collapse them to single spaces so the copied text reads the way the
  // prompt actually displays, not with the source's line breaks baked in.
  const text = noteItem.textContent.replace(/\s+/g, " ").trim();
  const ok = await copyPlainText(text);

  const original = btn.textContent;
  btn.textContent = ok ? "Copied!" : "Copy failed";
  btn.classList.toggle("copied", ok);
  setTimeout(() => {
    btn.textContent = original;
    btn.classList.remove("copied");
  }, 1500);
});
