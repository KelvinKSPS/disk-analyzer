const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');

const PORT = process.env.DISK_ANALYZER_PORT ? Number(process.env.DISK_ANALYZER_PORT) : 8000;
const HOST = '0.0.0.0'; // listen on localhost and on the local network
const USER_HOME = os.homedir();
const PUBLIC_DIR = path.join(__dirname, 'public');

let scan = null;
let drivesCache = null;
let drivesAt = 0;

function newScan(root) {
  return {
    state: 'scanning',
    root,
    startedAt: Date.now(),
    finishedAt: null,
    currentPath: root,
    totalBytes: 0,
    fileCount: 0,
    dirCount: 0,
    errorCount: 0,
    largeFiles: [], // >= 1 MB
    byTop: new Map(),
    bySecond: new Map(),
    byExt: new Map(),
    error: null,
  };
}

function fmtExt(name) {
  const ext = path.extname(name).toLowerCase();
  return ext || '(no extension)';
}

async function getDrives() {
  if (drivesCache && Date.now() - drivesAt < 5000) return drivesCache;
  drivesAt = Date.now();
  drivesCache = await new Promise((resolve) => {
    const cmd = "Get-PSDrive -PSProvider FileSystem | Where-Object {$_.Free -ne $null} | Select-Object Name,Used,Free,Root | ConvertTo-Json -Compress";
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout: 15000 }, (err, stdout) => {
      if (err || !stdout.trim()) return resolve([]);
      try {
        const parsed = JSON.parse(stdout);
        resolve(Array.isArray(parsed) ? parsed : [parsed]);
      } catch { resolve([]); }
    });
  });
  return drivesCache;
}

async function runScan(root) {
  scan = newScan(root);
  const s = scan;
  const stack = [root];
  const relTop = (full) => {
    const rel = path.relative(root, full);
    const parts = rel ? rel.split(path.sep).filter(Boolean) : [];
    return parts;
  };
  try {
    while (stack.length) {
      const dir = stack.pop();
      s.currentPath = dir;
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch { s.errorCount++; continue; }
      s.dirCount++;

      const fileEntries = [];
      for (const e of entries) {
        try {
          if (e.isSymbolicLink()) continue;
          const full = path.join(dir, e.name);
          if (e.isDirectory()) stack.push(full);
          else if (e.isFile()) fileEntries.push({ full, name: e.name });
        } catch { s.errorCount++; }
      }

      // stat files in chunks
      const CHUNK = 80;
      for (let i = 0; i < fileEntries.length; i += CHUNK) {
        const batch = fileEntries.slice(i, i + CHUNK);
        const results = await Promise.all(batch.map(async (f) => {
          try {
            const st = await fsp.stat(f.full);
            return { ...f, size: st.size, mtime: st.mtime.toISOString() };
          } catch { return null; }
        }));
        for (const r of results) {
          if (!r) { s.errorCount++; continue; }
          s.fileCount++;
          s.totalBytes += r.size;

          const parts = relTop(r.full);
          const topName = parts.length >= 2 ? parts[0] : '(root)';
          const topPath = parts.length >= 2 ? path.join(root, parts[0]) : root;
          const t = s.byTop.get(topPath) || { name: topName, path: topPath, size: 0, count: 0 };
          t.size += r.size; t.count++;
          s.byTop.set(topPath, t);

          if (parts.length >= 3) {
            const secondPath = path.join(root, parts[0], parts[1]);
            const sec = s.bySecond.get(secondPath) || { name: `${parts[0]}\\${parts[1]}`, path: secondPath, size: 0, count: 0 };
            sec.size += r.size; sec.count++;
            s.bySecond.set(secondPath, sec);
          }

          const ext = fmtExt(r.name);
          const ex = s.byExt.get(ext) || { ext, size: 0, count: 0 };
          ex.size += r.size; ex.count++;
          s.byExt.set(ext, ex);

          if (r.size >= 1024 * 1024) {
            s.largeFiles.push({ name: r.name, path: r.full, size: r.size, ext, modified: r.mtime });
          }
        }
      }
    }
    s.largeFiles.sort((a, b) => b.size - a.size);
    s.state = 'done';
  } catch (e) {
    s.state = 'error';
    s.error = String(e && e.message || e);
  } finally {
    s.finishedAt = Date.now();
    s.currentPath = '';
  }
}

function scanSummary(s) {
  if (!s) return null;
  return {
    state: s.state, root: s.root, startedAt: s.startedAt, finishedAt: s.finishedAt,
    currentPath: s.currentPath, totalBytes: s.totalBytes, fileCount: s.fileCount,
    dirCount: s.dirCount, errorCount: s.errorCount, largeCount: s.largeFiles.length,
    error: s.error,
    scannedDirs: s.dirCount,
  };
}

function buildTreemap(files, root) {
  // Group top files by first two folder levels under root, leaves = files
  const rootNode = { name: path.basename(root) || root, path: root, size: 0, childrenMap: new Map() };
  for (const f of files) {
    let node = rootNode;
    node.size += f.size;
    const rel = path.relative(root, f.path);
    const parts = rel.split(path.sep).filter(Boolean);
    const folderParts = parts.slice(0, -1).slice(0, 2);
    let curPath = root;
    for (const fp of folderParts) {
      curPath = path.join(curPath, fp);
      if (!node.childrenMap.has(curPath)) {
        node.childrenMap.set(curPath, { name: fp, path: curPath, size: 0, childrenMap: new Map() });
      }
      node = node.childrenMap.get(curPath);
      node.size += f.size;
    }
    if (!node.childrenMap.has(f.path)) {
      node.childrenMap.set(f.path, { name: f.name, path: f.path, size: f.size, isFile: true, ext: f.ext, childrenMap: new Map() });
    }
  }
  const clean = (n) => ({
    name: n.name, path: n.path, size: n.size, isFile: !!n.isFile, ext: n.ext || '',
    children: [...n.childrenMap.values()].map(clean).sort((a, b) => b.size - a.size).slice(0, n.isFile ? 0 : 40),
  });
  return clean(rootNode);
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 2e6) reject(new Error('body too large')); });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function isUnderUserHome(p) {
  const resolved = path.resolve(p);
  const home = path.resolve(USER_HOME).toLowerCase();
  return resolved.toLowerCase() === home || resolved.toLowerCase().startsWith(home + path.sep);
}

function psRecycleBin(paths) {
  return new Promise((resolve, reject) => {
    const json = JSON.stringify(paths);
    const escaped = json.replace(/'/g, "''");
    const script = `
$paths = '${escaped}' | ConvertFrom-Json
Add-Type -AssemblyName Microsoft.VisualBasic
foreach ($p in $paths) {
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs, [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin)
}
Write-Output "OK"
`;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { timeout: 120000, windowsHide: true }, (err, stdout, stderr) => {
        if (err) return reject(new Error(((stderr || '') + (stdout || '')).trim() || err.message));
        resolve(stdout);
      });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${HOST}:${PORT}`);

    if (req.method === 'GET' && url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, port: PORT, scanning: scan ? scan.state : null });
    }

    if (req.method === 'GET' && url.pathname === '/api/status') {
      const drives = await getDrives();
      return sendJson(res, 200, { scan: scanSummary(scan), drives, home: USER_HOME });
    }

    if (req.method === 'GET' && url.pathname === '/api/data') {
      if (!scan) return sendJson(res, 409, { error: 'no scan' });
      const topFiles = [...scan.largeFiles].sort((a, b) => b.size - a.size).slice(0, 500);
      return sendJson(res, 200, {
        scan: scanSummary(scan),
        topFiles,
        treemap: buildTreemap(topFiles.slice(0, 300), scan.root),
        byTop: [...scan.byTop.values()].sort((a, b) => b.size - a.size).slice(0, 30),
        bySecond: [...scan.bySecond.values()].sort((a, b) => b.size - a.size).slice(0, 30),
        byExt: [...scan.byExt.values()].sort((a, b) => b.size - a.size).slice(0, 30),
        drives: await getDrives(),
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/scan') {
      if (scan && scan.state === 'scanning') return sendJson(res, 409, { error: 'Already scanning', scan: scanSummary(scan) });
      const body = await readBody(req);
      const root = path.resolve(String(body.root || USER_HOME));
      // Whitelist: user home subpaths, or any existing absolute dir for scanning (delete stays restricted)
      let st;
      try { st = await fsp.stat(root); } catch { return sendJson(res, 400, { error: 'Folder does not exist: ' + root }); }
      if (!st.isDirectory()) return sendJson(res, 400, { error: 'Not a folder: ' + root });
      runScan(root).catch(() => {});
      return sendJson(res, 200, { ok: true, root });
    }

    if (req.method === 'POST' && url.pathname === '/api/delete') {
      const body = await readBody(req);
      const paths = Array.isArray(body.paths) ? body.paths : [];
      const permanent = !!body.permanent;
      if (!paths.length) return sendJson(res, 400, { error: 'No files selected' });
      if (paths.length > 200) return sendJson(res, 400, { error: 'Maximum 200 files at a time' });

      const valid = [];
      const rejected = [];
      for (const p of paths) {
        const r = path.resolve(String(p));
        if (!isUnderUserHome(r)) { rejected.push({ path: r, error: 'Outside ' + USER_HOME }); continue; }
        if (r.toLowerCase() === path.resolve(USER_HOME).toLowerCase()) { rejected.push({ path: r, error: 'User root' }); continue; }
        try {
          const st = await fsp.stat(r);
          if (!st.isFile()) { rejected.push({ path: r, error: 'Not a file' }); continue; }
          valid.push(r);
        } catch { rejected.push({ path: r, error: 'Not found' }); }
      }

      let freed = 0;
      const sizes = new Map();
      for (const v of valid) { try { sizes.set(v, (await fsp.stat(v)).size); } catch {} }

      const donePaths = [];
      if (valid.length && !permanent) {
        try { await psRecycleBin(valid); }
        catch (e) { return sendJson(res, 500, { error: 'Recycle Bin failed: ' + e.message, rejected }); }
        for (const v of valid) { freed += sizes.get(v) || 0; donePaths.push(v); }
      } else if (valid.length && permanent) {
        for (const v of valid) {
          try { await fsp.unlink(v); freed += sizes.get(v) || 0; donePaths.push(v); }
          catch (e) { rejected.push({ path: v, error: e.message }); }
        }
      }

      // Remove from cached list and adjust aggregates so UI stays consistent
      if (scan && donePaths.length) {
        const gone = new Set(donePaths.map((v) => v.toLowerCase()));
        scan.largeFiles = scan.largeFiles.filter((f) => !gone.has(f.path.toLowerCase()));
        for (const v of donePaths) {
          const sz = sizes.get(v) || 0;
          scan.totalBytes = Math.max(0, scan.totalBytes - sz);
          scan.fileCount = Math.max(0, scan.fileCount - 1);
          const rel = path.relative(scan.root, v);
          const parts = rel ? rel.split(path.sep).filter(Boolean) : [];
          if (parts.length >= 2) {
            const tp = path.join(scan.root, parts[0]);
            const t = scan.byTop.get(tp); if (t) { t.size = Math.max(0, t.size - sz); t.count = Math.max(0, t.count - 1); }
          }
          if (parts.length >= 3) {
            const sp = path.join(scan.root, parts[0], parts[1]);
            const sec = scan.bySecond.get(sp); if (sec) { sec.size = Math.max(0, sec.size - sz); sec.count = Math.max(0, sec.count - 1); }
          }
          const ex = scan.byExt.get(fmtExt(v)); if (ex) { ex.size = Math.max(0, ex.size - sz); ex.count = Math.max(0, ex.count - 1); }
        }
      }
      drivesCache = null;
      return sendJson(res, 200, { ok: true, deleted: valid.length, freedBytes: freed, permanent, rejected, drives: await getDrives() });
    }

    if (req.method === 'POST' && url.pathname === '/api/open') {
      const body = await readBody(req);
      const p = path.resolve(String(body.path || ''));
      if (!isUnderUserHome(p) && !(await fsp.stat(p).catch(() => null))) return sendJson(res, 400, { error: 'Invalid path' });
      try { await fsp.stat(p); } catch { return sendJson(res, 404, { error: 'Not found' }); }
      execFile('explorer.exe', [`/select,${p}`], () => {});
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      const html = await fsp.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }

    // static from public (only html/css/js, no traversal)
    if (req.method === 'GET' && url.pathname.startsWith('/static/')) {
      const name = path.basename(url.pathname);
      const file = path.join(PUBLIC_DIR, name);
      const data = await fsp.readFile(file);
      res.writeHead(200, { 'Content-Type': name.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' });
      return res.end(data);
    }

    return sendJson(res, 404, { error: 'not found' });
  } catch (e) {
    return sendJson(res, 500, { error: String(e && e.message || e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Disk Analyzer running at http://${HOST}:${PORT}`);
  const startRoot = process.env.DISK_SCAN_ROOT || USER_HOME;
  console.log(`Scanning ${startRoot} ...`);
  runScan(startRoot).catch(() => {});
});
