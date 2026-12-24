import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, NotebookPen, X } from 'lucide-react';
import type { DailyNote, NoteMood } from '../types/journal';
import {
  BLUEPRINT_LIMITS,
  formatShortDateLabel,
  getLocalDateKey,
} from '../utils/tradingEngine';

const NOTE_MOODS: NoteMood[] = [
  'Disiplin',
  'Tenang',
  'Percaya Diri',
  'Netral',
  'Ragu',
  'Emosi',
];

interface AddNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingNote?: DailyNote | null;
  onCreateNote: (note: Omit<DailyNote, 'id' | 'createdAt'>) => Promise<void>;
  onUpdateNote: (noteId: string, note: Omit<DailyNote, 'id' | 'createdAt'>) => Promise<void>;
}

export function AddNoteModal({
  isOpen,
  onClose,
  editingNote = null,
  onCreateNote,
  onUpdateNote,
}: AddNoteModalProps) {
  const isEditMode = Boolean(editingNote);

  const [dateKey, setDateKey] = useState(() => getLocalDateKey());
  const [title, setTitle] = useState('');
  const [mood, setMood] = useState<NoteMood>('Netral');
  const [content, setContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const editingNoteRef = useRef(editingNote);
  editingNoteRef.current = editingNote;
  const editingNoteId = editingNote?.id ?? null;

  useEffect(() => {
    if (!isOpen) return;
    const currentNote = editingNoteRef.current;
    setFormError(null);
    if (currentNote) {
      setDateKey(currentNote.dateKey);
      setTitle(currentNote.title);
      setMood(currentNote.mood);
      setContent(currentNote.content);
    } else {
      setDateKey(getLocalDateKey());
      setTitle('');
      setMood('Netral');
      setContent('');
    }
  }, [isOpen, editingNoteId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = title.trim().slice(0, BLUEPRINT_LIMITS.NOTE_TITLE_MAX);
    const cleanContent = content.trim().slice(0, BLUEPRINT_LIMITS.DAILY_NOTE_CONTENT_MAX);

    if (!cleanTitle) {
      setFormError('Masukkan judul catatan terlebih dahulu.');
      return;
    }
    if (!cleanContent) {
      setFormError('Isi catatan tidak boleh kosong.');
      return;
    }

    const safeDate = BLUEPRINT_LIMITS.DATE_KEY_PATTERN.test(dateKey)
      ? dateKey
      : getLocalDateKey();

    setIsSaving(true);
    try {
      const payload: Omit<DailyNote, 'id' | 'createdAt'> = {
        dateKey: safeDate,
        dateLabel: formatShortDateLabel(safeDate),
        title: cleanTitle,
        content: cleanContent,
        mood,
      };
      if (isEditMode && editingNote) {
        await onUpdateNote(editingNote.id, payload);
      } else {
        await onCreateNote(payload);
      }
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan catatan.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-note-modal-title"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
              <NotebookPen className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="add-note-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {isEditMode ? 'Edit Catatan Harian' : 'Tulis Catatan Harian'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Catat evaluasi market, rencana trading, emosi, atau hal bebas lainnya
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Tutup dialog catatan"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="note-date-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Tanggal
              </label>
              <input
                id="note-date-input"
                type="date"
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="note-mood-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Suasana / Kondisi
              </label>
              <select
                id="note-mood-select"
                value={mood}
                onChange={(e) => setMood(e.target.value as NoteMood)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              >
                {NOTE_MOODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="note-title-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Judul Catatan
            </label>
            <input
              id="note-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.NOTE_TITLE_MAX}
              placeholder="Contoh: Rencana Sesi London, Evaluasi Emosi Hari Ini, Ide Baru..."
              required
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="note-content-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Isi Catatan
              </label>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {content.length}/{BLUEPRINT_LIMITS.DAILY_NOTE_CONTENT_MAX}
              </span>
            </div>
            <textarea
              id="note-content-input"
              rows={7}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.DAILY_NOTE_CONTENT_MAX}
              placeholder="Tulis bebas apa saja di sini... rencana entry, pelajaran dari loss, checklist disiplin, atau jurnal harian."
              required
              className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 resize-y leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Menyimpan...
                </>
              ) : isEditMode ? (
                'Simpan Perubahan'
              ) : (
                'Simpan Catatan'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
