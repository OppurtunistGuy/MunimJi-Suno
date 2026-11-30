import React, { useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Compass,
  FileSpreadsheet,
  Globe,
  History,
  IndianRupee,
  LogOut,
  Mic,
  Package,
  RotateCcw,
  ShieldEllipsis,
  Store,
} from 'lucide-react';

interface JurySandboxBannerProps {
  geminiConfigured: boolean;
  onJumpTab: (tab: 'counter' | 'stock' | 'cashflow' | 'analytics' | 'logs') => void;
  onOpenExcel: () => void;
  onOpenLanguages: () => void;
  onOpenShopSwitch: () => void;
  onOpenAdmin: () => void;
  onResetDemo: () => void;
  onExitJury: () => void;
}

export const JurySandboxBanner: React.FC<JurySandboxBannerProps> = ({
  geminiConfigured,
  onJumpTab,
  onOpenExcel,
  onOpenLanguages,
  onOpenShopSwitch,
  onOpenAdmin,
  onResetDemo,
  onExitJury,
}) => {
  const [tourOpen, setTourOpen] = useState(false);

  const jumpItems: Array<{
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    action: () => void;
  }> = [
    {
      label: 'Counter & Presets',
      hint: 'Voice presets + inline cards',
      icon: Mic,
      action: () => onJumpTab('counter'),
    },
    {
      label: 'Stock & Transfers',
      hint: '3 branches · read-back confirm',
      icon: Package,
      action: () => onJumpTab('stock'),
    },
    {
      label: 'Udhaar & Cash Flow',
      hint: 'Part-pay + WhatsApp remind',
      icon: IndianRupee,
      action: () => onJumpTab('cashflow'),
    },
    {
      label: 'Analytics Report',
      hint: '4 charts + branch value',
      icon: BarChart3,
      action: () => onJumpTab('analytics'),
    },
    {
      label: 'History & 5m Undo',
      hint: 'Audit trail + reversal',
      icon: History,
      action: () => onJumpTab('logs'),
    },
    {
      label: 'Excel / CSV Import',
      hint: 'Bulk sheet parser',
      icon: FileSpreadsheet,
      action: onOpenExcel,
    },
    {
      label: '8 Native Languages',
      hint: 'हिन्दी, मराठी, ગુજરાતી, తెలుగు...',
      icon: Globe,
      action: onOpenLanguages,
    },
    {
      label: 'Multi-Shop & Invite',
      hint: 'Try code: JURY-2026',
      icon: Store,
      action: onOpenShopSwitch,
    },
    {
      label: 'Admin + Estimator',
      hint: 'PIN: 1234 · IVR Logs · Margin',
      icon: ShieldEllipsis,
      action: onOpenAdmin,
    },
  ];

  return (
    <div className="mb-4 rounded-2xl border border-orange-200 bg-orange-50/75 px-3.5 py-3 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F97316] text-white">
            <Compass className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-xs font-extrabold text-slate-900">
                Event Jury Test Window · No Login
              </p>
              <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#F97316] border border-orange-200">
                Owner/Admin PIN: 1234 · Staff: 0000
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-600">
              {geminiConfigured
                ? 'Predefined multi-branch dataset active · Live Gemini text + sample presets ready'
                : 'Predefined multi-branch dataset active · GEMINI_API_KEY not set (use Sample Presets on Counter)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTourOpen((v) => !v)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-orange-300 bg-white px-2.5 text-xs font-bold text-[#F97316] hover:bg-orange-50 cursor-pointer"
          >
            <span>Test All Features</span>
            {tourOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={onExitJury}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {tourOpen && (
        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-orange-200/80 pt-3 sm:grid-cols-2 lg:grid-cols-3">
          {jumpItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setTourOpen(false);
                  item.action();
                }}
                className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-orange-200 bg-white px-3 py-2 text-left transition-colors hover:border-[#F97316] hover:bg-orange-50/40 cursor-pointer"
              >
                <Icon className="h-4 w-4 shrink-0 text-[#F97316]" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">{item.label}</p>
                  <p className="truncate text-[11px] text-slate-500">{item.hint}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
