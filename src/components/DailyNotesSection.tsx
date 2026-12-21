import { useMemo, useState } from 'react';
import { Calendar, NotebookPen, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { DailyNote, NoteMood } from '../types/journal';

interface DailyNotesSectionProps {
  notes: DailyNote[];
  onOpenAddNote: () => void;
  onEditNote: (note: DailyNote) => void;
  onRequestDeleteNote: (note: DailyNote) => void;
}

function getMoodTextClass(mood: NoteMood): string {
  switch (mood) {
    case 'Disiplin':
    case 'Percaya Diri':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Tenang':
      return 'text-teal-700 dark:text-teal-400';
    case 'Ragu':
      return 'text-amber-700 dark:text-amber-400';
    case 'Emosi':
      return 'text-rose-700 dark:text-rose-400';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

export function DailyNotesSection({
  notes,
  onOpenAddNote,
  onEditNote,
  onRequestDeleteNote,
}: DailyNotesSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDate, setFilterDate] = useState('');

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((note) => {
      if (filterDate && note.dateKey !== filterDate) return false;
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q) ||
        note.mood.toLowerCase().includes(q) ||
        note.dateLabel.toLowerCase().includes(q)
      );
    });
  }, [notes, searchQuery, filterDate]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, { dateLabel: string; items: DailyNote[] }>();
    for (const note of filteredNotes) {
      const existing = map.get(note.dateKey);
      if (existing) {
        existing.items.push(note);
      } else {
        map.set(note.dateKey, { dateLabel: note.dateLabel, items: [note] });
      }
    }
    return Array.from(map.entries());
  }, [filteredNotes]);

  return (
    <section aria-label="Catatan harian bebas" className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-6 space-y-4 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
              <NotebookPen className="w-5 h-5" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Catatan Harian
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tulis bebas apa saja setiap hari — rencana market, evaluasi disiplin, suasana hati, atau pelajaran baru. Catatan ini juga ikut dianalisa oleh AI Analis.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenAddNote}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Tulis Catatan
          </button>
        </div>

        {notes.length > 0 && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="relative flex-1">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul, isi catatan, atau suasana..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Calendar
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  aria-label="Filter catatan berdasarkan tanggal"
                  className="pl-8 pr-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                />
              </div>

              {(searchQuery || filterDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterDate('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Empty state */}
      {notes.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center mx-auto">
            <NotebookPen className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Belum ada catatan harian
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Mulai tulis catatan bebas hari ini — baik soal trading, target, emosi, maupun refleksi harianmu.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddNote}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Tulis Catatan Pertama
          </button>
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Tidak ada catatan yang cocok dengan pencarian atau tanggal tersebut.
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDate.map(([dateKey, group]) => (
            <div key={dateKey} className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400 px-1">
                <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                <span>{group.dateLabel}</span>
                <span className="font-mono font-normal text-slate-400">
                  ({group.items.length} catatan)
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {group.items.map((note) => (
                  <article
                    key={note.id}
                    className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-3 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                          {note.title}
                        </h3>
                        <div className={`text-[11px] font-semibold ${getMoodTextClass(note.mood)}`}>
                          Kondisi: {note.mood}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditNote(note)}
                          aria-label={`Edit catatan ${note.title}`}
                          title="Edit catatan"
                          className="p-1.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 rounded-lg transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteNote(note)}
                          aria-label={`Hapus catatan ${note.title}`}
                          title="Hapus catatan"
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                      {note.content}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
