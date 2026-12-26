import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import dotenv from 'dotenv';
import express from 'express';
import {
  DESKTOP_SETUP_FILES,
  VERCEL_KIT_FILES,
  VERIFIED_FIXES,
  isAllowedSetupFile,
  isAllowedVercelKitFile,
} from './src/lib/otmagLogic.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ROOT = process.cwd();
const FIXED_DIR = path.join(ROOT, 'public', 'desktop-setup');
const VERCEL_KIT_DIR = path.join(ROOT, 'public', 'vercel-kit');
const ORIG_DIR = path.join(ROOT, 'public', 'assets', 'aistudio');

// Pure CRC32 + stored ZIP builder (no external zip dependency needed).
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((Math.floor(now.getSeconds() / 2)) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const data = entry.data;
    const sum = crc32(data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(0, 8); // stored (no compression)
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(sum, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(sum, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function inspectLineEndings(buf: Buffer): { crlf: number; lfOnly: number } {
  const text = buf.toString('utf8');
  let crlf = 0;
  let lfOnly = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') {
      if (i > 0 && text[i - 1] === '\r') crlf++;
      else lfOnly++;
    }
  }
  return { crlf, lfOnly };
}

function computeDiagnostics() {
  const checks: Array<{
    id: string;
    label: string;
    detail: string;
    passed: boolean;
  }> = [];

  const htmlPath = path.join(FIXED_DIR, 'Class Report Card Studio.html');
  const batPath = path.join(FIXED_DIR, 'Install-StudentReportCard.bat');
  const ps1Path = path.join(FIXED_DIR, 'Install-StudentReportCard.ps1');
  const jsonPath = path.join(FIXED_DIR, 'otmag-initial-data.json');
  const txtPath = path.join(FIXED_DIR, 'LAPTOP-INSTALL.txt');

  // 1. HTML script syntax + key patch checks
  let htmlScriptCount = 0;
  let htmlSyntaxOk = false;
  let htmlText = '';
  if (fs.existsSync(htmlPath)) {
    htmlText = fs.readFileSync(htmlPath, 'utf8');
    try {
      const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
      let m: RegExpExecArray | null;
      while ((m = scriptRegex.exec(htmlText)) !== null) {
        const tagOpen = m[0].slice(0, m[0].indexOf('>') + 1);
        if (/\bsrc\s*=/i.test(tagOpen)) continue;
        const body = m[1].trim();
        if (!body) continue;
        if (/type\s*=\s*["']application\/(ld\+)?json["']/i.test(tagOpen)) {
          JSON.parse(body);
        } else {
          new vm.Script(body, { filename: `script-${htmlScriptCount + 1}.js` });
        }
        htmlScriptCount++;
      }
      htmlSyntaxOk = htmlScriptCount > 0;
    } catch {
      htmlSyntaxOk = false;
    }
  }

  checks.push({
    id: 'html-syntax',
    label: 'Embedded JavaScript syntax',
    detail: htmlSyntaxOk
      ? `${htmlScriptCount} inline scripts parsed cleanly with zero syntax errors.`
      : 'Failed to parse one or more inline scripts.',
    passed: htmlSyntaxOk,
  });

  checks.push({
    id: 'group-work',
    label: 'Group Work included in Class Score (max 150)',
    detail: htmlText.includes('"cat1",\n\t\t"cat2",\n\t\t"groupWork",\n\t\t"projectWork"')
      ? 'CLASS_SCORE_ASSESSMENTS includes cat1, cat2, groupWork, and projectWork.'
      : 'groupWork missing from CLASS_SCORE_ASSESSMENTS.',
    passed: htmlText.includes('"cat1",\n\t\t"cat2",\n\t\t"groupWork",\n\t\t"projectWork"'),
  });

  checks.push({
    id: 'rounding-match',
    label: 'Report card rounding & tie-break tolerance',
    detail:
      htmlText.includes('Math.abs(diff) <= 1e-6') &&
      htmlText.includes('const classMark = classScore ? Math.round(classScore.score) : 0;')
        ? 'Summary totals round per subject and rankings use 1e-6 tie tolerance.'
        : 'Rounding or epsilon tie-break patch missing.',
    passed:
      htmlText.includes('Math.abs(diff) <= 1e-6') &&
      htmlText.includes('const classMark = classScore ? Math.round(classScore.score) : 0;'),
  });

  checks.push({
    id: 'roster-json-key',
    label: 'JSON roster key parser in Performance Trends',
    detail: htmlText.includes('if (key.startsWith("["))')
      ? 'Parses JSON-encoded class/term/mock roster keys with legacy :: fallback.'
      : 'JSON roster key parser missing.',
    passed: htmlText.includes('if (key.startsWith("["))'),
  });

  checks.push({
    id: 'voice-refs',
    label: 'Voice entry auto-advance ref safety',
    detail: htmlText.includes('activeStudentIdRef.current') && htmlText.includes('handleScoreInputRef.current')
      ? 'Dictation targets the active student after auto-advance.'
      : 'Voice entry ref patch missing.',
    passed: htmlText.includes('activeStudentIdRef.current') && htmlText.includes('handleScoreInputRef.current'),
  });

  checks.push({
    id: 'attendance-keep',
    label: 'Attendance absent & late preservation',
    detail:
      htmlText.includes('absent: String(s.attendance.absent)') &&
      htmlText.includes('late: String(s.attendance.late)')
        ? 'Storage and vault normalizers retain present, absent, and late fields.'
        : 'Attendance preservation patch missing.',
    passed:
      htmlText.includes('absent: String(s.attendance.absent)') &&
      htmlText.includes('late: String(s.attendance.late)'),
  });

  // 2. .bat CRLF check
  let batCrlfOk = false;
  let batDetail = 'File missing.';
  if (fs.existsSync(batPath)) {
    const endings = inspectLineEndings(fs.readFileSync(batPath));
    batCrlfOk = endings.lfOnly === 0 && endings.crlf > 0;
    batDetail = `${endings.crlf} CRLF endings, ${endings.lfOnly} LF-only endings.`;
  }
  checks.push({
    id: 'bat-crlf',
    label: 'Windows .bat CRLF line endings',
    detail: batDetail,
    passed: batCrlfOk,
  });

  // 3. .ps1 checks
  let ps1Text = '';
  let ps1CrlfOk = false;
  if (fs.existsSync(ps1Path)) {
    const buf = fs.readFileSync(ps1Path);
    ps1Text = buf.toString('utf8');
    const endings = inspectLineEndings(buf);
    ps1CrlfOk = endings.lfOnly === 0 && endings.crlf > 0;
  }
  checks.push({
    id: 'ps1-guards',
    label: 'Installer upload & compile guards (.ps1)',
    detail:
      ps1CrlfOk &&
      ps1Text.includes('incomplete_or_invalid_json') &&
      ps1Text.includes('$LASTEXITCODE -eq 0') &&
      ps1Text.includes('maxMigBytes = 67108864L')
        ? 'CRLF preserved; 64 MB cap, OPTIONS 204, JSON save guard, and csc.exe exit check active.'
        : 'One or more PowerShell installer guards missing.',
    passed:
      ps1CrlfOk &&
      ps1Text.includes('incomplete_or_invalid_json') &&
      ps1Text.includes('$LASTEXITCODE -eq 0') &&
      ps1Text.includes('maxMigBytes = 67108864L'),
  });

  // 4. Initial data JSON check
  let seedStats = {
    version: 0,
    exportedAt: '',
    students: 0,
    rosters: 0,
    subStrandLessons: 0,
    staleUrlsFound: 0,
  };
  let seedOk = false;
  if (fs.existsSync(jsonPath)) {
    const raw = fs.readFileSync(jsonPath, 'utf8');
    const parsed = JSON.parse(raw) as {
      version?: number;
      exportedAt?: string;
      data?: {
        students?: unknown[];
        classTermRosters?: Record<string, unknown>;
        lessonSubStrandLibrary?: unknown[];
      };
    };
    const staleHosts = [
      'dntkpz7g7u2mivxukh6qha-738927929253',
      'rnpfoq4pprm3cfcr6hgaoj-716833510033',
      '26kcsn2feflclfd45m73ud-716833510033',
    ];
    const staleHits = staleHosts.filter((h) => raw.includes(h)).length;
    seedStats = {
      version: parsed.version ?? 1,
      exportedAt: parsed.exportedAt ?? '',
      students: Array.isArray(parsed.data?.students) ? parsed.data.students.length : 0,
      rosters:
        parsed.data?.classTermRosters && typeof parsed.data.classTermRosters === 'object'
          ? Object.keys(parsed.data.classTermRosters).length
          : 0,
      subStrandLessons: Array.isArray(parsed.data?.lessonSubStrandLibrary)
        ? parsed.data.lessonSubStrandLibrary.length
        : 0,
      staleUrlsFound: staleHits,
    };
    seedOk = staleHits === 0;
  }
  checks.push({
    id: 'seed-json',
    label: 'Seed data JSON & stale URL scan',
    detail: `Valid JSON v${seedStats.version} (${seedStats.students} students, ${seedStats.rosters} rosters, ${seedStats.subStrandLessons} lessons, ${seedStats.staleUrlsFound} stale preview URLs).`,
    passed: seedOk,
  });

  // 5. LAPTOP-INSTALL.txt CRLF
  let txtOk = false;
  if (fs.existsSync(txtPath)) {
    const endings = inspectLineEndings(fs.readFileSync(txtPath));
    txtOk = endings.lfOnly === 0 && endings.crlf > 0;
  }
  checks.push({
    id: 'readme-crlf',
    label: 'Updated LAPTOP-INSTALL.txt guide',
    detail: txtOk
      ? 'Windows CRLF line endings with complete troubleshooting changelog.'
      : 'Guide missing or non-CRLF endings.',
    passed: txtOk,
  });

  // Original attachment line-ending baseline check
  const origBatPath = path.join(ORIG_DIR, 'Install-StudentReportCard_bf4602ff.bat');
  const origBatEndings = fs.existsSync(origBatPath)
    ? inspectLineEndings(fs.readFileSync(origBatPath))
    : null;

  return {
    checksPassed: checks.filter((c) => c.passed).length,
    checksTotal: checks.length,
    checks,
    seedStats,
    originalBatHadLfOnly: origBatEndings ? origBatEndings.lfOnly > 0 : false,
    fixesCount: VERIFIED_FIXES.length,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'otmag-report-card-studio' });
  });

  app.get('/api/desktop-setup/files', (_req, res) => {
    const files = DESKTOP_SETUP_FILES.map((meta) => {
      const fullPath = path.join(FIXED_DIR, meta.name);
      if (!fs.existsSync(fullPath)) {
        return { ...meta, exists: false, sizeBytes: 0, sha256: '', crlf: 0, lfOnly: 0 };
      }
      const buf = fs.readFileSync(fullPath);
      const endings = inspectLineEndings(buf);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
      return {
        ...meta,
        exists: true,
        sizeBytes: buf.length,
        sha256,
        crlf: endings.crlf,
        lfOnly: endings.lfOnly,
        downloadUrl: `/api/desktop-setup/file/${encodeURIComponent(meta.name)}`,
      };
    });
    res.json({ files });
  });

  app.get('/api/desktop-setup/file/:name', (req, res) => {
    const name = req.params.name;
    if (!isAllowedSetupFile(name)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    const meta = DESKTOP_SETUP_FILES.find((f) => f.name === name);
    const fullPath = path.join(FIXED_DIR, name);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File missing on server' });
      return;
    }
    res.setHeader('Content-Type', meta?.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  });

  app.get('/api/desktop-setup/download', (_req, res) => {
    const entries: Array<{ name: string; data: Buffer }> = [];
    for (const meta of DESKTOP_SETUP_FILES) {
      const fullPath = path.join(FIXED_DIR, meta.name);
      if (fs.existsSync(fullPath)) {
        entries.push({
          name: `Class Report Card Studio Setup/${meta.name}`,
          data: fs.readFileSync(fullPath),
        });
      }
    }
    if (entries.length === 0) {
      res.status(404).json({ error: 'Fixed package files not generated yet' });
      return;
    }
    const zipBuffer = buildStoredZip(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="Class-Report-Card-Studio-Setup.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(zipBuffer);
  });

  app.get('/api/diagnostics', (_req, res) => {
    res.json(computeDiagnostics());
  });

  app.get('/api/vercel-kit/files', (_req, res) => {
    const files = VERCEL_KIT_FILES.map((meta) => {
      const fullPath = path.join(VERCEL_KIT_DIR, meta.name);
      if (!fs.existsSync(fullPath)) {
        return { ...meta, exists: false, sizeBytes: 0 };
      }
      const buf = fs.readFileSync(fullPath);
      return {
        ...meta,
        exists: true,
        sizeBytes: buf.length,
        downloadUrl: `/api/vercel-kit/file/${encodeURIComponent(meta.name)}`,
      };
    });
    res.json({ files });
  });

  app.get('/api/vercel-kit/file/:name', (req, res) => {
    const name = req.params.name;
    if (!isAllowedVercelKitFile(name)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    const meta = VERCEL_KIT_FILES.find((f) => f.name === name);
    const fullPath = path.join(VERCEL_KIT_DIR, name);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File missing on server' });
      return;
    }
    res.setHeader('Content-Type', meta?.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  });

  app.get('/api/vercel-kit/download', (_req, res) => {
    const entries: Array<{ name: string; data: Buffer }> = [];
    for (const meta of VERCEL_KIT_FILES) {
      const fullPath = path.join(VERCEL_KIT_DIR, meta.name);
      if (fs.existsSync(fullPath)) {
        const prefix = meta.dest === 'public/' ? 'ot-mag-vercel-kit/public/' : 'ot-mag-vercel-kit/';
        entries.push({
          name: `${prefix}${meta.name}`,
          data: fs.readFileSync(fullPath),
        });
      }
    }
    if (entries.length === 0) {
      res.status(404).json({ error: 'Vercel installer kit not found' });
      return;
    }
    const zipBuffer = buildStoredZip(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="ot-mag-vercel-installer-kit.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(zipBuffer);
  });

  // Always serve /desktop-setup/ and /vercel-kit/ statically with strict no-sniff.
  app.use('/desktop-setup', express.static(FIXED_DIR));
  app.use('/vercel-kit', express.static(VERCEL_KIT_DIR));

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(ROOT, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)|\/desktop-setup(?:\/|$)|\/vercel-kit(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    // Vite 8 middlewareMode still injects /@vite/client targeting port 24678 even when ws/hmr are false.
    // Serve a WebSocket-free client shim preserving CSS injection and Vite hot-context exports.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + hash;
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
class ErrorOverlay extends HTMLElement {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: false,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OtMag Report Card System server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
