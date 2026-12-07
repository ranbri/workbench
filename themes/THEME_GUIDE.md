# Theme file format

A theme is a single JSON object describing a color palette, and optionally
a custom font and/or images. Drop it into **+ Import theme** on the
[Themes page](/themes.html) (open the menu icon in the left sidebar on
any page and click "Themes") — either as a `.json` file, or as a `.zip`
containing `theme.json` plus any bundled font/image files — and it shows
up in "Your themes" immediately.

This file is the reference to hand to an LLM (Claude, Gemini, ChatGPT, …)
in the future with a request like: *"Here's the Workbench theme format,
design me one that feels like ___."* A plain chat LLM can only write text,
so it can hand back real colors (and even inline SVG images, see below) —
but not a real binary font file. If you want a specific font, you still
need to supply that file yourself; if you used an LLM's *image* tool
(Gemini's or ChatGPT's built-in image generation, for example) to make a
background texture or icon, download that and attach it the same way.

## Fields

```jsonc
{
  "name": "string, required",
  "glow": true,   // neon border/hover glow (Cyberpunk-style) vs flat, no-glow
                  // borders (Lab Notebook-style). Defaults to true.
  "colors": {
    "bg": "#hex",       // page background
    "surface": "#hex",  // card/panel background
    "ink": "#hex",      // body text
    "accent": "#hex",   // primary accent — buttons, headings, the wordmark chip
    "accent2": "#hex"   // secondary accent — links, Q&A answers
  },
  "colorsLight": {
    // All optional, all default to null — a field left out just reuses
    // the matching `colors.*` value when the visitor's light/dark switch
    // is set to light. Leave the whole object out if this theme is
    // dark-only (or light-only, with `colors` itself already light —
    // there's no requirement that `colors` be a dark palette). This is
    // the *only* thing that makes a theme actually respond to the
    // light/dark switch — without it, the switch still flips `data-
    // theme` but a custom theme's own colors don't change.
    "bg": "#hex, optional",
    "surface": "#hex, optional",
    "ink": "#hex, optional",
    "accent": "#hex, optional",
    "accent2": "#hex, optional"
  },
  "statusColors": {
    // All optional, all default to null. Left null (or the whole object
    // omitted), a status keeps its built-in look — a fixed amber/green/
    // red tint blended only slightly with `colors.ink`. Set one to take
    // it over completely instead — useful if amber/green/red would clash
    // with the theme's mood (e.g. a monochrome theme where "done" should
    // just be a brighter shade of the theme's own accent, not stock
    // green). "active" and "archived" aren't here — those already derive
    // fully from `accent2`/`ink` with nothing hardcoded, nothing to override.
    "planning": "#hex, optional — the 'planning' status indicator",
    "done": "#hex, optional — the 'done' status indicator",
    "danger": "#hex, optional — error/destructive-action indicators"
  },
  "fonts": {
    "display": "see 'Giving a font or image' below, optional — headlines, the wordmark, card titles",
    "mono": "see below, optional — labels and mono readouts"
  },
  "images": {
    "background": "see below, optional — a faint full-page texture shown behind everything",
    "logo": "see below, optional — replaces the small chip icon next to \"WORKBENCH\""
  }
}
```

That's it — five required colors, plus everything else optional. Most of
the app's palette (raised surfaces, dimmed text, dimmed accents, hairlines,
the "active"/"archived" status indicators) is *derived* from the five
colors automatically (`color-mix()` in `public/js/theme.js`), so a good
theme is mostly about picking `bg`/`surface`/`ink` with enough contrast
between them, and `accent`/`accent2` as two colors that read clearly
against `bg`. `statusColors` is the one place you can override that
derivation instead of just tweaking the five base colors; `colorsLight` is
another — see below for both.

**A theme isn't "dark" or "light" by nature — `colors` is just whichever
palette applies when the switch is set to dark, and `colorsLight` is
whichever applies when it's set to light.** Workbench itself doesn't
require dark mode; plenty of themes could reasonably be light-first
instead (e.g. `colors` could hold light values and `colorsLight` left
out entirely, or hold an even lighter secondary palette). Pick whichever
framing actually fits the mood you're designing for.

There's also a site-wide **higher-contrast toggle** (next to light/dark in
Settings) that any theme benefits from automatically — it pulls dimmed
text and hairlines closer to full-strength `ink` at render time, so it's
not something a theme needs to author for. Worth knowing mainly so you
don't try to "fix" contrast yourself by picking unnaturally extreme
`ink`/`bg` values — pick colors for mood first; the visitor's own
accessibility toggle handles the rest.

**Don't confuse `colors.bg` with `images.background` — these are two
different fields that happen to have similar names.** `colors.bg` is a hex
color (the page's background *color*, always required). `images.background`
is a completely separate, optional field — a background *image/texture*
that renders faintly on top of that color. Getting these swapped, or
putting `background`/`logo` under `colors` instead of `images`, is the
single most common mistake when hand-writing one of these files — the
`images` object is a sibling of `colors`/`fonts`/`glow`, not a part of any
of them. See the full worked example below, which has both fields filled
in side by side.

**A full example with every field populated:**

```jsonc
{
  "name": "Deep Sea",
  "glow": true,
  "colors": {
    "bg": "#050b14",
    "surface": "#0d1a28",
    "ink": "#dcf4f2",
    "accent": "#2fd4c0",
    "accent2": "#5b8cff"
  },
  "colorsLight": {
    "bg": "#eef7f6",
    "surface": "#ffffff",
    "ink": "#0a2a28",
    "accent": "#1a9c8c",
    "accent2": "#2a5fc4"
  },
  "statusColors": {
    "planning": "#5b8cff",
    "done": "#2fd4c0",
    "danger": "#ff6b6b"
  },
  "fonts": {
    "display": null,
    "mono": null
  },
  "images": {
    "background": "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Ccircle cx='20' cy='20' r='1.5' fill='%232fd4c0' fill-opacity='0.4'/%3E%3C/svg%3E",
    "logo": null
  }
}
```

This one leaves both fonts and the logo image as `null` (the app's
defaults apply), overrides "planning"/"done"/"danger" to fit its own blue/
teal/coral palette instead of stock amber/green/red, supplies a genuinely
different light-mode palette (not just an inverted version of the dark
one) via `colorsLight`, and fills in a background texture as an inline
SVG data URI — the same three-way ref rules as any other field in
`fonts`/`images`, explained next.

## Giving a font or image

`fonts.display`, `fonts.mono`, `images.background`, and `images.logo` can
each be given in one of three ways — the same convention used for project
images, see `templates/TEMPLATE_GUIDE.md`:

1. **Embedded directly** — a data URI: `"data:font/woff2;base64,d09GMgAB..."`
   or `"data:image/png;base64,iVBORw0KG..."`. Works for a plain `.json`
   upload. This is also the one place an LLM can hand back *real* visual
   content directly in the JSON: SVG is text, so `"data:image/svg+xml,<svg
   xmlns='...'>...</svg>"` (or its base64 form) can be a real, LLM-authored
   vector image with no zip needed — fonts can't work this way, since a
   font file isn't something an LLM can write as text.
2. **Bundled in a `.zip`** — just the filename, e.g. `"my-font.woff2"` or
   `"bg-texture.png"`, sitting alongside `theme.json` inside the zip. The
   way to go for anything you downloaded (a font, or an image made with an
   LLM's image-generation tool) rather than generated as text.
3. **A plain URL** (`"https://..."`) — left as-is and only loads while
   online. Not recommended — this app is meant to work fully offline, so a
   bundled or embedded asset is the better choice.

A `.zip` theme just needs `theme.json` at the top level plus whatever font/
image files it references by name:

```
my-theme.zip
├── theme.json
├── my-font.woff2
└── bg-texture.png
```

Leave `fonts`/`images` out entirely (or leave their fields `null`) to keep
the app's defaults — no texture, no logo swap, IBM Plex Sans/Mono.

## Exporting

Any theme you've created (via the color-picker prompt or a previous import)
has an **export** available at `GET /api/themes/:id/export` — produces a
`.zip` in this exact format. Useful for backing a theme up, moving it to
another Workbench instance, or as a concrete example to point Claude at.

## Optional: a custom 3D hero shape

The homepage has a small decorative 3D chip that idle-rotates and can be
dragged to spin. By default every theme gets that same chip, just
recolored via `accent`/`accent2` — but a theme can replace its *shape*
entirely with `heroModel`, a small set of flat rectangular or circular
"faces" positioned and rotated in 3D space (which is literally what the
default chip already is under the hood, just hand-coded instead of
data-driven).

```jsonc
"heroModel": {
  "faces": [
    {
      "shape": "rect",          // "rect" | "circle" (a flat disc). Defaults to "rect".
      "w": 46, "h": 120,         // size in px, clamped to [4, 220]
      "x": 0, "y": 0, "z": 46,   // offset from dead-center, px, clamped to [-150, 150]
      "rx": 0, "ry": 0, "rz": 0, // rotation in degrees, around this face's own center
      "fill": "accent",         // "bg" | "surface" | "ink" | "accent" | "accent2" (tracks
                                 // the theme's own colors — recolors automatically if the
                                 // theme is edited later) or a literal "#hex" for a one-off
      "glow": "accent2"         // same color rules; set to null for a flat face with no
                                 // border/glow at all
    }
  ]
}
```

Leave `heroModel` out entirely (every theme created before this field
existed, and any theme made through the simple color-picker prompt) and
the default chip renders exactly as it always has. This field is really
only practical to author by hand or via an LLM, not through the
color-picker UI — there's no visual 3D editor in the app, by design; the
same "text/JSON is something an LLM can actually author directly" logic
that applies to inline-SVG images applies here too.

A hexagonal crystal instead of the default chip, six side facets fanned
around the vertical axis plus two flat caps:

```jsonc
"heroModel": {
  "faces": [
    { "w": 46, "h": 120, "z": 46, "ry": 0,   "fill": "accent", "glow": "accent2" },
    { "w": 46, "h": 120, "z": 46, "ry": 60,  "fill": "accent", "glow": "accent2" },
    { "w": 46, "h": 120, "z": 46, "ry": 120, "fill": "accent", "glow": "accent2" },
    { "w": 46, "h": 120, "z": 46, "ry": 180, "fill": "accent", "glow": "accent2" },
    { "w": 46, "h": 120, "z": 46, "ry": 240, "fill": "accent", "glow": "accent2" },
    { "w": 46, "h": 120, "z": 46, "ry": 300, "fill": "accent", "glow": "accent2" },
    { "shape": "circle", "w": 60, "h": 60, "y": -60, "rx": 90, "fill": "surface", "glow": "accent" },
    { "shape": "circle", "w": 60, "h": 60, "y": 60,  "rx": 90, "fill": "surface", "glow": "accent" }
  ]
}
```

Any field left out of a face just uses its default (`shape: "rect"`, size
40×40, no offset, no rotation, `fill: "surface"`, `glow: "accent"`) — a
face only needs to specify what actually differs from that. Up to 30
faces are kept; the rest are ignored. This validates ranges and types,
not taste — a shape can still come out looking odd if the numbers don't
make sense together, the same way a theme's five colors can clash.

The schema itself tolerates `heroModel` being left out — every theme made
before this field existed, and anything made through the simple
color-picker UI (which has no field for it), does exactly that, and the
default chip renders fine. That's a statement about backward
compatibility, not an invitation: when an LLM is doing the designing, a
real custom shape is a required part of a complete theme pack, same as
the colors — see "Asking an LLM for a theme" below.

## Asking an LLM for a theme

Attach or paste this file, then use a prompt like this — it's written to
get one complete, ready-to-import response instead of a back-and-forth:

> I'm designing a visual theme for Workbench, a panel-based project-log
> web app — a left icon sidebar for navigation, a card grid of projects,
> and detail pages with panels for materials, steps, Q&A, notes, and
> links. It has a light/dark switch. Design a **complete theme pack** for:
> **[describe a mood, place, era, or game — "a rainy Tokyo convenience
> store at 2am", "IBM PC DOS, amber phosphor", "a Soviet space program
> control room", whatever]** — a pack, not a partial set of theme parts.
> Every item below is a required part of a complete answer. There are
> exactly two things you're physically unable to produce — a real font
> file, a real raster image — and even for those two, "can't produce the
> binary" doesn't mean "skip it": give me your best substitute plus
> exactly what to go get, every time, not only when it's convenient.
> **Say all of that in your reply, in the chat — never as a file inside
> the zip.** No `FONTS-NEEDED.md`, no `README.txt` listing what's absent:
> the zip contains `theme.json` and real theme assets, nothing else. A
> note I have to unzip to read is worse than a sentence I can just read.
>
> 1. **`name`** — an actual name for the theme, in the JSON's `name`
>    field. Something specific I'd recognize in a list months from now
>    ("Pip-Boy", "Rainy Tokyo 2AM", "Soviet Mission Control"), not a
>    generic label and not left out. If `name` is missing the app files
>    it as "Untitled theme", which is useless once I have more than one.
> 2. **Five hex colors** (`colors`) — `bg` (page background), `surface`
>    (card/panel background), `ink` (body text — must read clearly on
>    both `bg` and `surface`), `accent` (primary — buttons, headings, the
>    wordmark), `accent2` (secondary — links, Q&A answers). Pick real
>    contrast on purpose; don't just hand back five swatches that match
>    the mood board without checking they work as UI colors.
> 3. **`colorsLight`** — a genuine light-mode palette, same five keys. If
>    this theme's mood really is identical in both registers, that's a
>    real design decision too — say so, and give me the same values on
>    purpose, not by leaving the question unanswered.
> 4. **`glow: true` or `false`** — true for a neon/glowing-border feel,
>    false for flat and matte. Choose whichever fits the theme, don't
>    default to one.
> 5. **`statusColors`** (`planning`/`done`/`danger`) — decide on purpose
>    whether the automatic amber/green/red-tinted-toward-`ink` default
>    actually fits this theme, or whether it should be overridden. Tell me
>    which and why; "I checked and the default already fits" is a fine
>    answer, silence on it is not.
> 6. **Images** — you can always write real inline SVG, no tool required,
>    since SVG is text — a small logo icon at minimum, ideally a subtle
>    full-page background texture too. Do this every time; there's no
>    version of "I don't have image generation" that excuses skipping
>    vector art entirely. If you *do* have real image generation
>    available, use it for something photographic/painterly SVG genuinely
>    can't fake, and bundle it as a `.zip`. The one real exception: a
>    texture so specifically photographic that even a decent SVG
>    approximation would look wrong — even then, still give me your best
>    SVG attempt as a placeholder *and* tell me exactly what to go get to
>    replace it (a prompt for an image tool, or what to search for).
>    `images.background`/`images.logo` are a sibling object of `colors`,
>    not a field inside it — don't confuse `images.background` (a
>    picture) with `colors.bg` (a plain hex color).
> 7. **Fonts** — the one field that genuinely can't be filled: you cannot
>    produce a real font file, ever, full stop, so `fonts` itself stays
>    out unless I attach a real file myself. That does not let you go
>    quiet on typography — naming 1-2 *real, specific* fonts (actual
>    Google Fonts, not invented names) that genuinely fit this theme, and
>    exactly where to get them, is a required part of every response.
> 8. **`heroModel`** — the homepage has a small 3D shape. Design a real
>    one that fits this theme's mood: a gem, a satellite dish, a stack of
>    books, a cassette tape, whatever actually suits it — not the default
>    chip recolored, and not a token 5-6-face box variant either. This is
>    as required as the colors are; describe it as flat rect/circle
>    "faces" positioned and rotated in 3D space, per the schema below.
> 9. **The output**: one `.zip` named after the theme, with a complete,
>    valid `theme.json` at its top level, following the schema below
>    exactly — not a description of one. **Always a zip, even when
>    `theme.json` ends up being the only file inside it.** A pack is a
>    pack; the container doesn't change shape based on what happens to be
>    in it, and I don't want to have to guess from the file extension
>    whether I got a finished thing or a fragment. Any real binary asset
>    (a font file I attached, a raster image you generated) goes in that
>    same zip next to `theme.json`, referenced from the JSON by bare
>    filename — and nothing else does. Every file in the zip has to be
>    referenced by `theme.json`; if it isn't, it doesn't belong in there.

That `.zip` drops straight into **+ Import theme** on the
[Themes page](/themes.html). The importer accepts a bare `.json` too —
that's what the app's own `themes/example-theme.json` is — but when
you're asking someone to *design* a pack, ask for the zip.
