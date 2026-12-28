import { useEffect, useState } from 'react';
import { Clock, Paperclip, Tag as TagIcon } from 'lucide-react';
import {
  EntityChip,
  OpenQuestionsCallout,
  PayloadIndicator,
  StatusIcon,
  TagList,
  TypeBadge,
} from './noteBits';
import { PayloadViewer } from './PayloadViewer';
import { getNote } from '@/lib/api';
import { formatDate, parseTags, relativeDate } from '@/lib/format';
import type { Note } from '@/lib/types';

// Minimal markdown renderer (headings, bold, italics, inline code, code
// blocks, lists, links, blockquotes). Not a full parser — enough for notes.
function renderMarkdown(src: string): React.ReactNode[] {
  const blocks: React.ReactNode[] = [];
  const lines = src.split('\n');
  let i = 0;
  let key = 0;

  const inline = (text: string): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
    let last = 0;
    let m: RegExpExecArray | null;
    let k = 0;
    while ((m = re.exec(text))) {
      if (m.index > last) parts.push(text.slice(last, m.index));
      const tok = m[0];
      if (tok.startsWith('`')) {
        parts.push(<code key={k++}>{tok.slice(1, -1)}</code>);
      } else if (tok.startsWith('**')) {
        parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
      } else if (tok.startsWith('[')) {
        const mm = tok.match(/\[([^\]]+)\]\(([^)]+)\)/);
        parts.push(
          <a key={k++} href={mm?.[2]} target="_blank" rel="noreferrer">
            {mm?.[1]}
          </a>
        );
      } else {
        parts.push(<em key={k++}>{tok.slice(1, -1)}</em>);
      }
      last = m.index + tok.length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  };

  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        body.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre key={key++}>
          <code>{body.join('\n')}</code>
        </pre>
      );
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.*)/);
    if (h) {
      const Tag = (['h1', 'h2', 'h3'] as const)[h[1].length - 1];
      blocks.push(<Tag key={key++}>{inline(h[2])}</Tag>);
      i++;
      continue;
    }
    if (line.startsWith('> ')) {
      blocks.push(<blockquote key={key++}>{inline(line.slice(2))}</blockquote>);
      i++;
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={key++}>
          {items.map((it, j) => (
            <li key={j}>{inline(it)}</li>
          ))}
        </ul>
      );
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={key++}>
          {items.map((it, j) => (
            <li key={j}>{inline(it)}</li>
          ))}
        </ol>
      );
      continue;
    }
    if (line.trim() === '') {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,3}\s|```|[-*]\s|\d+\.\s|>\s)/.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(<p key={key++}>{inline(para.join(' '))}</p>);
  }
  return blocks;
}

export function NoteDetail({
  noteId,
  onEntityClick,
  onTagClick,
}: {
  noteId: number;
  onEntityClick: (entity: string) => void;
  onTagClick: (tag: string) => void;
}) {
  const [note, setNote] = useState<Note | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setNote(null);
    setError(null);
    getNote(noteId)
      .then((n) => {
        if (!cancelled) setNote(n);
      })
      .catch(() => {
        if (!cancelled) setError('No se pudo cargar la nota.');
      });
    return () => {
      cancelled = true;
    };
  }, [noteId]);

  if (error) return <div className="p-6 text-sm text-red-500">{error}</div>;
  if (!note)
    return (
      <div className="flex items-center justify-center p-12 text-sm text-ink-400">
        Cargando…
      </div>
    );

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-ink-200 dark:border-ink-800 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusIcon status={note.status} />
          <TypeBadge type={note.type} />
          <PayloadIndicator note={note} />
          <span className="ml-auto font-mono text-[10px] text-ink-400 dark:text-ink-600">#{note.id}</span>
        </div>
        <h2 className="mt-2 text-lg font-semibold leading-tight text-ink-900 dark:text-ink-50">
          {note.title}
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {note.entity && <EntityChip entity={note.entity} onClick={() => onEntityClick(note.entity)} />}
          <TagList tags={parseTags(note.tags)} onTagClick={onTagClick} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-400 dark:text-ink-500">
          <span className="inline-flex items-center gap-1">
            <Clock size={11} /> creada {relativeDate(note.created_at)}
          </span>
          <span>act. {relativeDate(note.updated_at)}</span>
          <span className="font-mono">{formatDate(note.created_at)}</span>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {note.open_questions.trim() && <OpenQuestionsCallout questions={note.open_questions} />}
        <div className="md text-sm">{renderMarkdown(note.content)}</div>
        {note.has_payload && (
          <div className="pt-2">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">
              <Paperclip size={12} className="rotate-45" /> Payload adjunto
            </div>
            <PayloadViewer note={note} />
          </div>
        )}
      </div>
    </div>
  );
}
