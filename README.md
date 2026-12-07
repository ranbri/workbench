# Workbench

An offline, self-hosted project log. One page per project, in an
Instructables-style layout — overview, bill of materials, numbered steps,
Q&A, notes, links, and attached files — with a template-file import system
so new projects can be dropped in as a single file instead of typed in by
hand.

Runs entirely on your own machine. No account, no internet connection needed
once it's installed — fonts and all assets are bundled locally.

> **A note on how this was built:** Workbench was designed and built by
> Ran Bar Ilan working with an AI coding assistant (Claude) — specified,
> directed, tested, and used daily by Ran, with much of the code written
> AI-assisted. The running development log from that process is kept
> privately, as part of the project history.

## Requirements

- [Node.js](https://nodejs.org) 18 or newer. Check with `node -v`. If you
  need to install it while still online: `brew install node` on a Mac.

## Setup

```bash
cd workbench
npm install
npm start
```

That prints something like:

```
Workbench is running.
  On this machine: http://localhost:3000
  On your LAN:      http://192.168.1.23:3000
```

Open the `localhost` link on this machine, or the LAN one from any other
device on the same network (phone, tablet, another computer) — no internet
required for either.

To stop it, press `Ctrl+C` in the terminal. To run it in the background
instead so it survives closing the terminal, see **Keeping it running**
below.

## Adding projects — three ways

1. **Fill out the form.** Click **+ New project** on the homepage.
2. **Import a template file.** Click **Import template** and drop in a
   `.json` or `.zip` file built to the schema in
   [`templates/TEMPLATE_GUIDE.md`](templates/TEMPLATE_GUIDE.md). A
   ready-to-try example is at `templates/example-template.json`.
3. **Ask Claude for one.** In a future conversation, hand Claude
   `templates/TEMPLATE_GUIDE.md` and describe the project — it can write a
   `template.json` (or a full `.zip` with photos/attachments included)
   that drops straight into Import template.

Every project page also has an **Export** button, which packages it back
into that same template format — useful for backups or for moving a project
to another Workbench instance.

## Starting it without the terminal

Two options, in order of how much they give you:

### Option A — menu bar app (start it, and stop it at will)

A real menu bar icon: launching it starts the server, and you get **Start
Server** / **Stop Server** / **Open Workbench** / **Quit** from the icon at
any time, no terminal needed.

It's not pre-built — build it once on your Mac:

```bash
cd workbench
./build.sh
```

That needs `swiftc`, which comes with Xcode Command Line Tools. If you don't
already have it: `xcode-select --install` (**needs internet** — do this now
if you're about to go offline; the build itself doesn't need internet once
installed).

`./build.sh` creates **Start Workbench.app** right there in the `workbench`
folder. Double-click it — a small **○ Workbench** appears in the menu bar,
switching to **● Workbench** once the server's up. Click it for the menu.
Quitting the app also stops the server.

If macOS complains it's from an unidentified developer the first time
(unsigned local build), right-click the app → **Open** instead of
double-clicking, or run `xattr -cr "Start Workbench.app"` once.

The Swift/AppKit code for this launcher was written with AI assistance and
was not compiled or tested on a Mac by its author — it follows standard
patterns, but the first real test is building it on your own machine. If
`./build.sh` errors, or the app behaves oddly, the build output is the
first place to look.

### Option B — one-click, no compiling, no menu bar

**Start Workbench.command** — double-click it, it opens a Terminal window
and runs the server there. Closing that window (or Ctrl+C) stops it. No
menu bar icon, but zero risk and it runs today with no build step. Good
fallback if Option A gives you trouble.



## Where things live

```
workbench/
├── server.js              the whole backend
├── data/projects.json      every project's data — this is your database
├── uploads/<slug>/         each project's images and attached files
├── templates/               the template schema guide + a starter example
├── public/                  the frontend (plain HTML/CSS/JS, no build step)
├── Start Workbench.command  double-click launcher, no compiling (Option B)
├── WorkbenchMenu.swift       menu bar app source (Option A)
└── build.sh                  builds Start Workbench.app from the source above
```

`data/projects.json` and `uploads/` are the only two things that matter for
backups — copy them somewhere safe (a USB drive, another folder) and you
have everything.

## Keeping it running in the background (optional)

On macOS, from inside the `workbench` folder:

```bash
nohup npm start > workbench.log 2>&1 &
```

That keeps the server running after you close the terminal window. To stop
it later, find and kill the process:

```bash
lsof -i :3000        # note the PID in the output
kill <PID>
```

## Moving to the cloud later

Nothing here is LAN-specific — `server.js` just listens on a port. To put it
on a cloud VPS later: copy the `workbench` folder over (skip `node_modules`,
run `npm install` fresh on the server), run `npm start` there, and put a
reverse proxy (e.g. nginx or Caddy) in front for HTTPS and a real domain.
The `data/` and `uploads/` folders carry over as-is.

## Troubleshooting

- **Port already in use** — another process is on 3000. Run with
  `PORT=3001 npm start` instead.
- **Can't reach it from another device on the LAN** — check the Mac's
  firewall isn't blocking incoming connections to Node, and that both
  devices are actually on the same Wi-Fi network (not one on a guest network).

## What's not in this repository

- `data/` and `uploads/` — personal project data. The app creates an
  empty `data/projects.json` on first run.
- `public/catalog/<slug>/` photos and pinout images for the built-in
  component catalog — `catalog/components.json` (the catalog data) is
  included; the image files are not.
