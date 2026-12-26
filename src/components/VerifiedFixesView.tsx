import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { VERIFIED_FIXES, type VerifiedFixItem } from '../lib/otmagLogic.ts';

type SeverityFilter = 'All' | VerifiedFixItem['severity'];

const SEVERITY_TEXT_CLASS: Record<VerifiedFixItem['severity'], string> = {
  Critical: 'text-red-700 font-semibold',
  High: 'text-amber-700 font-semibold',
  Medium: 'text-slate-700 font-medium',
};

export function VerifiedFixesView() {
  const [severity, setSeverity] = useState<SeverityFilter>('All');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return VERIFIED_FIXES.filter((fix) => {
      if (severity !== 'All' && fix.severity !== severity) return false;
      if (!q) return true;
      return (
        fix.title.toLowerCase().includes(q) ||
        fix.file.toLowerCase().includes(q) ||
        fix.area.toLowerCase().includes(q) ||
        fix.impact.toLowerCase().includes(q)
      );
    });
  }, [severity, query]);

  const counts = useMemo(
    () => ({
      All: VERIFIED_FIXES.length,
      Critical: VERIFIED_FIXES.filter((f) => f.severity === 'Critical').length,
      High: VERIFIED_FIXES.filter((f) => f.severity === 'High').length,
      Medium: VERIFIED_FIXES.filter((f) => f.severity === 'Medium').length,
    }),
    [],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-200 bg-white rounded-lg p-4">
        <div className="flex items-center gap-1 border border-slate-200 rounded-md p-0.5 bg-slate-50 self-start">
          {(['All', 'Critical', 'High', 'Medium'] as const).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setSeverity(level)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors tabular-nums whitespace-nowrap ${
                severity === level
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
              }`}
            >
              {level} ({counts[level]})
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter fixes by file or symptom…"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/30 focus:border-emerald-700"
          />
        </div>
      </div>

      <section className="border border-slate-200 bg-white rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">No matching fixes</p>
            <p className="text-xs text-slate-500 mt-1">
              Clear your search filter to inspect all {VERIFIED_FIXES.length} resolved issues.
            </p>
            <button
              type="button"
              onClick={() => {
                setSeverity('All');
                setQuery('');
              }}
              className="mt-4 px-3 py-1.5 text-xs font-semibold text-emerald-800 border border-emerald-800/30 rounded-md hover:bg-emerald-50"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5 w-24">Severity</th>
                  <th className="py-2.5 px-4">Issue &amp; impact</th>
                  <th className="py-2.5 px-4">File / module</th>
                  <th className="py-2.5 px-4">Before</th>
                  <th className="py-2.5 px-5">After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 align-top">
                {filtered.map((fix) => (
                  <tr key={fix.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className={`py-3.5 px-5 text-xs whitespace-nowrap ${SEVERITY_TEXT_CLASS[fix.severity]}`}>
                      {fix.severity}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <p className="font-semibold text-slate-900 text-sm">{fix.title}</p>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{fix.impact}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="text-xs font-medium text-slate-800">{fix.file}</p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">{fix.area}</p>
                    </td>
                    <td className="py-3.5 px-4 max-w-[230px]">
                      <p className="text-xs font-mono text-red-800 bg-red-50 border border-red-100 rounded px-2 py-1.5 leading-relaxed">
                        {fix.before}
                      </p>
                    </td>
                    <td className="py-3.5 px-5 max-w-[230px]">
                      <p className="text-xs font-mono text-emerald-900 bg-emerald-50 border border-emerald-100 rounded px-2 py-1.5 leading-relaxed">
                        {fix.after}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
