import type { AppView } from '../types/application';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onStartApplication: () => void;
}

export function TopBar({ activeView, onNavigate, onStartApplication }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
        <button
          type="button"
          onClick={() => onNavigate('apply')}
          className="flex items-center gap-2.5 text-left font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded"
        >
          <img
            src="/assets/aistudio/truscore_b9fe4fa0.jpeg"
            alt="TruScore Finance Logo"
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-md object-contain bg-white border border-slate-200 shrink-0"
          />
          <span>TruScore Finance</span>
        </button>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => onNavigate('apply')}
            className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b-2 ${
              activeView === 'apply'
                ? 'border-teal-700 text-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Apply Now
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b-2 ${
              activeView === 'track'
                ? 'border-teal-700 text-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Track Status
          </button>
          <button
            type="button"
            onClick={() => onNavigate('how-it-works')}
            className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b-2 ${
              activeView === 'how-it-works'
                ? 'border-teal-700 text-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Process
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b-2 ${
              activeView === 'admin'
                ? 'border-teal-700 text-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Admin Console
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onStartApplication}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
          >
            New Application
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav aria-label="Mobile" className="flex md:hidden items-center gap-5 overflow-x-auto border-t border-slate-100 px-6 py-2.5 text-xs font-medium text-slate-600">
        <button
          type="button"
          onClick={() => onNavigate('apply')}
          className={`whitespace-nowrap shrink-0 ${activeView === 'apply' ? 'text-teal-700 font-semibold' : ''}`}
        >
          Apply Now
        </button>
        <button
          type="button"
          onClick={() => onNavigate('track')}
          className={`whitespace-nowrap shrink-0 ${activeView === 'track' ? 'text-teal-700 font-semibold' : ''}`}
        >
          Track Status
        </button>
        <button
          type="button"
          onClick={() => onNavigate('how-it-works')}
          className={`whitespace-nowrap shrink-0 ${activeView === 'how-it-works' ? 'text-teal-700 font-semibold' : ''}`}
        >
          Process
        </button>
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className={`whitespace-nowrap shrink-0 ${activeView === 'admin' ? 'text-teal-700 font-semibold' : ''}`}
        >
          Admin Console
        </button>
      </nav>
    </header>
  );
}
