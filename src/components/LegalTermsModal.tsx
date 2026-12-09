import React from 'react';
import { CheckCircle2, FileWarning, Scale, ShieldAlert, X } from 'lucide-react';

export const TERMS_POLICY_VERSION = 'v1.0-2026';

interface LegalTermsModalProps {
  open: boolean;
  acceptedAtIso: string | null;
  onClose: () => void;
  onAccept?: () => void;
}

export const LegalTermsModal: React.FC<LegalTermsModalProps> = ({
  open,
  acceptedAtIso,
  onClose,
  onAccept,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-terms-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-[#0F172A] px-5 py-4 text-white">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F97316] text-white">
              <Scale className="h-4 w-4" />
            </span>
            <div>
              <h2 id="legal-terms-title" className="text-base font-extrabold tracking-tight">
                Terms of Use &amp; Proprietary IP Policy
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-300">
                Munim Ji · Team Sakhi Speaks · Thinkable &amp; Co · Policy {TERMS_POLICY_VERSION}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Terms and IP Policy"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Binding Terms Body */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-[#FAF9F6] p-5 text-xs leading-relaxed text-slate-700 sm:text-sm">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-950">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />
              <p className="text-xs font-semibold">
                By signing in, installing, evaluating, or using Munim Ji, you legally agree to be bound by these Terms of Use and Proprietary Intellectual Property protections.
              </p>
            </div>
          </div>

          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-900">
              1. Exclusive Intellectual Property Ownership
            </h3>
            <p className="mt-1.5 text-xs text-slate-600">
              <strong>Munim Ji</strong> (by <strong>Team Sakhi Speaks</strong>, a product by <strong>Thinkable &amp; Co</strong>), including all source code, compiled bundles, UI designs, multilingual phonetic matching rules, voice orchestration workflows, database schemas, and brand marks, is the exclusive proprietary intellectual property of Thinkable &amp; Co and Team Sakhi Speaks. All rights not expressly granted in writing are strictly reserved.
            </p>
          </section>

          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-900">
              2. Strict Prohibition on Copying, Modification &amp; Reverse Engineering
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-600">
              <li>
                <strong>No Unauthorized Copying or Cloning:</strong> You may not copy, fork, redistribute, resell, sublicense, mirror, or install this software for third parties without express written permission from Thinkable &amp; Co / Team Sakhi Speaks.
              </li>
              <li>
                <strong>No Reverse Engineering or Extraction:</strong> Decompiling, disassembling, scraping API endpoints/prompts, inspecting system architecture to build a competing product, or creating derivative software works is strictly prohibited.
              </li>
              <li>
                <strong>No Tampering or Access Bypass:</strong> Attempting to bypass RBAC role gates, Owner/Staff PIN controls, Jury Sandbox restrictions, or removing copyright/attribution notices is strictly forbidden.
              </li>
            </ul>
          </section>

          <section className="rounded-xl border border-red-200 bg-red-50/60 p-4">
            <div className="flex items-start gap-2">
              <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#DC2626]">
                  3. Legal Enforcement &amp; Criminal / Civil Liability
                </h3>
                <p className="mt-1 text-xs text-slate-700">
                  Unauthorized copying, redistribution, reverse engineering, modification, or commercial use without prior written consent constitutes serious intellectual property infringement and computer tampering, subject to civil injunctions, statutory damages, and criminal prosecution under applicable laws including the <strong>Indian Copyright Act, 1957 (Sections 51, 63, and 63B)</strong> and the <strong>Information Technology Act, 2000 (Sections 43 and 66)</strong>.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-900">
              4. Merchant Data Ownership &amp; Authorized Use
            </h3>
            <p className="mt-1.5 text-xs text-slate-600">
              Authorized shop owners retain full ownership of their store ledger, stock, sales, and customer credit records stored in their own Firebase workspace or connected Google Sheets. Access granted during live demos or jury review is strictly limited to product evaluation.
            </p>
          </section>

          {acceptedAtIso && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />
              <span>
                Accepted on {new Date(acceptedAtIso).toLocaleString('en-IN')} ({TERMS_POLICY_VERSION})
              </span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-white px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-[#E5E7EB] px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          {onAccept && (
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="min-h-[40px] rounded-xl bg-[#F97316] px-4 text-xs font-bold text-white hover:bg-orange-600"
            >
              I Accept &amp; Bind to IP Policy
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
