import { useMemo, useState } from 'react';
import { BookOpen, Sparkles, X } from 'lucide-react';
import type { BabyMoodId, MoodAccent, MoodFamily } from '../types/hud';
import {
  ALL_MOOD_IDS,
  MOOD_CATALOG,
  MOOD_FAMILIES,
  MOOD_FAMILY_ORDER,
  type MoodCatalogEntry,
} from '../lib/moodCatalog';

interface MoodCatalogModalProps {
  open: boolean;
  onClose: () => void;
  unlockedMoodIds: BabyMoodId[];
  activeMoodId?: BabyMoodId | null;
}

const ACCENT_PILL: Record<MoodAccent, string> = {
  emerald: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  cyan: 'bg-teal-400/20 text-teal-200 border-teal-300/40',
  sky: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  indigo: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40',
  amber: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  rose: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
  violet: 'bg-violet-500/20 text-violet-200 border-violet-400/40',
  slate: 'bg-slate-500/20 text-slate-200 border-slate-400/35',
};

const ACCENT_BORDER: Record<MoodAccent, string> = {
  emerald: 'border-emerald-400/40',
  cyan: 'border-teal-300/40',
  sky: 'border-sky-400/40',
  indigo: 'border-indigo-400/40',
  amber: 'border-amber-400/45',
  rose: 'border-rose-400/45',
  violet: 'border-violet-400/45',
  slate: 'border-slate-400/30',
};

export function MoodCatalogModal({
  open,
  onClose,
  unlockedMoodIds,
  activeMoodId = null,
}: MoodCatalogModalProps) {
  const [selectedFamily, setSelectedFamily] = useState<MoodFamily | 'all'>('all');

  const unlockedSet = useMemo(() => new Set(unlockedMoodIds), [unlockedMoodIds]);

  const familyGroups = useMemo(() => {
    const familiesToShow =
      selectedFamily === 'all' ? MOOD_FAMILY_ORDER : [selectedFamily];
    return familiesToShow.map((famId) => {
      const entries: MoodCatalogEntry[] = [];
      for (const id of ALL_MOOD_IDS) {
        if (MOOD_CATALOG[id].family === famId) {
          entries.push(MOOD_CATALOG[id]);
        }
      }
      const unlockedInFamily = entries.filter((e) => unlockedSet.has(e.id)).length;
      return {
        meta: MOOD_FAMILIES[famId],
        entries,
        unlockedInFamily,
      };
    });
  }, [selectedFamily, unlockedSet]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-panel flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border-white/20 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="h-4 w-4 shrink-0 text-teal-300" />
            <h2 className="truncate text-sm font-bold text-white">
              嵐嵐 {ALL_MOOD_IDS.length} 心情圖鑑
            </h2>
            <span className="shrink-0 rounded-full border border-teal-300/40 bg-teal-400/15 px-2 py-0.5 font-mono-hud text-[10px] font-bold text-teal-200">
              已解鎖 {unlockedSet.size}/{ALL_MOOD_IDS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉心情圖鑑"
            className="glass-panel flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-300 active:scale-95 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable family filter bar */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2.5 [scrollbar-width:none]">
          <button
            type="button"
            onClick={() => setSelectedFamily('all')}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
              selectedFamily === 'all'
                ? 'border-teal-300/60 bg-teal-300/20 text-teal-100'
                : 'border-white/10 bg-white/5 text-slate-300'
            }`}
          >
            全部 {ALL_MOOD_IDS.length}
          </button>
          {MOOD_FAMILY_ORDER.map((famId) => {
            const fam = MOOD_FAMILIES[famId];
            const famEntries = ALL_MOOD_IDS.filter((id) => MOOD_CATALOG[id].family === famId);
            const famUnlocked = famEntries.filter((id) => unlockedSet.has(id)).length;
            const isSelected = selectedFamily === famId;
            return (
              <button
                key={famId}
                type="button"
                onClick={() => setSelectedFamily(famId)}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  isSelected
                    ? ACCENT_PILL[fam.accent]
                    : 'border-white/10 bg-white/5 text-slate-300'
                }`}
              >
                {fam.emoji} {fam.labelZh}{' '}
                <span className="font-mono-hud text-[9.5px] opacity-80">
                  {famUnlocked}/{famEntries.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Scrollable catalog body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-3.5 py-3">
          {familyGroups.map(({ meta, entries, unlockedInFamily }) => (
            <section key={meta.id} className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm leading-none" aria-hidden="true">
                    {meta.emoji}
                  </span>
                  <h3 className="text-xs font-bold text-white">{meta.labelZh}</h3>
                </div>
                <span className="font-mono-hud text-[10px] text-slate-400">
                  {unlockedInFamily}/{entries.length}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {entries.map((entry) => {
                  const isActive = activeMoodId === entry.id;
                  const isUnlocked = unlockedSet.has(entry.id);
                  return (
                    <div
                      key={entry.id}
                      className={`rounded-2xl border p-2.5 transition ${
                        isActive
                          ? `bg-white/10 ${ACCENT_BORDER[entry.accent]} ring-1 ring-teal-300/40`
                          : isUnlocked
                            ? `bg-white/[0.06] ${ACCENT_BORDER[entry.accent]}`
                            : 'border-white/10 bg-white/[0.025]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="text-base leading-none" aria-hidden="true">
                            {entry.emoji}
                          </span>
                          <span className="truncate text-xs font-bold text-white">
                            {entry.labelZh}
                          </span>
                          <span className="truncate font-mono-hud text-[9px] text-slate-400">
                            {entry.labelEn}
                          </span>
                        </div>
                        {isActive ? (
                          <span className="shrink-0 rounded-full border border-teal-300/50 bg-teal-300/25 px-2 py-0.5 text-[9.5px] font-bold text-teal-100">
                            分析中
                          </span>
                        ) : isUnlocked ? (
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] font-semibold ${
                              ACCENT_PILL[entry.accent]
                            }`}
                          >
                            已解鎖
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9.5px] text-slate-400">
                            未遇到
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[10.5px] text-slate-300/90">
                        線索：{entry.triggerHintZh}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-slate-400">
                        「{entry.earlyLines[0]}」
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-1.5 border-t border-white/10 bg-black/30 px-4 py-2.5 text-[10px] text-slate-400">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-300" />
          <span>
            100% 本機以 52 個微表情係數＋頭部歪斜角＋時間動態即時推論，解鎖進度僅記於本次開啟。
          </span>
        </div>
      </div>
    </div>
  );
}
