/**
 * Pure domain logic matching the updated OtMag Report Card System bundle.
 * Used both by the live Grading Verifier UI and by node:test unit checks.
 */

export type AssessmentKey = 'cat1' | 'cat2' | 'groupWork' | 'projectWork' | 'examination';

export interface ScoreMap {
  cat1?: string | number;
  cat2?: string | number;
  groupWork?: string | number;
  projectWork?: string | number;
  examination?: string | number;
}

export interface StudentAttendance {
  present: string;
  absent?: string;
  late?: string;
}

export interface StudentRecord {
  id: string;
  name: string;
  scores: Record<string, ScoreMap>;
  attendance?: Partial<StudentAttendance> | null;
}

export const ASSESSMENT_MAX: Record<AssessmentKey, number> = {
  cat1: 10,
  cat2: 20,
  groupWork: 20,
  projectWork: 100,
  examination: 100,
};

export const CLASS_SCORE_ASSESSMENTS: readonly AssessmentKey[] = [
  'cat1',
  'cat2',
  'groupWork',
  'projectWork',
];

export const CLASS_SCORE_RAW_MAX = CLASS_SCORE_ASSESSMENTS.reduce(
  (sum, key) => sum + ASSESSMENT_MAX[key],
  0,
); // 150

export const GRADE_BANDS = [
  { minimum: 90, grade: '1', remark: 'HIGHEST' },
  { minimum: 80, grade: '2', remark: 'HIGHER' },
  { minimum: 70, grade: '3', remark: 'HIGH' },
  { minimum: 60, grade: '4', remark: 'HIGH AVERAGE' },
  { minimum: 55, grade: '5', remark: 'AVERAGE' },
  { minimum: 50, grade: '6', remark: 'LOW AVERAGE' },
  { minimum: 45, grade: '7', remark: 'LOW' },
  { minimum: 40, grade: '8', remark: 'LOWER' },
  { minimum: 0, grade: '9', remark: 'LOWEST' },
] as const;

export function gradeForPercentage(percentage: number): string {
  for (const band of GRADE_BANDS) {
    if (percentage >= band.minimum) return band.grade;
  }
  return '9';
}

export function remarkForPercentage(percentage: number): string {
  for (const band of GRADE_BANDS) {
    if (percentage >= band.minimum) return band.remark;
  }
  return 'LOWEST';
}

export function assessmentScore(
  student: StudentRecord,
  subject: string,
  assessments: readonly AssessmentKey[],
): { score: number; maximum: number } | null {
  const scores = student.scores?.[subject];
  if (!scores) return null;
  let totalScore = 0;
  let totalMax = 0;
  let count = 0;
  for (const key of assessments) {
    const raw = scores[key];
    if (raw !== '' && raw != null) {
      const num = Number(raw);
      if (Number.isFinite(num)) {
        totalScore += num;
        totalMax += ASSESSMENT_MAX[key];
        count++;
      }
    }
  }
  return count > 0 ? { score: totalScore, maximum: totalMax } : null;
}

export function weightedAssessmentScore(
  student: StudentRecord,
  subject: string,
  assessments: readonly AssessmentKey[],
  weight: number,
): { score: number; maximum: number } | null {
  const result = assessmentScore(student, subject, assessments);
  if (!result || result.maximum <= 0) return null;
  return {
    score: Math.round((result.score / result.maximum) * weight * 100) / 100,
    maximum: weight,
  };
}

/** Matches reportMarkup(): rounds weighted class (50%) and exam (50%) marks per subject before summing. */
export function reportSubjectScore(
  student: StudentRecord,
  subject: string,
  mockOnly = false,
): { score: number; maximum: number } | null {
  if (mockOnly) return assessmentScore(student, subject, ['examination']);
  const classScore = weightedAssessmentScore(student, subject, CLASS_SCORE_ASSESSMENTS, 50);
  const examScore = weightedAssessmentScore(student, subject, ['examination'], 50);
  if (!classScore && !examScore) return null;
  return {
    score: (classScore ? Math.round(classScore.score) : 0) + (examScore ? Math.round(examScore.score) : 0),
    maximum: (classScore?.maximum || 0) + (examScore?.maximum || 0),
  };
}

export interface ReportScoreSummary {
  classScore: number;
  classMaximum: number;
  examsScore: number;
  examsMaximum: number;
  totalScore: number;
  maximumScore: number;
}

export function reportScoreSummary(
  student: StudentRecord,
  subjects: readonly string[],
  mockOnly = false,
): ReportScoreSummary {
  const summary: ReportScoreSummary = {
    classScore: 0,
    classMaximum: 0,
    examsScore: 0,
    examsMaximum: 0,
    totalScore: 0,
    maximumScore: 0,
  };
  for (const subject of subjects) {
    if (mockOnly) {
      const mockScore = assessmentScore(student, subject, ['examination']);
      if (mockScore) {
        summary.examsScore += mockScore.score;
        summary.examsMaximum += mockScore.maximum;
        summary.totalScore += mockScore.score;
        summary.maximumScore += mockScore.maximum;
      }
      continue;
    }
    const classScore = weightedAssessmentScore(student, subject, CLASS_SCORE_ASSESSMENTS, 50);
    const examScore = weightedAssessmentScore(student, subject, ['examination'], 50);
    const classMark = classScore ? Math.round(classScore.score) : 0;
    const examMark = examScore ? Math.round(examScore.score) : 0;
    if (classScore) {
      summary.classScore += classMark;
      summary.classMaximum += classScore.maximum;
    }
    if (examScore) {
      summary.examsScore += examMark;
      summary.examsMaximum += examScore.maximum;
    }
    if (classScore || examScore) {
      summary.totalScore += classMark + examMark;
      summary.maximumScore += (classScore?.maximum || 0) + (examScore?.maximum || 0);
    }
  }
  return summary;
}

export function ordinalPosition(position: number): string {
  const lastTwoDigits = position % 100;
  if (lastTwoDigits >= 11 && lastTwoDigits <= 13) return `${position}th`;
  const suffix =
    position % 10 === 1 ? 'st' : position % 10 === 2 ? 'nd' : position % 10 === 3 ? 'rd' : 'th';
  return `${position}${suffix}`;
}

export function classPositions(
  students: readonly StudentRecord[],
  subjects: readonly string[],
  mockOnly = false,
): Map<string, string> {
  const EPS = 1e-6;
  const ranked = students
    .map((student) => ({ student, summary: reportScoreSummary(student, subjects, mockOnly) }))
    .filter((item) => item.summary.maximumScore > 0)
    .sort((left, right) => {
      const diff =
        right.summary.totalScore * left.summary.maximumScore -
        left.summary.totalScore * right.summary.maximumScore;
      return Math.abs(diff) <= EPS ? 0 : diff;
    });
  const positions = new Map<string, string>();
  let prev: ReportScoreSummary | null = null;
  let current = 0;
  ranked.forEach((item, index) => {
    if (
      !prev ||
      Math.abs(item.summary.totalScore * prev.maximumScore - prev.totalScore * item.summary.maximumScore) > EPS
    ) {
      current = index + 1;
    }
    positions.set(item.student.id, ordinalPosition(current));
    prev = item.summary;
  });
  return positions;
}

export function subjectPositions(
  students: readonly StudentRecord[],
  subjects: readonly string[],
  mockOnly = false,
): Map<string, Map<string, string>> {
  const EPS = 1e-6;
  return new Map(
    subjects.map((subject) => {
      const ranked = students
        .map((student) => ({ student, result: reportSubjectScore(student, subject, mockOnly) }))
        .filter((item): item is { student: StudentRecord; result: { score: number; maximum: number } } => item.result !== null)
        .sort((left, right) => {
          const diff =
            right.result.score * left.result.maximum - left.result.score * right.result.maximum;
          return Math.abs(diff) <= EPS ? 0 : diff;
        });
      const positions = new Map<string, string>();
      let prev: { score: number; maximum: number } | null = null;
      let current = 0;
      ranked.forEach((item, index) => {
        if (
          !prev ||
          Math.abs(item.result.score * prev.maximum - prev.score * item.result.maximum) > EPS
        ) {
          current = index + 1;
        }
        positions.set(item.student.id, ordinalPosition(current));
        prev = item.result;
      });
      return [subject, positions];
    }),
  );
}

/** Formats canonical roster key matching storage.ts rosterContextKey() */
export function rosterContextKey(className: string, term: string, isMock = false): string {
  const normalizedClass = className.trim().toLowerCase();
  const normalizedTerm = term.trim().toLowerCase();
  return isMock
    ? JSON.stringify([normalizedClass, normalizedTerm, 'mock'])
    : JSON.stringify([normalizedClass, normalizedTerm]);
}

/** Parses JSON-encoded roster keys produced by storage.ts with legacy `::` fallback. */
export function parseRosterContextKey(
  key: string,
  fallbackClass = '',
  fallbackTerm = 'First Term',
): { className: string; term: string; mode: 'exams' | 'mock' } {
  let parts: string[] = [];
  if (key.startsWith('[')) {
    try {
      const parsed = JSON.parse(key);
      if (Array.isArray(parsed)) {
        parts = parsed.map((v) => String(v ?? ''));
      } else {
        parts = key.split('::');
      }
    } catch {
      parts = key.split('::');
    }
  } else {
    parts = key.split('::');
  }
  return {
    className: parts[0]?.trim() || fallbackClass,
    term: parts[1]?.trim() || fallbackTerm,
    mode: parts[2] === 'mock' ? 'mock' : 'exams',
  };
}

/** Preserves present, absent, and late attendance strings without stripping absent/late. */
export function preserveAttendance(raw: unknown): StudentAttendance {
  if (!raw || typeof raw !== 'object') {
    return { present: '' };
  }
  const obj = raw as Record<string, unknown>;
  const out: StudentAttendance = {
    present: String(obj.present ?? ''),
  };
  if (obj.absent != null && String(obj.absent) !== '') {
    out.absent = String(obj.absent);
  }
  if (obj.late != null && String(obj.late) !== '') {
    out.late = String(obj.late);
  }
  return out;
}

export const DESKTOP_SETUP_FILES = [
  {
    name: 'Class Report Card Studio.html',
    role: 'Main desktop & offline web app',
    mime: 'text/html; charset=utf-8',
    expectsCRLF: false,
  },
  {
    name: 'Install-StudentReportCard.bat',
    role: 'Windows double-click launcher',
    mime: 'application/x-bat',
    expectsCRLF: true,
  },
  {
    name: 'Install-StudentReportCard.ps1',
    role: 'Windows installer & local HTTP host',
    mime: 'text/plain; charset=utf-8',
    expectsCRLF: true,
  },
  {
    name: 'otmag-initial-data.json',
    role: 'Seed curriculum & school metadata',
    mime: 'application/json; charset=utf-8',
    expectsCRLF: false,
  },
  {
    name: 'LAPTOP-INSTALL.txt',
    role: 'Offline & Cloud Sync setup guide',
    mime: 'text/plain; charset=utf-8',
    expectsCRLF: true,
  },
] as const;

const ALLOWED_FILE_NAMES = new Set<string>(DESKTOP_SETUP_FILES.map((f) => f.name));

export function isAllowedSetupFile(name: string): boolean {
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) {
    return false;
  }
  return ALLOWED_FILE_NAMES.has(name);
}

export const VERCEL_KIT_FILES = [
  { name: 'manifest.webmanifest', role: 'PWA manifest for phones & laptops', dest: 'public/', mime: 'application/manifest+json; charset=utf-8' },
  { name: 'sw.js', role: 'Offline service worker', dest: 'public/', mime: 'application/javascript; charset=utf-8' },
  { name: 'pwa-192x192.png', role: 'Android home screen icon (192px)', dest: 'public/', mime: 'image/png' },
  { name: 'pwa-512x512.png', role: 'Splash & desktop icon (512px)', dest: 'public/', mime: 'image/png' },
  { name: 'pwa-maskable-512x512.png', role: 'Adaptive Android icon (safe zone)', dest: 'public/', mime: 'image/png' },
  { name: 'apple-touch-icon.png', role: 'iPhone & iPad icon (180px)', dest: 'public/', mime: 'image/png' },
  { name: 'icon.svg', role: 'Browser tab vector icon', dest: 'public/', mime: 'image/svg+xml' },
  { name: 'vercel.json', role: 'Vercel headers & SPA rewrite config', dest: 'repo root', mime: 'application/json; charset=utf-8' },
  { name: 'install-snippet.html', role: 'Head tags & Install button snippet', dest: 'index.html', mime: 'text/html; charset=utf-8' },
  { name: 'VERCEL-INSTALL-GUIDE.txt', role: 'Step-by-step Vercel setup guide', dest: 'docs', mime: 'text/plain; charset=utf-8' },
] as const;

const ALLOWED_VERCEL_KIT_NAMES = new Set<string>(VERCEL_KIT_FILES.map((f) => f.name));

export function isAllowedVercelKitFile(name: string): boolean {
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) {
    return false;
  }
  return ALLOWED_VERCEL_KIT_NAMES.has(name);
}

export interface VerifiedFixItem {
  id: string;
  file: string;
  area: string;
  severity: 'Critical' | 'High' | 'Medium';
  title: string;
  before: string;
  after: string;
  impact: string;
}

export const VERIFIED_FIXES: readonly VerifiedFixItem[] = [
  {
    id: 'group-work-weight',
    file: 'Class Report Card Studio.html',
    area: 'src/utils/grading.ts',
    severity: 'Critical',
    title: 'Group Work omitted from Class Score calculation',
    before: 'CLASS_SCORE_ASSESSMENTS = ["cat1", "cat2", "projectWork"] (max 130)',
    after: 'CLASS_SCORE_ASSESSMENTS = ["cat1", "cat2", "groupWork", "projectWork"] (max 150)',
    impact: 'Group Work marks (0–20) now feed into weighted 50% Class Scores, totals, grades, and rankings.',
  },
  {
    id: 'rounding-alignment',
    file: 'Class Report Card Studio.html',
    area: 'src/utils/grading.ts',
    severity: 'Critical',
    title: 'Rounding mismatch between printed report cards and rankings',
    before: 'reportScoreSummary() summed unrounded decimals while reportMarkup() rounded per subject',
    after: 'reportSubjectScore() and reportScoreSummary() round class & exam marks per subject',
    impact: 'Class totals and positions now match the exact numbers printed in the report card table.',
  },
  {
    id: 'save-state-truncation',
    file: 'Install-StudentReportCard.ps1',
    area: 'HandleClient /__otmag_save_state',
    severity: 'Critical',
    title: 'Truncated HTTP upload could overwrite saved desktop backup',
    before: 'Wrote bodyBytes to disk whenever length > 2 even if client disconnected mid-upload',
    after: 'Verifies complete Content-Length read and leading JSON object brace before saving',
    impact: 'Prevents corrupted desktop backups if the window closes or drops during auto-save.',
  },
  {
    id: 'roster-key-parser',
    file: 'Class Report Card Studio.html',
    area: 'src/utils/performanceMetrics.ts',
    severity: 'High',
    title: 'Saved class/term rosters corrupted in Performance Trends',
    before: 'key.split("::") on JSON-encoded keys produced ["basic 6","first term"] as class name',
    after: 'Parses JSON array keys with :: fallback for legacy rosters',
    impact: 'Historical terms and mock examinations now display accurate class names, terms, and modes.',
  },
  {
    id: 'voice-stale-closure',
    file: 'Class Report Card Studio.html',
    area: 'src/components/Step3EnterScores.tsx',
    severity: 'High',
    title: 'Voice entry overwrote the first student after auto-advance',
    before: 'rec.onresult captured initial activeStudent and handleScoreInput closure',
    after: 'Reads activeStudentIdRef and handleScoreInputRef on every spoken mark',
    impact: 'Continuous hands-free dictation advances and writes marks to each subsequent student accurately.',
  },
  {
    id: 'attendance-strip',
    file: 'Class Report Card Studio.html',
    area: 'src/utils/storage.ts & runtime.ts',
    severity: 'High',
    title: 'Absent and Late attendance counts dropped on reload',
    before: 'Normalized attendance to { present } only during load/save and vault recovery',
    after: 'Preserves present, absent, and late fields everywhere',
    impact: 'Prevents silent loss of Absent and Late attendance entries across restarts and backups.',
  },
  {
    id: 'fp-tie-breaking',
    file: 'Class Report Card Studio.html',
    area: 'src/utils/grading.ts',
    severity: 'High',
    title: 'Strict float equality broke tied class/subject positions',
    before: 'Cross-multiplied totals checked with !== could split identical scores',
    after: 'Uses epsilon tolerance (1e-6) in both sort and rank tie checks',
    impact: 'Students with identical weighted totals reliably share the exact same ordinal rank.',
  },
  {
    id: 'mig-content-length',
    file: 'Install-StudentReportCard.ps1',
    area: 'Migration Bridge HTTP listener',
    severity: 'High',
    title: 'Unbounded Content-Length and missing OPTIONS preflight',
    before: 'Parsed Content-Length via [int] with no upper bound or preflight response',
    after: 'Handles OPTIONS (204), caps payload at 64 MB (413), and verifies full read',
    impact: 'Eliminates memory spike / crash risk and improves browser migration reliability.',
  },
  {
    id: 'csc-exit-code',
    file: 'Install-StudentReportCard.ps1',
    area: 'csc.exe compile fallback',
    severity: 'Medium',
    title: 'Stale EXE masked failed fallback compilation',
    before: 'Checked Test-Path $exePath without verifying $LASTEXITCODE',
    after: 'Requires $LASTEXITCODE -eq 0 and logs compiler warnings on failure',
    impact: 'Avoids silently running an outdated executable after a compilation error.',
  },
  {
    id: 'bat-crlf',
    file: 'Install-StudentReportCard.bat',
    area: 'Line endings',
    severity: 'Medium',
    title: 'Batch installer used LF-only line endings',
    before: '46 LF-only newlines (0 CRLF)',
    after: 'Converted strictly to Windows CRLF (\\r\\n)',
    impact: 'Prevents cmd.exe parsing glitches on older Windows 7/8/10 builds.',
  },
  {
    id: 'zero-scores-input',
    file: 'Class Report Card Studio.html',
    area: 'src/components/Step3EnterScores.tsx',
    severity: 'Medium',
    title: 'Could not enter 00 for CAT 1, CAT 2, or Group Work',
    before: 'minimumScore rejected 0 on two-digit class assessments',
    after: 'Allows 00 through maximum for both keyboard and voice entry',
    impact: 'Teachers can accurately record zero marks instead of leaving fields blank.',
  },
  {
    id: 'import-dedupe-and-email',
    file: 'Class Report Card Studio.html',
    area: 'App.tsx & Step1ClassAndStudents.tsx',
    severity: 'Medium',
    title: 'Duplicate import counting & forced uppercase email addresses',
    before: 'updatedWithScores incremented per duplicate row; schoolEmail forced UPPERCASE',
    after: 'Tracks updatedWithScores per unique student key; keeps schoolEmail casing',
    impact: 'Accurate import summaries and clean lowercase school contact email addresses.',
  },
  {
    id: 'popup-origin-text',
    file: 'Class Report Card Studio.html',
    area: 'src/firebase.ts',
    severity: 'Medium',
    title: 'Hardcoded port 45821 in popup-blocked instructions',
    before: 'Always instructed users to allow http://localhost:45821',
    after: 'Shows the active window.location.origin (ports 45821–45860 fallback)',
    impact: 'Accurate troubleshooting message when the desktop launcher picks another port.',
  },
];
