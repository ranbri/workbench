# Project template format

A template is a single JSON object describing one project. Drop it into
**Import template** on the homepage (either as a `.json` file, or as a `.zip`
containing `template.json` plus any image/attachment files it refers to) and
it becomes a full project page.

**You can import many at once.** The Import template modal takes **up to 25
files in a single drop** — any mix of `.json` and `.zip` — and imports each
one independently, so one malformed file doesn't sink the batch: you get a
per-file result list with a ✓ or the specific error for each. One template
file = one project; there's no "multi-project" file format, and no reason to
try to cram several projects into one JSON. See "Asking Claude for several at
once" below.

This file is the reference to hand to Claude (or anyone else) in the future
with a request like: *"Here's the Workbench template format, generate one
for a project about ___."*

## Fields

```jsonc
{
  "title": "string, required — everything else is optional",
  "tagline": "string — one line, shown under the title",
  "description": "string — free text, shown as the Overview panel. Plain text with line breaks, no markdown.",
  "status": "planning | active | done | archived",
  "tags": ["string", "..."],

  "coverImage": "see 'Images and files' below",
  "images": ["see 'Images and files' below — a photo gallery, shown as a swipeable strip if there's more than one. Optional, separate from coverImage."],

  "materials": [
    { "name": "string", "qty": "string, e.g. '2' or '1 roll'", "notes": "string", "link": "url, optional" }
  ],

  "steps": [
    {
      "title": "string",
      "content": "string, plain text with line breaks. Wrap a snippet in ```lang ... ``` (like Markdown) to render it as a colored, independently-scrollable code block.",
      "images": ["see 'Images and files' below, optional — a step can have more than one; each gets a download link on the page"]
    }
  ],

  "qa": [
    { "question": "string", "answer": "string" }
  ],

  "notes": ["string", "string", "..."],

  "links": [
    { "label": "string", "url": "https://..." }
  ],

  "files": [
    { "name": "shown filename", "path": "see 'Images and files' below" }
  ]
}
```

Unknown or missing fields are simply ignored/defaulted — you don't need every
field filled in. `qa` also accepts `"q"`/`"a"` instead of
`"question"`/`"answer"` if that's more natural to generate. A step's older,
singular `"image"` (instead of `"images"`) still works — it's read as a
one-element array. Steps also carry a `"done"` checkbox (checked off on the
project page as you work through them) — it's ignored on import, so an
imported/re-imported template always starts with every step unchecked.

## Images and files

Any image (`coverImage`, an entry in the top-level `images` gallery, an entry
in a step's `images`) or attachment (`files[].path`) can be given in one of
three ways:

1. **Embedded directly** — a data URI:
   `"data:image/png;base64,iVBORw0KG..."`. Works for a plain `.json` upload
   with no separate asset files. Fine for small images; gets unwieldy for
   many/large ones.
2. **Bundled in a `.zip`** — just the filename, e.g. `"cover.jpg"`, where
   `cover.jpg` sits alongside `template.json` inside the zip. This is the
   normal way to hand over a project with several photos or attached files
   (config files, scripts, PDFs) without inflating the JSON.
3. **A plain URL** (`"https://..."`) — left as-is and only loads while
   online. Fine for reference material, not for anything that needs to work
   fully offline.

A `.zip` template just needs `template.json` at the top level plus whatever
image/attachment files it references by filename:

```
my-project.zip
├── template.json
├── cover.jpg
├── step-3-wiring.jpg
└── config.yaml
```

## Exporting

Every project page has an **Export** button that produces a `.zip` in this
exact format — a real project on the site, downloaded as a template. Useful
for backing a project up, moving it to another Workbench instance, or as a
concrete example to point Claude at.

## Asking Claude for a template

Attach or paste this file, then use a prompt like this. It's written to get
one finished project page back, not a stub to complete by hand:

> Here's my Workbench template format [attach or paste this file]. Build me a
> **complete project template** for: **[describe the project — what it's for,
> the hardware or stack, roughly how it goes together, whatever you already
> know]**. A template is the entire project page, not a starting point, and
> every item below is a required part of the answer.
>
> **Two hard rules about anything you can't produce yourself.** First: ask me
> for it in your reply, in the chat. Second: **don't build the zip until you
> have it** — if you're waiting on a file from me, the answer to this message
> is a question, not a deliverable. And never write a file to tell me what's
> missing: no `photos-needed.md`, no `README.txt` listing the gaps. A file I
> have to open to discover the project is incomplete is worse than one
> sentence in the chat. This applies only to things genuinely no one but me
> can supply — a photo of my actual build. It does **not** apply to anything
> you can author yourself, like the SVG diagrams in item 7 below; don't ask me
> for those, write them.
>
> 1. **`title`** — specific enough to recognize in a list months from now.
>    Plus a one-line `tagline` and a real `description` (a few sentences:
>    what it is, why, what the finished thing does).
> 2. **`status`** and **`tags`** — pick a real status from the four, and 3-6
>    tags I'd actually filter by.
> 3. **`materials`** — a genuine bill of materials with `qty` and `notes` per
>    line. Real part names, not "a microcontroller". Include `link` only for
>    URLs you're actually confident exist; skip the field otherwise rather
>    than inventing a product page.
> 4. **`steps`** — the real build, in order, each with a `title` and
>    substantive `content`. Wrap any config, wiring table, or code in a
>    ```lang fenced block inside `content` — those render as proper code
>    blocks. Don't compress a 10-step build into 3 vague steps.
> 5. **`qa`** and **`notes`** — the questions I'd actually hit doing this
>    (gotchas, "why not X instead", things that bite you at 1am) and any
>    loose notes worth keeping. These are part of the page, not filler.
> 6. **`links`** — real, working references only: datasheets, docs, repos.
>    An empty `links` is better than a plausible-looking dead URL.
> 7. **Diagrams — author these yourself.** Wiring diagrams, block diagrams,
>    pinouts and schematics are all vector art, and SVG is text, so you can
>    write them directly: put them in `coverImage`/`images`/a step's `images`
>    as an inline `data:image/svg+xml,...` URI, or as real `.svg` files
>    bundled in the zip. "I can't generate images" is not a reason to skip a
>    diagram — it's a reason to draw it as SVG.
> 8. **Photos — stop and ask me, don't work around it.** You can't photograph
>    my actual build, and a stock photo of someone else's is worse than
>    nothing. So when the project needs photos: reply with exactly which shots
>    you need (which angles, which steps need one) and which field each
>    belongs in — and **stop there. No zip yet.** Once I've sent them, build
>    the zip with them already in place. Don't fake `coverImage`, don't
>    silently drop the field, and don't turn the request into a file inside
>    the zip.
> 9. **`files` — real attachments only, nothing that repeats the page.** A
>    `config.yaml`, a flashing script, a measurements CSV: write the real
>    contents and bundle them as actual files, referenced by bare filename,
>    not pasted into a step and called done. But do **not** invent files that
>    restate fields you already filled in — no `project-guide.md`, no
>    `README.txt`, no `history-and-sources.md`, no `cover-art.txt`. The
>    project page already renders the description, steps, materials, Q&A and
>    notes; a file repeating them is dead weight in the Files list and makes
>    the real attachments harder to find. If the content belongs in a field,
>    it goes in the field and nowhere else.
> 10. **The output, and when to produce it.** Deliver only once nothing is
>    outstanding — while you're waiting on a file from me, there's no zip to
>    give. When it's all in hand: one `.zip` named after the project, with
>    `template.json` at its top level plus every asset it references.
>    **Always a zip, even if `template.json` ends up being the only file in
>    it** — that case means the project genuinely needed no assets, not that
>    it's a fragment I have to infer from a file extension.

### Asking Claude for several at once

Import template takes up to 25 files per drop, so ask for the whole batch in
one go rather than one conversation per project:

> [Same format attachment and standards as above.] Build me complete project
> templates for all of these: **[list the projects]**. One separate `.zip`
> per project — don't merge them into a single file, don't hand back a
> summary table instead of the templates, and don't let the later ones get
> thinner than the first because the list is long. Every zip is held to the
> same standard as a single-project request: full materials, real steps, Q&A,
> notes, and authored SVG diagrams. The same gate applies across the whole
> batch — if any of them need photos from me, ask for **all** of them in one
> message up front and build nothing until I've sent them, then deliver every
> zip together. Don't ship the ones that need nothing and leave the rest
> half-done.

Then select all of them in one drop — each file imports independently, so a
bad one only fails itself and tells you why.
