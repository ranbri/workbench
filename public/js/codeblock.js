// Splits step content on ```lang fences (the same convention Markdown uses)
// and renders fenced segments as syntax-highlighted, independently-scrollable
// code blocks. The highlighter is a single generic regex tokenizer — comments/
// strings/numbers/a curated cross-language keyword list — not a real
// per-language grammar (no CDN/npm allowed here), but reads as "highlighted
// code" for the common cases without a build step or a dependency.
const CODE_KEYWORDS = new Set([
  "function", "return", "const", "let", "var", "if", "else", "for", "while", "do",
  "switch", "case", "break", "continue", "class", "extends", "new", "import", "from",
  "export", "default", "async", "await", "try", "catch", "finally", "throw", "typeof",
  "def", "elif", "except", "pass", "yield", "lambda", "with", "as", "in", "is", "not",
  "and", "or", "None", "True", "False", "self",
  "public", "private", "protected", "static", "void", "int", "float", "double", "char",
  "bool", "struct", "enum", "namespace", "include", "define", "null", "nullptr",
  "true", "false", "this", "print", "echo", "fn", "impl", "use", "mut", "match",
]);

const CODE_TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*)|(\/\*[\s\S]*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+\.?\d*\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

function highlightCode(code) {
  let out = "";
  let last = 0;
  for (const m of code.matchAll(CODE_TOKEN_RE)) {
    out += escapeHtml(code.slice(last, m.index));
    const [full, comment, blockComment, string, number, word] = m;
    if (comment || blockComment) out += `<span class="tok-comment">${escapeHtml(full)}</span>`;
    else if (string) out += `<span class="tok-string">${escapeHtml(full)}</span>`;
    else if (number) out += `<span class="tok-number">${escapeHtml(full)}</span>`;
    else if (word && CODE_KEYWORDS.has(word)) out += `<span class="tok-keyword">${escapeHtml(full)}</span>`;
    else out += escapeHtml(full);
    last = m.index + full.length;
  }
  out += escapeHtml(code.slice(last));
  return out;
}

const FENCE_RE = /```([a-zA-Z0-9_+-]*)[ \t]*\n?([\s\S]*?)```/g;

// Renders plain text with embedded ```lang fenced code blocks. Non-fenced
// text keeps the plain pre-wrap treatment it always had.
function renderContentWithCode(text) {
  if (!text) return "";
  let html = "";
  let last = 0;
  for (const m of text.matchAll(FENCE_RE)) {
    const plain = text.slice(last, m.index);
    if (plain.trim()) html += `<div class="step-content-text">${escapeHtml(plain)}</div>`;
    const lang = m[1] || "code";
    const code = m[2].replace(/\n$/, "");
    html += `<div class="code-block"><div class="code-block-bar">${escapeHtml(lang)}</div><pre><code>${highlightCode(code)}</code></pre></div>`;
    last = m.index + m[0].length;
  }
  const rest = text.slice(last);
  if (rest.trim()) html += `<div class="step-content-text">${escapeHtml(rest)}</div>`;
  if (!html) html = `<div class="step-content-text">${escapeHtml(text)}</div>`;
  return html;
}
