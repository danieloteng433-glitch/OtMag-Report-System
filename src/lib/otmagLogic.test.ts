import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, it } from 'node:test';
import {
  CLASS_SCORE_ASSESSMENTS,
  CLASS_SCORE_RAW_MAX,
  classPositions,
  isAllowedSetupFile,
  isAllowedVercelKitFile,
  parseRosterContextKey,
  preserveAttendance,
  reportScoreSummary,
  reportSubjectScore,
  rosterContextKey,
  subjectPositions,
  weightedAssessmentScore,
  type StudentRecord,
} from './otmagLogic.ts';

describe('OtMag grading & rounding fixes', () => {
  it('includes groupWork in CLASS_SCORE_ASSESSMENTS for a 150 raw maximum', () => {
    assert.deepEqual(CLASS_SCORE_ASSESSMENTS, ['cat1', 'cat2', 'groupWork', 'projectWork']);
    assert.equal(CLASS_SCORE_RAW_MAX, 150);
  });

  it('weights Group Work accurately into 50% class score', () => {
    const student: StudentRecord = {
      id: 's1',
      name: 'Ama',
      scores: {
        Maths: { cat1: 8, cat2: 16, groupWork: 18, projectWork: 66, examination: 74 },
      },
    };
    const classWeighted = weightedAssessmentScore(student, 'Maths', CLASS_SCORE_ASSESSMENTS, 50);
    assert.deepEqual(classWeighted, { score: 36, maximum: 50 }); // 108/150 * 50 = 36 exactly
    const summary = reportScoreSummary(student, ['Maths'], false);
    assert.equal(summary.classScore, 36);
    assert.equal(summary.examsScore, 37);
    assert.equal(summary.totalScore, 73);
  });

  it('rounds class and exam scores per subject to match printed report cards', () => {
    const student: StudentRecord = {
      id: 's2',
      name: 'Kofi',
      scores: {
        English: { cat1: 7, cat2: 14, groupWork: 13, projectWork: 55, examination: 61 }, // 89/150*50=29.67 -> 30, 61/100*50=30.5 -> 31
        Science: { cat1: 8, cat2: 15, groupWork: 15, projectWork: 71, examination: 77 }, // 109/150*50=36.33 -> 36, 77/100*50=38.5 -> 39
      },
    };
    const eng = reportSubjectScore(student, 'English', false);
    const sci = reportSubjectScore(student, 'Science', false);
    const summary = reportScoreSummary(student, ['English', 'Science'], false);
    assert.equal(eng?.score, 61);
    assert.equal(sci?.score, 75);
    assert.equal(summary.totalScore, (eng?.score ?? 0) + (sci?.score ?? 0));
    assert.equal(summary.classScore, 30 + 36);
    assert.equal(summary.examsScore, 31 + 39);
  });

  it('breaks ties cleanly with epsilon tolerance in classPositions & subjectPositions', () => {
    const a: StudentRecord = {
      id: 'a',
      name: 'Learner A',
      scores: { Maths: { cat1: 10, cat2: 20, groupWork: 10, projectWork: 50, examination: 60 } },
    };
    const b: StudentRecord = {
      id: 'b',
      name: 'Learner B',
      scores: { Maths: { cat1: 10, cat2: 20, groupWork: 10, projectWork: 50, examination: 60 } },
    };
    const c: StudentRecord = {
      id: 'c',
      name: 'Learner C',
      scores: { Maths: { cat1: 5, cat2: 10, groupWork: 5, projectWork: 40, examination: 40 } },
    };
    const cp = classPositions([a, b, c], ['Maths'], false);
    assert.equal(cp.get('a'), '1st');
    assert.equal(cp.get('b'), '1st');
    assert.equal(cp.get('c'), '3rd');

    const sp = subjectPositions([a, b, c], ['Maths'], false).get('Maths');
    assert.equal(sp?.get('a'), '1st');
    assert.equal(sp?.get('b'), '1st');
    assert.equal(sp?.get('c'), '3rd');
  });
});

describe('Roster key parsing & attendance preservation', () => {
  it('parses JSON array roster keys including mock mode', () => {
    const key = rosterContextKey('JHS 3', 'Third Term', true);
    assert.deepEqual(parseRosterContextKey(key), {
      className: 'jhs 3',
      term: 'third term',
      mode: 'mock',
    });

    const examsKey = rosterContextKey('Basic 6', 'First Term', false);
    assert.deepEqual(parseRosterContextKey(examsKey), {
      className: 'basic 6',
      term: 'first term',
      mode: 'exams',
    });
  });

  it('supports legacy :: delimited roster keys', () => {
    assert.deepEqual(parseRosterContextKey('Basic 4::Second Term::mock'), {
      className: 'Basic 4',
      term: 'Second Term',
      mode: 'mock',
    });
  });

  it('preserves present, absent, and late attendance fields', () => {
    assert.deepEqual(preserveAttendance({ present: 52, absent: 3, late: 1 }), {
      present: '52',
      absent: '3',
      late: '1',
    });
    assert.deepEqual(preserveAttendance(null), { present: '' });
  });
});

describe('Security allowlist & fixed bundle integrity', () => {
  it('allows only known setup filenames and blocks path traversal', () => {
    assert.equal(isAllowedSetupFile('Install-StudentReportCard.bat'), true);
    assert.equal(isAllowedSetupFile('Class Report Card Studio.html'), true);
    assert.equal(isAllowedSetupFile('../package.json'), false);
    assert.equal(isAllowedSetupFile('sub/Install-StudentReportCard.bat'), false);
    assert.equal(isAllowedSetupFile('..\\secret.env'), false);
    assert.equal(isAllowedSetupFile('unknown.exe'), false);
  });

  it('verifies generated desktop-setup files exist with valid scripts, JSON, and CRLF', () => {
    const fixedDir = path.join(process.cwd(), 'public', 'desktop-setup');
    const html = fs.readFileSync(path.join(fixedDir, 'Class Report Card Studio.html'), 'utf8');
    assert.ok(html.includes('"groupWork"'));
    assert.ok(html.includes('activeStudentIdRef.current'));
    assert.ok(html.includes('Math.abs(diff) <= 1e-6'));

    const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
    let m: RegExpExecArray | null;
    let scripts = 0;
    while ((m = scriptRegex.exec(html)) !== null) {
      const open = m[0].slice(0, m[0].indexOf('>') + 1);
      if (/\bsrc\s*=/i.test(open)) continue;
      const body = m[1].trim();
      if (!body) continue;
      if (/type\s*=\s*["']application\/(ld\+)?json["']/i.test(open)) {
        JSON.parse(body);
      } else {
        new vm.Script(body);
      }
      scripts++;
    }
    assert.ok(scripts >= 2);

    for (const crlfFile of [
      'Install-StudentReportCard.bat',
      'Install-StudentReportCard.ps1',
      'LAPTOP-INSTALL.txt',
    ]) {
      const text = fs.readFileSync(path.join(fixedDir, crlfFile), 'utf8');
      assert.ok(text.includes('\r\n'), `${crlfFile} should contain CRLF`);
      const lfOnly = text.replace(/\r\n/g, '').includes('\n');
      assert.equal(lfOnly, false, `${crlfFile} must not contain LF-only lines`);
    }

    const seed = fs.readFileSync(path.join(fixedDir, 'otmag-initial-data.json'), 'utf8');
    const parsedSeed = JSON.parse(seed) as { data?: { lessonSubStrandLibrary?: unknown[] } };
    assert.ok(Array.isArray(parsedSeed.data?.lessonSubStrandLibrary));
    assert.equal(seed.includes('dntkpz7g7u2mivxukh6qha-738927929253'), false);
    assert.equal(seed.includes('rnpfoq4pprm3cfcr6hgaoj-716833510033'), false);
    assert.equal(seed.includes('26kcsn2feflclfd45m73ud-716833510033'), false);
  });
});

describe('PWA & ot-mag.vercel.app installer kit', () => {
  it('blocks traversal on Vercel kit downloads and allows only kit files', () => {
    assert.equal(isAllowedVercelKitFile('manifest.webmanifest'), true);
    assert.equal(isAllowedVercelKitFile('sw.js'), true);
    assert.equal(isAllowedVercelKitFile('vercel.json'), true);
    assert.equal(isAllowedVercelKitFile('../server.ts'), false);
    assert.equal(isAllowedVercelKitFile('public/sw.js'), false);
    assert.equal(isAllowedVercelKitFile('evil.sh'), false);
  });

  it('validates manifest.webmanifest, sw.js syntax, vercel.json, and PNG icon dimensions', () => {
    const kitDir = path.join(process.cwd(), 'public', 'vercel-kit');
    const manifest = JSON.parse(fs.readFileSync(path.join(kitDir, 'manifest.webmanifest'), 'utf8')) as {
      id: string;
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
    };
    assert.equal(manifest.id, '/');
    assert.equal(manifest.start_url, '/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.short_name.length <= 12);
    assert.ok(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
    assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
    assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
    assert.ok(manifest.icons.every((i) => i.purpose !== 'any maskable'));

    const swCode = fs.readFileSync(path.join(kitDir, 'sw.js'), 'utf8');
    new vm.Script(swCode, { filename: 'sw.js' });

    const vercelCfg = JSON.parse(fs.readFileSync(path.join(kitDir, 'vercel.json'), 'utf8')) as {
      headers?: unknown[];
      rewrites?: unknown[];
    };
    assert.ok(Array.isArray(vercelCfg.headers) && vercelCfg.headers.length >= 2);
    assert.ok(Array.isArray(vercelCfg.rewrites) && vercelCfg.rewrites.length >= 1);

    const pngExpectations: Array<[string, number]> = [
      ['pwa-192x192.png', 192],
      ['pwa-512x512.png', 512],
      ['pwa-maskable-512x512.png', 512],
      ['apple-touch-icon.png', 180],
    ];
    for (const [name, size] of pngExpectations) {
      const buf = fs.readFileSync(path.join(process.cwd(), 'public', name));
      assert.equal(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a', `${name} must be a valid PNG`);
      assert.equal(buf.readUInt32BE(16), size, `${name} width`);
      assert.equal(buf.readUInt32BE(20), size, `${name} height`);
    }
  });
});
