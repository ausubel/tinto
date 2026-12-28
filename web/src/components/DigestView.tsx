import { useEffect, useState } from 'react';
import { ArrowRight, AlertTriangle, Flame } from 'lucide-react';
import { getDigest } from '@/lib/api';
import { relativeDate } from '@/lib/format';
import { PayloadIndicator, StatusIcon, TypeBadge } from './noteBits';
import { OpenQuestionsCallout } from './noteBits';
import { EmptyState } from './EmptyState';
import type { Digest, Note, NoteType } from '@/lib/types';

const DAY_OPTIONS = [7, 30];

export function DigestView({
  days,
  onDaysChange,
  onSelectNote,
  onEntityClick,
}: {
  days: number;
  onDaysChange: (d: number) => void;
  onSelectNote: (id: number) => void;
  onEntityClick: (entity: string) => void;
}) {
  const [digest, setDigest] = useState<Digest | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getDigest(days)
      .then((d) => {
        if (!cancelled) setDigest(d);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  if (error) return <div className="p-6 text-sm text-red-500">No se pudo cargar el digest.</div>;
  if (!digest)
    return (
      <div className="flex items-center justify-center p-12 text-sm text-ink-400">Cargando…</div>
    );

  const maxType = Math.max(1, ...Object.values(digest.by_type));

  return (
    <div className="h-full overflow-y-auto">
      <div className="border-b border-ink-200 dark:border-ink-800 px-5 py-4 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink-900 dark:text-ink-50">Digest</h2>
          <p className="mt-0.5 text-xs text-ink-400 dark:text-ink-500">
            Actividad de los últimos {days} días
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-md border border-ink-200 dark:border-ink-700 p-0.5">
          {DAY_OPTIONS.map((d) => (
            <button
              key={d}
              onClick={() => onDaysChange(d)}
              className={`rounded px-2.5 py-1 font-mono text-[11px] transition-colors ${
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

      <div className="space-y-5 p-5">
        {/* summary cards */}
        <div className="grid grid-cols-3 gap-3">
          <Card label="Notas" value={digest.total} />
          <Card
            label="Incidentes"
            value={digest.incidents}
            icon={<Flame size={14} className="text-red-500" />}
            accent={digest.incidents > 0 ? 'text-red-600 dark:text-red-400' : undefined}
          />
          <Card
            label="Preguntas abiertas"
            value={digest.notes_with_open_questions.length}
            icon={<AlertTriangle size={14} className="text-amber-500" />}
            accent="text-amber-600 dark:text-amber-400"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* by type bar chart */}
          <section className="panel rounded-lg p-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">
              Por tipo
            </h3>
            <div className="mt-3 space-y-2">
              {Object.entries(digest.by_type).map(([type, count]) => (
                <TypeBar key={type} type={type as NoteType} count={count} max={maxType} />
              ))}
            </div>
          </section>

          {/* by status */}
          <section className="panel rounded-lg p-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">
              Por estado
            </h3>
            <div className="mt-3 space-y-2">
              {Object.entries(digest.by_status).map(([status, count]) => (
                <div key={status} className="flex items-center justify-between rounded-md bg-ink-100/60 dark:bg-ink-850/60 px-3 py-2">
                  <span className="text-xs text-ink-600 dark:text-ink-300">
                    {{ inbox: '📥 Bandeja', pinned: '📌 Fijadas', archived: '🗄️ Archivadas' }[status] ?? status}
                  </span>
                  <span className="font-mono text-sm font-semibold text-ink-800 dark:text-ink-100">{count}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* open questions — prominent */}
        <section>
          <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
            <AlertTriangle size={13} /> Preguntas abiertas · necesitan atención
          </h3>
          {digest.notes_with_open_questions.length === 0 ? (
            <div className="panel rounded-lg px-4 py-6 text-center text-xs text-ink-400">
              Nada pendiente. Buen trabajo.
            </div>
          ) : (
            <div className="space-y-2">
              {digest.notes_with_open_questions.map((n) => (
                <div key={n.id} className="rounded-lg border border-amber-500/40 bg-amber-500/[0.07] p-3">
                  <button
                    onClick={() => onSelectNote(n.id)}
                    className="group flex w-full items-center gap-2 text-left"
                  >
                    <span className="truncate text-sm font-medium text-ink-800 dark:text-ink-100 group-hover:text-tinto-600 dark:group-hover:text-tinto-400">
                      {n.title}
                    </span>
                    <ArrowRight size={13} className="ml-auto shrink-0 text-ink-400" />
                  </button>
                  <div className="mt-2">
                    <OpenQuestionsCallout questions={n.open_questions} />
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-ink-400 dark:text-ink-500">
                    <span className="font-mono">{n.entity || 'sin entidad'}</span>
                    <span>·</span>
                    <span>{relativeDate(n.updated_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* recent activity */}
        <section>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">
            Actividad reciente
          </h3>
          {digest.recent.length === 0 ? (
            <EmptyState title="Sin actividad" hint="No hay notas en este período." />
          ) : (
            <ul className="panel divide-y divide-ink-100 dark:divide-ink-800/70 rounded-lg">
              {digest.recent.map((n) => (
                <RecentRow key={n.id} note={n} onSelect={onSelectNote} onEntityClick={onEntityClick} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Card({ label, value, icon, accent }: { label: string; value: number; icon?: React.ReactNode; accent?: string }) {
  return (
    <div className="panel rounded-lg p-4">
      <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-ink-400 dark:text-ink-500">
        {icon}
        {label}
      </div>
      <div className={`mt-1 font-mono text-2xl font-semibold ${accent ?? 'text-ink-900 dark:text-ink-50'}`}>
        {value}
      </div>
    </div>
  );
}

function TypeBar({ type, count, max }: { type: NoteType; count: number; max: number }) {
  const pct = (count / max) * 100;
  return (
    <div className="flex items-center gap-3">
      <div className="w-20 shrink-0">
        <TypeBadge type={type} small />
      </div>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800">
        <div
          className="h-full rounded-full bg-tinto-500/80 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-6 text-right font-mono text-xs text-ink-500 dark:text-ink-400">{count}</span>
    </div>
  );
}

function RecentRow({
  note,
  onSelect,
  onEntityClick,
}: {
  note: Note;
  onSelect: (id: number) => void;
  onEntityClick: (entity: string) => void;
}) {
  return (
    <li>
      <button
        onClick={() => onSelect(note.id)}
        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-ink-100/70 dark:hover:bg-ink-850/70"
      >
        <StatusIcon status={note.status} />
        <span className="min-w-0 flex-1 truncate text-sm text-ink-700 dark:text-ink-200">{note.title}</span>
        <TypeBadge type={note.type} small />
        {note.entity && (
          <span className="hidden sm:block">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEntityClick(note.entity);
              }}
              className="font-mono text-[10px] text-tinto-600 dark:text-tinto-400 hover:underline"
            >
              {note.entity}
            </button>
          </span>
        )}
        <PayloadIndicator note={note} />
        <span className="shrink-0 text-[10px] text-ink-400 dark:text-ink-600">{relativeDate(note.updated_at)}</span>
      </button>
    </li>
  );
}
