/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import {
  Calculator,
  Download,
  ExternalLink,
  FileCheck2,
  LayoutDashboard,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { OverviewDownloadsView } from './components/OverviewDownloadsView.tsx';
import { VerifiedFixesView } from './components/VerifiedFixesView.tsx';
import { GradingVerifier } from './components/GradingVerifier.tsx';
import { PhoneLaptopInstallerView } from './components/PhoneLaptopInstallerView.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';

type TabId = 'overview' | 'installer' | 'fixes' | 'verifier' | 'preview';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Package & Checks', icon: LayoutDashboard },
  { id: 'installer', label: 'Phone & Laptop', icon: Smartphone },
  { id: 'fixes', label: 'Verified Fixes', icon: Wrench },
  { id: 'verifier', label: 'Grading Verifier', icon: Calculator },
  { id: 'preview', label: 'Live Fixed App', icon: FileCheck2 },
];

const FIXED_APP_URL = '/desktop-setup/Class%20Report%20Card%20Studio.html';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');

  const currentMeta: Record<TabId, { title: string; subtitle: string }> = {
    overview: {
      title: 'Package & Diagnostics',
      subtitle: 'Updated Windows installer files and live verification checks.',
    },
    installer: {
      title: 'Phone & Laptop Installer',
      subtitle: 'Install on Android, iPhone, Windows, and Mac — plus the ot-mag.vercel.app kit.',
    },
    fixes: {
      title: 'Verified Fixes',
      subtitle: 'Exact bugs identified and patched across the app and installer scripts.',
    },
    verifier: {
      title: 'Grading Verifier',
      subtitle: 'Confirm Group Work weighting, per-subject rounding, and tie-safe positions.',
    },
    preview: {
      title: 'Live Fixed App',
      subtitle: 'Interactive preview of the updated Class Report Card Studio build.',
    },
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col md:flex-row">
      {/* Sidebar navigation */}
      <aside className="md:w-60 lg:w-64 bg-white border-b md:border-b-0 md:border-r border-slate-200 shrink-0 flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="OtMag icon"
              className="w-8 h-8 rounded-md shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 leading-tight truncate">
                OtMag Report Card
              </p>
              <p className="text-[11px] text-slate-500 leading-tight truncate">
                Fixed Setup &amp; Diagnostics
              </p>
            </div>
          </div>
        </div>

        <nav className="p-2 md:p-3 flex md:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 text-left ${
                  active
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200/80'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-800' : 'text-slate-400'}`} />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="hidden md:block mt-auto p-4 border-t border-slate-200 text-xs text-slate-500 leading-relaxed">
          <p className="font-semibold text-slate-700">Original files preserved</p>
          <p className="mt-1">
            All patches are written to a clean downloadable bundle so your uploaded attachments stay intact.
          </p>
        </div>
      </aside>

      {/* Main viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              {currentMeta[activeTab].title}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {currentMeta[activeTab].subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <PWAInstallButton />
            {activeTab === 'preview' ? (
              <a
                href={FIXED_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Full Screen
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                Preview Fixed App
              </button>
            )}
            <a
              href="/api/desktop-setup/download"
              download="Class-Report-Card-Studio-Setup.zip"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download ZIP
            </a>
          </div>
        </header>

        <main className={activeTab === 'preview' ? 'flex-1 p-4 sm:p-6 flex flex-col' : 'flex-1 p-5 sm:p-8 max-w-6xl w-full'}>
          {activeTab === 'overview' && (
            <OverviewDownloadsView
              onOpenPreview={() => setActiveTab('preview')}
              onOpenFixes={() => setActiveTab('fixes')}
            />
          )}
          {activeTab === 'installer' && <PhoneLaptopInstallerView />}
          {activeTab === 'fixes' && <VerifiedFixesView />}
          {activeTab === 'verifier' && <GradingVerifier />}
          {activeTab === 'preview' && (
            <div className="flex-1 min-h-[700px] border border-slate-200 bg-white rounded-lg overflow-hidden flex flex-col">
              <iframe
                title="OtMag Report Card System (Fixed Build)"
                src={FIXED_APP_URL}
                className="w-full flex-1 min-h-[700px] border-0 bg-white"
              />
            </div>
          )}
        </main>
      </div>

      <OfflineIndicator />
    </div>
  );
}
