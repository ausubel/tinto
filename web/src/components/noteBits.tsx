import { Paperclip } from 'lucide-react';
import { STATUS_META, TYPE_META, parseEntity, parseTags } from '@/lib/format';
import type { Note } from '@/lib/types';

export function TypeBadge({ type, small = false }: { type: Note['type']; small?: boolean }) {
  const meta = TYPE_META[type];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded border font-medium ${meta.cls} ${
        small ? 'px-1.5 py-0 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function StatusIcon({ status }: { status: Note['status'] }) {
  return (
    <span title={STATUS_META[status].label} className="shrink-0 text-sm leading-none">
      {STATUS_META[status].icon}
    </span>
  );
}

export function EntityChip({
  entity,
  onClick,
  small = false,
}: {
  entity: string;
  onClick?: () => void;
  small?: boolean;
}) {
  const parsed = parseEntity(entity);
  if (!parsed) return null;
  const icon = parsed.kind === 'person' ? '◦' : '▤';
  const Comp = onClick ? 'button' : 'span';
  return (
    <Comp
      onClick={onClick}
      title={onClick ? `Ver contexto de ${entity}` : undefined}
      className={`inline-flex shrink-0 items-center gap-1 rounded border border-tinto-500/30 bg-tinto-500/10 font-mono text-tinto-700 dark:text-tinto-300 hover:border-tinto-500/60 hover:bg-tinto-500/20 transition-colors ${
        small ? 'px-1.5 py-0 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${onClick ? 'cursor-pointer' : ''}`}
    >
      <span className="opacity-60">{icon}</span>
      {entity}
    </Comp>
  );
}

export function TagChip({ tag, onClick }: { tag: string; onClick?: () => void }) {
  const Comp = onClick ? 'button' : 'span';
  return (
    <Comp
      onClick={onClick}
      className={`inline-flex shrink-0 items-center rounded bg-ink-500/10 font-mono text-[11px] text-ink-500 dark:text-ink-400 hover:bg-ink-500/20 hover:text-ink-700 dark:hover:text-ink-200 transition-colors px-1.5 py-0.5 ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      #{tag}
    </Comp>
  );
}

export function TagList({
  tags,
  onTagClick,
}: {
  tags: string[];
  onTagClick?: (tag: string) => void;
}) {
  return (
    <>
      {tags.map((t) => (
        <TagChip key={t} tag={t} onClick={onTagClick ? () => onTagClick(t) : undefined} />
      ))}
    </>
  );
}

export function PayloadIndicator({ note }: { note: Note }) {
  if (!note.has_payload) return null;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-ink-400 dark:text-ink-500"
      title={`Payload: ${note.payload_kind} (${note.payload_lang})`}
    >
      <Paperclip size={11} className="rotate-45" />
      {note.payload_kind}
    </span>
  );
}

export function OpenQuestionsCallout({ questions }: { questions: string }) {
  if (!questions.trim()) return null;
  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 dark:bg-amber-500/[0.08] p-3">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
        <span aria-hidden>⚠️</span> Preguntas abiertas
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-sm text-amber-900 dark:text-amber-200/90 leading-relaxed">
        {questions}
      </p>
    </div>
  );
}
