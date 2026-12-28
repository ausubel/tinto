import { useCallback, useEffect, useMemo, useState } from 'react';
import { Filter, Tag as TagIcon, X } from 'lucide-react';
import { listNotes } from '@/lib/api';
import { useClickOutside, useDebouncedValue } from '@/lib/hooks';
import { STATUS_META, TYPE_META, parseTags, relativeDate } from '@/lib/format';
import { EntityChip, OpenQuestionsCallout, PayloadIndicator, StatusIcon, TagList, TypeBadge } from './noteBits';
import { EmptyState } from './EmptyState';
import type { Note, NoteFilters, NoteStatus, NoteType } from '@/lib/types';

const STATUS_TABS: { key: NoteStatus | 'all'; label: string; icon: string }[] = [
  { key: 'inbox', label: 'Bandeja', icon: STATUS_META.inbox.icon },
  { key: 'pinned', label: 'Fijadas', icon: STATUS_META.pinned.icon },
  { key: 'archived', label: 'Archivadas', icon: STATUS_META.archived.icon },
  { key: 'all', label: 'Todas', icon: '◎' },
];

const TYPE_OPTIONS: { key: NoteType | 'all'; label: string }[] = [
  { key: 'all', label: 'Todos los tipos' },
  { key: 'incident', label: TYPE_META.incident.label },
  { key: '1on1', label: '1:1' },
  { key: 'meeting', label: TYPE_META.meeting.label },
  { key: 'snippet', label: TYPE_META.snippet.label },
  { key: 'note', label: TYPE_META.note.label },
];

export function NotesList({
  filters,
  onFiltersChange,
  selectedId,
  onSelectNote,
  onEntityClick,
  onTagClick,
  refreshKey,
}: {
  filters: NoteFilters & { status: string; type: string };
  onFiltersChange: (f: NoteFilters & { status: string; type: string }) => void;
  selectedId: number | null;
  onSelectNote: (id: number) => void;
  onEntityClick: (entity: string) => void;
  onTagClick: (tag: string) => void;
  refreshKey: number;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const debouncedQuery = useDebouncedValue(filters.query ?? '', 250);
  const [typeOpen, setTypeOpen] = useState(false);
  const typeRef = useClickOutside<HTMLDivElement>(() => setTypeOpen(false));

  const fetchNotes = useCallback(() => {
    setLoading(true);
    listNotes({ ...filters, query: debouncedQuery })
      .then(setNotes)
      .finally(() => setLoading(false));
  }, [filters, debouncedQuery]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes, refreshKey]);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    notes.forEach((n) => parseTags(n.tags).forEach((t) => s.add(t)));
    return [...s].sort();
  }, [notes]);

  const entities = useMemo(() => [...new Set(notes.map((n) => n.entity).filter(Boolean))], [notes]);

  const set = (patch: Partial<NoteFilters & { status: string; type: string }>) =>
    onFiltersChange({ ...filters, ...patch });

  const hasActiveFilters =
    (filters.entity ?? '') !== '' || (filters.tag ?? '') !== '' || filters.type !== 'all';

  return (
    <div className="flex h-full flex-col">
      {/* search */}
      <div className="border-b border-ink-200 dark:border-ink-800 px-4 pt-4 pb-3">
        <div className="relative">
          <SearchIcon />
          <input
            value={filters.query ?? ''}
            onChange={(e) => set({ query: e.target.value })}
            placeholder="Buscar…"
            className="input-base pl-9"
            autoFocus
          />
          {filters.query && (
            <button
              onClick={() => set({ query: '' })}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-400 hover:text-ink-600 dark:hover:text-ink-200"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* status tabs */}
        <div className="mt-3 flex gap-1">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => set({ status: t.key })}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                filters.status === t.key
                  ? 'bg-tinto-500/15 text-tinto-700 dark:text-tinto-300 ring-1 ring-tinto-500/40'
                  : 'text-ink-500 dark:text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800'
              }`}
            >
              <span className="mr-1">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>

        {/* type dropdown + active filter chips */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative" ref={typeRef}>
            <button
              onClick={() => setTypeOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                filters.type !== 'all'
                  ? 'border-tinto-500/50 bg-tinto-500/10 text-tinto-700 dark:text-tinto-300'
                  : 'border-ink-200 dark:border-ink-700 text-ink-500 dark:text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800'
              }`}
            >
              <Filter size={12} />
              {TYPE_OPTIONS.find((o) => o.key === filters.type)?.label ?? 'Tipo'}
            </button>
            {typeOpen && (
              <div className="absolute left-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-md border border-ink-200 bg-white shadow-lg dark:border-ink-700 dark:bg-ink-850">
                {TYPE_OPTIONS.map((o) => (
                  <button
                    key={o.key}
                    onClick={() => {
                      set({ type: o.key });
                      setTypeOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-ink-100 dark:hover:bg-ink-800 ${
                      filters.type === o.key ? 'text-tinto-600 dark:text-tinto-400' : 'text-ink-600 dark:text-ink-300'
                    }`}
                  >
                    {o.key !== 'all' && <span className={`h-1.5 w-1.5 rounded-full ${TYPE_META[o.key].dot}`} />}
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filters.entity && (
            <ActiveChip label={filters.entity} onClear={() => set({ entity: '' })} mono />
          )}
          {filters.tag && <ActiveChip label={`#${filters.tag}`} onClear={() => set({ tag: '' })} mono />}
          {hasActiveFilters && (
            <button
              onClick={() => onFiltersChange({ ...filters, entity: '', tag: '', type: 'all' })}
              className="text-[11px] text-ink-400 underline underline-offset-2 hover:text-ink-600 dark:hover:text-ink-200"
            >
              limpiar
            </button>
          )}
        </div>
      </div>

      {/* list */}
      <div className="flex-1 overflow-y-auto">
        {loading && notes.length === 0 ? (
          <div className="space-y-2 p-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-md bg-ink-100 dark:bg-ink-850" />
            ))}
          </div>
        ) : notes.length === 0 ? (
          <EmptyState
            title="Nada por aquí"
            hint="Prueba con otra búsqueda o quita algún filtro."
            suggestions={['fts', 'entity:pagos-api', '#deploy', 'WAL', 'sofia']}
            onSuggestion={(s) => set({ query: s.replace(/^entity:/, '').replace(/^#/, '') })}
          />
        ) : (
          <ul className="divide-y divide-ink-100 dark:divide-ink-800/70">
            {notes.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => onSelectNote(n.id)}
                  className={`w-full px-4 py-3 text-left transition-colors hover:bg-ink-100/70 dark:hover:bg-ink-850/70 ${
                    selectedId === n.id ? 'bg-tinto-500/[0.07] border-l-2 border-l-tinto-500' : 'border-l-2 border-l-transparent'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="pt-0.5"><StatusIcon status={n.status} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-ink-800 dark:text-ink-100">
                          {n.title}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-ink-400 dark:text-ink-500">
                        {n.content.replace(/[`*#\[\]]/g, '').slice(0, 120)}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <TypeBadge type={n.type} small />
                        {n.entity && <EntityChip entity={n.entity} small onClick={() => onEntityClick(n.entity)} />}
                        <TagList tags={parseTags(n.tags)} onTagClick={onTagClick} />
                        <PayloadIndicator note={n} />
                        <span className="ml-auto shrink-0 text-[10px] text-ink-400 dark:text-ink-600">
                          {relativeDate(n.updated_at)}
                        </span>
                      </div>
                      {n.open_questions.trim() && (
                        <div className="mt-2 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-700 dark:text-amber-300">
                          ⚠️ {n.open_questions}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* footer: available filters context */}
      <div className="flex items-center gap-3 border-t border-ink-200 dark:border-ink-800 px-4 py-2 text-[10px] text-ink-400 dark:text-ink-600">
        <span className="inline-flex items-center gap-1">
          <TagIcon size={10} /> {allTags.length} tags
        </span>
        <span>{entities.length} entidades</span>
        <span className="ml-auto font-mono">{notes.length} notas</span>
      </div>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg
      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function ActiveChip({ label, onClear, mono = false }: { label: string; onClear: () => void; mono?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border border-tinto-500/50 bg-tinto-500/10 px-2 py-1 text-xs text-tinto-700 dark:text-tinto-300 ${mono ? 'font-mono' : ''}`}
    >
      {label}
      <button onClick={onClear} className="rounded p-0.5 hover:bg-tinto-500/20">
        <X size={11} />
      </button>
    </span>
  );
}
