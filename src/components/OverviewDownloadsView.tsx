import { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  FileText,
  Terminal,
  RefreshCw,
} from 'lucide-react';

export interface SetupFileEntry {
  name: string;
  role: string;
  mime: string;
  expectsCRLF: boolean;
  exists: boolean;
  sizeBytes: number;
  sha256: string;
  crlf: number;
  lfOnly: number;
  downloadUrl?: string;
}

export interface DiagnosticCheck {
  id: string;
  label: string;
  detail: string;
  passed: boolean;
}

export interface DiagnosticsPayload {
  checksPassed: number;
  checksTotal: number;
  checks: DiagnosticCheck[];
  seedStats: {
    version: number;
    exportedAt: string;
    students: number;
    rosters: number;
    subStrandLessons: number;
    staleUrlsFound: number;
  };
  originalBatHadLfOnly: boolean;
  fixesCount: number;
}

interface OverviewDownloadsViewProps {
  onOpenPreview: () => void;
  onOpenFixes: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function fileIcon(name: string) {
  if (name.endsWith('.html')) return FileCode2;
  if (name.endsWith('.json')) return FileJson;
  if (name.endsWith('.bat') || name.endsWith('.ps1')) return Terminal;
  return FileText;
}

export function OverviewDownloadsView({
  onOpenPreview,
  onOpenFixes,
}: OverviewDownloadsViewProps) {
  const [files, setFiles] = useState<SetupFileEntry[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [filesRes, diagRes] = await Promise.all([
        fetch('/api/desktop-setup/files'),
        fetch('/api/diagnostics'),
      ]);
      if (!filesRes.ok || !diagRes.ok) {
        throw new Error('Could not read the fixed setup package from the server.');
      }
      const filesJson = (await filesRes.json()) as { files: SetupFileEntry[] };
      const diagJson = (await diagRes.json()) as DiagnosticsPayload;
      setFiles(filesJson.files);
      setDiagnostics(diagJson);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load package diagnostics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const allPassed =
    diagnostics !== null && diagnostics.checksPassed === diagnostics.checksTotal;

  return (
    <div className="space-y-8">
      {/* Compact top metrics strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-lg overflow-hidden">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Integrity checks</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {diagnostics ? `${diagnostics.checksPassed}/${diagnostics.checksTotal}` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {allPassed ? 'All automated checks passed' : loading ? 'Verifying files…' : 'Review failed checks below'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Bugs fixed</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-emerald-800 font-mono tabular-nums">
            {diagnostics ? diagnostics.fixesCount : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            <button
              type="button"
              onClick={onOpenFixes}
              className="text-emerald-800 hover:underline font-medium"
            >
              Inspect before &amp; after diffs
            </button>
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Seeded rosters</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {diagnostics ? diagnostics.seedStats.rosters : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-600 tabular-nums">
            {diagnostics
              ? `${diagnostics.seedStats.subStrandLessons} lessons · ${diagnostics.seedStats.staleUrlsFound} stale URLs`
              : 'Reading otmag-initial-data.json'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Windows package</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
            {files.length > 0 ? `${files.filter((f) => f.exists).length} files` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-600">Original uploads left untouched</p>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-3 p-4 border border-red-200 bg-red-50 rounded-lg text-sm text-red-900">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
          <div className="flex-1">{error}</div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-900 hover:underline"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Package files table */}
      <section className="border border-slate-200 bg-white rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Updated Windows Desktop Setup Files
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Download the complete folder as a ZIP archive or grab individual updated files.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenPreview}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Fixed App
            </button>
            <a
              href="/api/desktop-setup/download"
              download="Class-Report-Card-Studio-Setup.zip"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download ZIP
            </a>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-5">File</th>
                <th className="py-2.5 px-4">Purpose</th>
                <th className="py-2.5 px-4 text-right">Size</th>
                <th className="py-2.5 px-4">Line endings</th>
                <th className="py-2.5 px-4">SHA-256</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading && files.length === 0 ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="h-12">
                    <td className="px-5" colSpan={6}>
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-2/3" />
                    </td>
                  </tr>
                ))
              ) : (
                files.map((file) => {
                  const Icon = fileIcon(file.name);
                  const endingsOk = !file.expectsCRLF || (file.lfOnly === 0 && file.crlf > 0);
                  return (
                    <tr key={file.name} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-5 font-medium text-slate-900 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Icon className="w-4 h-4 text-slate-500 shrink-0" />
                          {file.name}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs">{file.role}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {formatBytes(file.sizeBytes)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {file.expectsCRLF ? (
                          <span className={endingsOk ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                            {endingsOk ? 'Windows CRLF' : `${file.lfOnly} LF-only`}
                          </span>
                        ) : (
                          <span className="text-slate-500">UTF-8</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                        {file.sha256 || '—'}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        {file.downloadUrl ? (
                          <a
                            href={file.downloadUrl}
                            download={file.name}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">Missing</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Automated checks & Windows install instructions */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-3 border border-slate-200 bg-white rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Automated Verification Checks</h2>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Re-run
            </button>
          </div>
          <ul className="divide-y divide-slate-200">
            {(diagnostics?.checks ?? []).map((check) => (
              <li key={check.id} className="px-5 py-3 flex items-start gap-3">
                {check.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{check.label}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{check.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="lg:col-span-2 border border-slate-200 bg-white rounded-lg p-5 flex flex-col">
          <h2 className="text-sm font-semibold text-slate-900">Install on Windows Laptop</h2>
          <p className="text-xs text-slate-500 mt-1">
            Works on Windows 7, 8, 8.1, 10, and 11 without admin rights.
          </p>
          <ol className="mt-4 space-y-3 text-sm text-slate-700 list-decimal list-inside">
            <li>
              Download <span className="font-medium text-slate-900">Class-Report-Card-Studio-Setup.zip</span> and extract it onto your Desktop.
            </li>
            <li>
              Open the extracted <span className="font-medium text-slate-900">Class Report Card Studio Setup</span> folder.
            </li>
            <li>
              Double-click <span className="font-mono text-xs text-slate-900">Install-StudentReportCard.bat</span> and wait for the success message.
            </li>
            <li>
              Launch <span className="font-medium text-slate-900">OtMag REPORT CARD SYSTEM</span> from your Desktop or Start menu.
            </li>
          </ol>
          <div className="mt-5 pt-4 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
            Existing student records, photos, scores, and lesson notes are backed up automatically under{' '}
            <span className="font-mono text-[11px] text-slate-800">C:\Users\&lt;You&gt;\Class Report Card Studio</span>.
            For Cloud Sync Google sign-in, confirm <span className="font-mono text-[11px] text-slate-800">localhost</span> is listed under Firebase Authorized Domains.
          </div>
        </section>
      </div>
    </div>
  );
}
