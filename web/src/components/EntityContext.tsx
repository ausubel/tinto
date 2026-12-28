import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarRange } from 'lucide-react';
import { getEntityContext } from '@/lib/api';
import { orderNotes } from '@/lib/api';
import { relativeDate } from '@/lib/format';
import { EntityChip, OpenQuestionsCallout, PayloadIndicator, StatusIcon, TypeBadge } from './noteBits';
import { EmptyState } from './EmptyState';
import type { Note } from '@/lib/types';

const DAY_OPTIONS = [7, 30, 90];

export function EntityContext({
  entity,
  days,
  onDaysChange,
  onBack,
  onSelectNote,
}: {
  entity: string;
  days: number;
  onDaysChange: (d: number) => void;
  onBack: () => void;
  onSelectNote: (id: number) => void;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getEntityContext(entity, days)
      .then((n) => {
        if (!cancelled) setNotes(orderNotes(n));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entity, days]);

  const incidents = notes.filter((n) => n.type === 'incident');

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-ink-200 dark:border-ink-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <button onClick={onBack} className="btn-ghost !px-2 !py-1.5">
            <ArrowLeft size={14} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <EntityChip entity={entity} />
              <span className="text-xs text-ink-400 dark:text-ink-500">
                {notes.length} nota{notes.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1 rounded-md border border-ink-200 dark:border-ink-700 p-0.5">
            <CalendarRange size={12} className="ml-1.5 text-ink-400" />
            {DAY_OPTIONS.map((d) => (
              <button
                key={d}
                onClick={() => onDaysChange(d)}
                className={`rounded px-2 py-1 font-mono text-[11px] transition-colors ${
                  days === d
                    ? 'bg-tinto-500/15 text-tinto-700 dark:text-tinto-300'
                    : 'text-ink-400 hover:text-ink-600 dark:hover:text-ink-200'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
        {incidents.length > 0 && (
          <div className="mt-2 rounded border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-600 dark:text-red-400">
            ⚠️ {incidents.length} incidente{incidents.length === 1 ? '' : 's'} en el período
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="space-y-2 p-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-md bg-ink-100 dark:bg-ink-850" />
            ))}
          </div>
        ) : notes.length === 0 ? (
          <EmptyState
            title={`Sin notas para ${entity}`}
            hint="No hay actividad de esta entidad en el período seleccionado. Prueba ampliando el rango de días."
          />
        ) : (
          <ul className="divide-y divide-ink-100 dark:divide-ink-800/70">
            {notes.map((n) => {
              const isIncident = n.type === 'incident';
              return (
                <li key={n.id}>
                  <button
                    onClick={() => onSelectNote(n.id)}
                    className={`w-full px-4 py-3 text-left transition-colors hover:bg-ink-100/70 dark:hover:bg-ink-850/70 ${
                      isIncident ? 'bg-red-500/[0.05] border-l-2 border-l-red-500/60' : 'border-l-2 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="pt-0.5"><StatusIcon status={n.status} /></div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-ink-800 dark:text-ink-100">{n.title}</div>
                        <p className="mt-0.5 truncate text-xs text-ink-400 dark:text-ink-500">{n.content}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <TypeBadge type={n.type} small />
                          <PayloadIndicator note={n} />
                          <span className="ml-auto text-[10px] text-ink-400 dark:text-ink-600">
                            {relativeDate(n.updated_at)}
                          </span>
                        </div>
                        {n.open_questions.trim() && (
                          <div className="mt-2">
                            <OpenQuestionsCallout questions={n.open_questions} />
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
