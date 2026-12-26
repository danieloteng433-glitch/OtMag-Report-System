import { useState } from 'react';
import { Download, Laptop, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
      >
        {isIOS ? <Share className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
        Install App
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-white border border-slate-200 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="OtMag icon"
                  className="w-10 h-10 rounded-lg border border-slate-200 shrink-0"
                />
                <div>
                  <h2 id="pwa-install-guide-title" className="text-base font-bold text-slate-900">
                    Install OtMag App
                  </h2>
                  <p className="text-xs text-slate-500">
                    Install on your phone or laptop for quick offline access.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm text-slate-700">
              {isIOS ? (
                <div className="p-3.5 rounded-md bg-emerald-50 border border-emerald-200/80">
                  <p className="font-semibold text-emerald-950 flex items-center gap-1.5">
                    <Share className="w-4 h-4 text-emerald-800" />
                    iPhone / iPad (Safari)
                  </p>
                  <ol className="mt-2 space-y-1.5 text-xs text-emerald-950/90 list-decimal list-inside">
                    <li>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> to finish installing.</li>
                  </ol>
                </div>
              ) : isAndroid ? (
                <div className="p-3.5 rounded-md bg-emerald-50 border border-emerald-200/80">
                  <p className="font-semibold text-emerald-950 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-emerald-800" />
                    Android Phone / Tablet
                  </p>
                  <ol className="mt-2 space-y-1.5 text-xs text-emerald-950/90 list-decimal list-inside">
                    <li>Open the browser menu (<strong>⋮</strong>) in Chrome, Edge, or Samsung Internet.</li>
                    <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                    <li>Confirm <strong>Install</strong>.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900 flex items-center gap-1.5 text-xs">
                      <Laptop className="w-3.5 h-3.5 text-emerald-800" />
                      Laptop (Windows / Mac / Chromebook)
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      In Chrome or Edge, click the <strong>Install</strong> icon inside the address bar (or menu <strong>⋮ → Save and share → Install OtMag Report Card System</strong>). For offline Windows desktop <span className="font-mono">.exe</span> shortcuts, download the Windows ZIP below.
                    </p>
                  </div>
                  <div className="space-y-1 pt-3 border-t border-slate-200">
                    <p className="font-semibold text-slate-900 flex items-center gap-1.5 text-xs">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-800" />
                      Phone (Android &amp; iPhone)
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      <strong>Android:</strong> Chrome menu <strong>⋮ → Install app</strong>.<br />
                      <strong>iPhone / iPad:</strong> Safari <strong>Share → Add to Home Screen</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <a
                href="/desktop-setup/Install-StudentReportCard.bat"
                download="Install-StudentReportCard.bat"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                Windows Launcher (.bat)
              </a>
              <div className="flex items-center gap-2">
                <a
                  href="/api/desktop-setup/download"
                  download="Class-Report-Card-Studio-Setup.zip"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Windows ZIP
                </a>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
