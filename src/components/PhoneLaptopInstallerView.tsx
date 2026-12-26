import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Laptop,
  Smartphone,
  Share,
  ExternalLink,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface KitFileEntry {
  name: string;
  role: string;
  dest: string;
  exists: boolean;
  sizeBytes: number;
  downloadUrl?: string;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function PhoneLaptopInstallerView() {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [files, setFiles] = useState<KitFileEntry[]>([]);
  const [snippet, setSnippet] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void Promise.all([
      fetch('/api/vercel-kit/files').then((r) => r.json()) as Promise<{ files: KitFileEntry[] }>,
      fetch('/vercel-kit/install-snippet.html').then((r) => r.text()),
    ])
      .then(([fileData, snippetText]) => {
        setFiles(fileData.files || []);
        setSnippet(snippetText || '');
      })
      .catch(() => {});
  }, []);

  const handleCopySnippet = async () => {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Install on current device */}
      <section className="border border-slate-200 bg-white rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <img
              src="/pwa-192x192.png"
              alt="OtMag app icon"
              className="w-14 h-14 rounded-xl border border-slate-200 shrink-0"
            />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Install OtMag on Phones &amp; Laptops
              </h2>
              <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                This app is now a full Progressive Web App (PWA). Install it directly to your phone home screen or laptop desktop with offline caching and no app store required.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isInstalled ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
                <Check className="w-3.5 h-3.5" />
                Already Installed
              </span>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Install on This {isAndroid ? 'Phone' : 'Device'}
              </button>
            ) : (
              <a
                href="/api/desktop-setup/download"
                download="Class-Report-Card-Studio-Setup.zip"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Windows Desktop ZIP
              </a>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-200 pt-5">
          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Smartphone className="w-4 h-4 text-emerald-700" />
              Android Phone / Tablet
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Open in Chrome, Edge, or Samsung Internet, tap <strong>Install App</strong> (or menu <strong>⋮ → Install app / Add to Home screen</strong>).
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Share className="w-4 h-4 text-emerald-700" />
              iPhone / iPad (Safari)
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isIOS
                ? 'Tap the Share button at the bottom of Safari, scroll to Add to Home Screen, then tap Add.'
                : 'Open in Safari on iOS, tap Share → Add to Home Screen → Add. Uses the included 180px PNG icon.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Laptop className="w-4 h-4 text-emerald-700" />
              Windows / Mac / Linux Laptop
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Click the install icon in Chrome/Edge&apos;s address bar, or run the standalone Windows installer ZIP for offline desktop <span className="font-mono">.exe</span> shortcuts.
            </p>
          </div>
        </div>
      </section>

      {/* Drop-in kit for ot-mag.vercel.app */}
      <section className="border border-slate-200 bg-white rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Add This Installer to <span className="font-mono text-emerald-800">ot-mag.vercel.app</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Drop this ready-made kit into your Vercel repository to enable one-click phone &amp; laptop installs on <span className="font-mono">ot-mag.vercel.app</span>.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <a
              href="https://ot-mag.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Live Site
            </a>
            <a
              href="/api/vercel-kit/download"
              download="ot-mag-vercel-installer-kit.zip"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Vercel Kit (.zip)
            </a>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-6">File</th>
                <th className="py-2.5 px-4">Purpose</th>
                <th className="py-2.5 px-4">Place in</th>
                <th className="py-2.5 px-4 text-right">Size</th>
                <th className="py-2.5 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {files.map((file) => (
                <tr key={file.name} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-6 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                    {file.name}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{file.role}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {file.dest}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatBytes(file.sizeBytes)}
                  </td>
                  <td className="py-2.5 px-6 text-right whitespace-nowrap">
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
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Copy-paste snippet for index.html */}
      <section className="border border-slate-200 bg-white rounded-lg overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              HTML Snippet for <span className="font-mono">ot-mag.vercel.app/index.html</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Registers the service worker, links the manifest &amp; icons, and shows a floating Install button on phones and laptops.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopySnippet()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Snippet
              </>
            )}
          </button>
        </div>
        <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto max-h-80">
          {snippet || 'Loading snippet…'}
        </pre>
      </section>
    </div>
  );
}
