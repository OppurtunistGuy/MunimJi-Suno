import React from 'react';
import { Globe, Check, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { LANGUAGE_META, type AppLang } from '../shared/toolsContract';
import { UI_COPY } from '../lib/i18n';

interface LanguagePickerModalProps {
  open: boolean;
  currentLang: AppLang;
  isFirstLaunch: boolean;
  onSelectLanguage: (lang: AppLang) => void;
  onClose: () => void;
}

export const LanguagePickerModal: React.FC<LanguagePickerModalProps> = ({
  open,
  currentLang,
  isFirstLaunch,
  onSelectLanguage,
  onClose,
}) => {
  const copy = UI_COPY[currentLang].languagePicker;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-modal="true"
            aria-label={copy.title}
            className="w-full max-w-lg rounded-2xl bg-[#FAF9F6] border border-[#E5E7EB] shadow-2xl p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#F97316] flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 leading-snug">{copy.title}</h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{copy.subtitle}</p>
                </div>
              </div>
              {!isFirstLaunch && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={copy.closeBtn}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50/80 px-3 py-2 text-xs leading-relaxed text-slate-700">
              <span className="font-bold text-[#F97316]">Output Language:</span>{' '}
              {isFirstLaunch
                ? copy.firstLaunchNote
                : 'Ask by voice or text in any Indian language — Munim Ji always answers & speaks in the output language you pick below.'}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              {LANGUAGE_META.map((meta) => {
                const isSelected = meta.code === currentLang;
                const subLabel =
                  meta.code === 'en'
                    ? 'Optional · English'
                    : `${meta.regionHint} · ${meta.englishName}`;
                return (
                  <button
                    key={meta.code}
                    type="button"
                    onClick={() => onSelectLanguage(meta.code)}
                    className={`min-h-[72px] rounded-xl border p-3.5 text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-orange-50 border-[#F97316] ring-2 ring-[#F97316]/30 shadow-xs'
                        : 'bg-white border-[#E5E7EB] hover:border-orange-300 hover:bg-orange-50/30'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-lg font-bold text-slate-900 leading-snug">
                        {meta.nativeName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {subLabel}
                      </div>
                    </div>
                    {isSelected && (
                      <span className="w-6 h-6 rounded-full bg-[#F97316] text-white flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {!isFirstLaunch && (
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  {copy.closeBtn}
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
