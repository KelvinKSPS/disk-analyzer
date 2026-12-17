# Visual Disk Analyzer

**Windows Disk Analyzer — see what is eating your disk.**

A tiny, zero-dependency local web app for Windows that scans your drive and shows where the space went: an interactive treemap of the largest files, the biggest folders, a breakdown by file type, and a safe cleanup panel to move files to the Recycle Bin or delete them permanently.

![Platform](https://img.shields.io/badge/platform-Windows-0078D4?logo=windows&logoColor=white)
![Node.js](https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white)
![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

![Visual Disk Analyzer demo](docs/demo.gif)

> English · [Português](README.pt-BR.md)

## Features

- 🗺️ **Interactive treemap** — the largest files are drawn as colored tiles (video, disk images, archives, programs, photos, audio, documents, databases, VMs), sized by how much space they use.
- 📁 **Largest folders** — see which folders and subfolders are responsible for most of the usage.
- 🧩 **By file type** — total size and count for each extension.
- 🔎 **Largest files table** — search by name or path, filter by size (> 10 MB, > 100 MB, > 1 GB), multi-select and open the containing folder in Explorer.
- 🗑️ **Safe cleanup** — move selected files to the Recycle Bin (reversible) or delete permanently (double confirmation). Deletions are restricted to files inside your user folder.
- ⚡ **Live progress** — the scan streams partial results while it runs and can be restarted at any time.
- 🌐 **Bilingual UI** — English and Português, switchable with one click (defaults to your browser language).
- 🔒 **Local and offline** — no dependencies, no telemetry, no external requests. Everything runs on your machine with plain Node.js and vanilla JavaScript.

## Requirements

- Windows 10 or 11
- [Node.js](https://nodejs.org/) 18 or newer (no `npm install` needed — zero dependencies)

## Quick start

1. Clone or download this repository.
2. Double-click **`start.bat`** — or run:

   ```powershell
   node server.js
   ```

3. Your browser opens at **http://localhost:8000**.

By default it scans your user folder (`C:\Users\<you>`). To scan an entire drive from an elevated PowerShell window, run:

```powershell
.\start-elevated.ps1
```

That starts the server with `DISK_SCAN_ROOT=C:\`.

### Configuration

| Environment variable | Default | Description |
|---|---|---|
| `DISK_ANALYZER_PORT` | `8000` | HTTP port for the web UI |
| `DISK_SCAN_ROOT` | User home folder | Folder scanned on startup |

### LAN access (optional)

The server listens on `0.0.0.0`, so you can open it from another device on your network. To allow it through Windows Firewall (TCP 8000, local subnet only), run **`add-firewall.ps1`** as administrator, then browse to `http://<your-pc-ip>:8000`.

> ⚠️ The app has no authentication. Only enable LAN access on trusted networks.

## How it works

- `server.js` is a small Node.js HTTP server. On startup it walks the chosen folder (skipping symbolic links), stats files in batches, and aggregates totals by top-level folder, second-level folder and extension.
- `public/index.html` is a single-page vanilla JS UI that polls `/api/status` during the scan, loads `/api/data` when ready, and renders the treemap, bars and table.
- Nothing is uploaded anywhere; all data stays in memory on your machine.

### API

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/status` | Current scan progress, drives and home folder |
| `GET` | `/api/data` | Top files, treemap, folder/extension breakdown |
| `POST` | `/api/scan` | Start a scan (`{ "root": "C:\\some\\folder" }`) |
| `POST` | `/api/delete` | Move files to the Recycle Bin or delete permanently (`{ "paths": [...], "permanent": false }`) |
| `POST` | `/api/open` | Open Explorer with the file selected (`{ "path": "..." }`) |

## Safety notes

- Deletion is limited to files **inside your user folder**; anything else is rejected by the server.
- “Move to Recycle Bin” uses the Windows Recycle Bin (reversible, but space is only freed after you empty it).
- “Delete permanently” asks for confirmation twice and cannot be undone.
- Symbolic links are skipped during the scan.

## Project structure

```text
disk-analyzer/
├── server.js            # Node.js server: scanner + REST API
├── public/
│   └── index.html       # Single-page UI (treemap, charts, table, i18n)
├── start.bat            # Double-click launcher
├── start-elevated.ps1   # Scan C:\ from an elevated PowerShell
├── add-firewall.ps1     # Optional firewall rule for LAN access
├── docs/
│   └── demo.gif         # Demo animation used in this README
├── package.json
└── LICENSE
```

## License

[MIT](LICENSE)
