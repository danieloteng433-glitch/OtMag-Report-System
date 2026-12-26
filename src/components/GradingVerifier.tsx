import { useMemo, useState } from 'react';
import {
  ASSESSMENT_MAX,
  CLASS_SCORE_ASSESSMENTS,
  CLASS_SCORE_RAW_MAX,
  assessmentScore,
  classPositions,
  gradeForPercentage,
  remarkForPercentage,
  reportScoreSummary,
  reportSubjectScore,
  weightedAssessmentScore,
  type StudentRecord,
} from '../lib/otmagLogic.ts';

const SUBJECTS = ['Mathematics'] as const;

interface EditableScores {
  cat1: string;
  cat2: string;
  groupWork: string;
  projectWork: string;
  examination: string;
}

const DEFAULT_SCORES: EditableScores = {
  cat1: '8',
  cat2: '16',
  groupWork: '18',
  projectWork: '66',
  examination: '74',
};

function clampInput(raw: string, max: number): string {
  if (raw === '') return '';
  const cleaned = raw.replace(/[^\d]/g, '');
  if (cleaned === '') return '';
  const n = Math.min(max, Number(cleaned));
  return String(n);
}

export function GradingVerifier() {
  const [scores, setScores] = useState<EditableScores>(DEFAULT_SCORES);

  const calculation = useMemo(() => {
    const sampleStudent: StudentRecord = {
      id: 'preview-learner',
      name: 'Learner A (Your Input)',
      scores: { Mathematics: { ...scores } },
    };

    const peerTie: StudentRecord = {
      id: 'peer-tie',
      name: 'Learner B (Same Rounded Total)',
      scores: { Mathematics: { ...scores } },
    };

    const peerHigher: StudentRecord = {
      id: 'peer-higher',
      name: 'Learner C (Higher Benchmark)',
      scores: {
        Mathematics: { cat1: '9', cat2: '18', groupWork: '19', projectWork: '84', examination: '88' },
      },
    };

    const rawClassFixed = assessmentScore(sampleStudent, 'Mathematics', CLASS_SCORE_ASSESSMENTS);
    const weightedClassFixed = weightedAssessmentScore(sampleStudent, 'Mathematics', CLASS_SCORE_ASSESSMENTS, 50);
    const weightedExamFixed = weightedAssessmentScore(sampleStudent, 'Mathematics', ['examination'], 50);
    const fixedSummary = reportScoreSummary(sampleStudent, SUBJECTS, false);
    const fixedSubject = reportSubjectScore(sampleStudent, 'Mathematics', false);

    // Old buggy calculation (omitted groupWork, raw max 130, unrounded sum)
    const oldClassAssessments = ['cat1', 'cat2', 'projectWork'] as const;
    const rawClassOld = assessmentScore(sampleStudent, 'Mathematics', oldClassAssessments);
    const weightedClassOld = weightedAssessmentScore(sampleStudent, 'Mathematics', oldClassAssessments, 50);
    const oldTotalUnrounded = (weightedClassOld?.score || 0) + (weightedExamFixed?.score || 0);
    const oldMax = (weightedClassOld?.maximum || 0) + (weightedExamFixed?.maximum || 0);

    const fixedPct = fixedSummary.maximumScore > 0 ? (fixedSummary.totalScore / fixedSummary.maximumScore) * 100 : 0;
    const oldPct = oldMax > 0 ? (oldTotalUnrounded / oldMax) * 100 : 0;

    const cohort = [sampleStudent, peerTie, peerHigher];
    const positions = classPositions(cohort, SUBJECTS, false);

    return {
      rawClassFixed,
      weightedClassFixed,
      weightedExamFixed,
      fixedSummary,
      fixedSubject,
      fixedPct,
      rawClassOld,
      weightedClassOld,
      oldTotalUnrounded,
      oldPct,
      cohort: cohort.map((student) => ({
        student,
        summary: reportScoreSummary(student, SUBJECTS, false),
        position: positions.get(student.id) || '—',
      })),
    };
  }, [scores]);

  const fields: Array<{ key: keyof EditableScores; label: string; max: number; note: string }> = [
    { key: 'cat1', label: 'CAT 1', max: ASSESSMENT_MAX.cat1, note: 'Class assessment' },
    { key: 'cat2', label: 'CAT 2', max: ASSESSMENT_MAX.cat2, note: 'Class assessment' },
    { key: 'groupWork', label: 'Group Work', max: ASSESSMENT_MAX.groupWork, note: 'Previously omitted!' },
    { key: 'projectWork', label: 'Project Work', max: ASSESSMENT_MAX.projectWork, note: 'Class assessment' },
    { key: 'examination', label: 'Examination', max: ASSESSMENT_MAX.examination, note: 'Weighted to 50%' },
  ];

  const classScoreDelta =
    (calculation.weightedClassFixed?.score ?? 0) - (calculation.weightedClassOld?.score ?? 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Editable marks */}
        <section className="lg:col-span-5 border border-slate-200 bg-white rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Sample Subject Marks</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter marks (including <span className="font-mono">0</span>) to verify the 50% / 50% report card calculation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setScores(DEFAULT_SCORES)}
              className="text-xs font-medium text-emerald-800 hover:underline shrink-0"
            >
              Reset
            </button>
          </div>

          <div className="space-y-3">
            {fields.map((f) => (
              <div key={f.key} className="grid grid-cols-12 items-center gap-3">
                <label htmlFor={`score-${f.key}`} className="col-span-7 text-sm text-slate-800">
                  <span className="font-medium">{f.label}</span>
                  <span className="block text-[11px] text-slate-500">
                    {f.note} (0–{f.max})
                  </span>
                </label>
                <div className="col-span-5 flex items-center gap-2">
                  <input
                    id={`score-${f.key}`}
                    type="text"
                    inputMode="numeric"
                    value={scores[f.key]}
                    onChange={(e) =>
                      setScores((prev) => ({
                        ...prev,
                        [f.key]: clampInput(e.target.value, f.max),
                      }))
                    }
                    className="w-full px-3 py-2 text-right font-mono text-sm tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700/30 focus:border-emerald-700"
                  />
                  <span className="text-xs font-mono text-slate-500 tabular-nums w-10 shrink-0">
                    /{f.max}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>Raw Class Score total</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {calculation.rawClassFixed
                ? `${calculation.rawClassFixed.score}/${calculation.rawClassFixed.maximum}`
                : `0/${CLASS_SCORE_RAW_MAX}`}
            </span>
          </div>
        </section>

        {/* Old vs Fixed side-by-side comparison */}
        <section className="lg:col-span-7 border border-slate-200 bg-white rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Before vs. After Calculation</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compares the original formula against the fixed 50% Class Score (with Group Work) + 50% Exams Score logic.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5 text-left">Metric</th>
                  <th className="py-2.5 px-4 text-right text-red-800">Before (buggy)</th>
                  <th className="py-2.5 px-5 text-right text-emerald-900">After (fixed)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                <tr>
                  <td className="py-3 px-5 text-slate-700">Raw class score</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600">
                    {calculation.rawClassOld
                      ? `${calculation.rawClassOld.score}/${calculation.rawClassOld.maximum}`
                      : '—'}
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-semibold text-slate-900">
                    {calculation.rawClassFixed
                      ? `${calculation.rawClassFixed.score}/${calculation.rawClassFixed.maximum}`
                      : '—'}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-5 text-slate-700">Weighted Class Score (50%)</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600">
                    {calculation.weightedClassOld
                      ? `${calculation.weightedClassOld.score.toFixed(2)}/50`
                      : '—'}
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-semibold text-emerald-800">
                    {calculation.weightedClassFixed
                      ? `${Math.round(calculation.weightedClassFixed.score)}/50`
                      : '—'}
                    {calculation.weightedClassFixed && (
                      <span className="block text-[11px] font-normal text-slate-500">
                        exact {calculation.weightedClassFixed.score.toFixed(2)}
                      </span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-5 text-slate-700">Weighted Exams Score (50%)</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600">
                    {calculation.weightedExamFixed
                      ? `${calculation.weightedExamFixed.score.toFixed(2)}/50`
                      : '—'}
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-semibold text-slate-900">
                    {calculation.weightedExamFixed
                      ? `${Math.round(calculation.weightedExamFixed.score)}/50`
                      : '—'}
                  </td>
                </tr>
                <tr className="bg-slate-50/70">
                  <td className="py-3 px-5 font-semibold text-slate-900">Report card total</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600">
                    {calculation.oldTotalUnrounded.toFixed(2)}/100
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-bold text-slate-900">
                    {calculation.fixedSubject ? `${calculation.fixedSubject.score}/100` : '—'}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-5 text-slate-700">Grade / remark</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600">
                    {gradeForPercentage(calculation.oldPct)} ({remarkForPercentage(calculation.oldPct)})
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-semibold text-emerald-800">
                    {gradeForPercentage(calculation.fixedPct)} ({remarkForPercentage(calculation.fixedPct)})
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 text-xs text-slate-600">
            Difference caused by including Group Work:{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {classScoreDelta >= 0 ? `+${classScoreDelta.toFixed(2)}` : classScoreDelta.toFixed(2)} pts
            </span>{' '}
            on weighted Class Score.
          </div>
        </section>
      </div>

      {/* Ranking tie-break verification */}
      <section className="border border-slate-200 bg-white rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Tie-Safe Ordinal Position Check</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Confirms Learner A and Learner B share the same ordinal position when totals tie (standard competition ranking).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-5">Learner</th>
                <th className="py-2.5 px-4 text-right">Class (50)</th>
                <th className="py-2.5 px-4 text-right">Exams (50)</th>
                <th className="py-2.5 px-4 text-right">Total (100)</th>
                <th className="py-2.5 px-5 text-right">Position</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums">
              {calculation.cohort.map(({ student, summary, position }) => (
                <tr key={student.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-5 font-medium text-slate-900">{student.name}</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-700">{summary.classScore}</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-700">{summary.examsScore}</td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">{summary.totalScore}</td>
                  <td className="py-3 px-5 text-right font-mono font-semibold text-emerald-800">{position}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
