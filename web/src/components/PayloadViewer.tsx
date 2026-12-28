import { useEffect, useState } from 'react';
import { Loader2, Paperclip, RefreshCw } from 'lucide-react';
import { getPayload } from '@/lib/api';
import { ApiError } from '@/lib/api';
import { formatBytes, formatDate } from '@/lib/format';
import type { Note, Payload } from '@/lib/types';

// Minimal token-based highlighter: strings, comments, keywords, numbers.
const KEYWORDS: Record<string, string[]> = {
  sql: ['SELECT','FROM','WHERE','INSERT','INTO','VALUES','UPDATE','SET','DELETE','CREATE','TRIGGER','IF','NOT','EXISTS','AFTER','ON','BEGIN','END','TABLE','INDEX','AND','OR','NULL','ORDER','BY','GROUP','JOIN','LEFT','INNER','AS','CASE','WHEN','THEN','ELSE','DROP','ALTER','VACUUM'],
  bash: ['if','then','else','fi','for','in','do','done','while','case','esac','function','return','export','echo','cd','sudo','systemctl','git','npm','curl','set','local'],
  json: [],
};

function tokenizeLine(line: string, lang: string): { text: string; cls: string }[] {
  const cls: Record<string, string> = {
    comment: 'text-ink-400 dark:text-ink-500 italic',
    string: 'text-emerald-600 dark:text-emerald-400',
    keyword: 'text-tinto-600 dark:text-tinto-400 font-medium',
    number: 'text-sky-700 dark:text-sky-400',
    plain: '',
  };
  const out: { text: string; cls: string }[] = [];
  const kws = KEYWORDS[lang] ?? [];
  let rest = line;
  let buf = '';
  const flush = () => {
    if (buf) {
      out.push({ text: buf, cls: cls.plain });
      buf = '';
    }
  };
  while (rest.length > 0) {
    let matched = false;
    // comments
    const cIdx = lang === 'sql' ? rest.search(/--|#/) : lang === 'bash' || lang === 'json' ? rest.search(/#/) : -1;
    if (cIdx === 0) {
      flush();
      out.push({ text: rest, cls: cls.comment });
      break;
    }
    // strings
    const strM = rest.match(/'[^']*'|"[^"]*"/);
    if (strM && strM.index != null && strM.index <= 2) {
      flush();
      out.push({ text: strM[0], cls: cls.string });
      rest = rest.slice(strM.index + strM[0].length);
      matched = true;
    }
    if (!matched) {
      const wordM = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);
      if (wordM) {
        if (kws.includes(wordM[0].toUpperCase()) || kws.includes(wordM[0])) {
          flush();
          out.push({ text: wordM[0], cls: cls.keyword });
        } else {
          buf += wordM[0];
        }
        rest = rest.slice(wordM[0].length);
        matched = true;
      }
    }
    if (!matched) {
      const numM = rest.match(/^\d+(\.\d+)?/);
      if (numM) {
        flush();
        out.push({ text: numM[0], cls: cls.number });
        rest = rest.slice(numM[0].length);
      } else {
        buf += rest[0];
        rest = rest.slice(1);
      }
    }
  }
  flush();
  return out;
}

function HighlightedBody({ body, language }: { body: string; language: string }) {
  const lang = language.toLowerCase();
  const highlightable = ['sql', 'bash', 'json', 'js', 'javascript', 'ts'].includes(lang);
  if (!highlightable) {
    return <pre className="font-mono text-xs leading-relaxed text-ink-200">{body}</pre>;
  }
  return (
    <pre className="font-mono text-xs leading-relaxed">
      {body.split('\n').map((line, i) => (
        <div key={i} className="flex">
          <span className="w-8 shrink-0 select-none text-right pr-3 text-ink-700">{i + 1}</span>
          <code className="whitespace-pre-wrap break-words text-ink-100">
            {tokenizeLine(line, lang === 'js' ? 'bash' : lang === 'ts' ? 'bash' : lang).map((tok, j) =>
              tok.cls ? (
                <span key={j} className={tok.cls}>{tok.text}</span>
              ) : (
                <span key={j}>{tok.text}</span>
              )
            )}
          </code>
        </div>
      ))}
    </pre>
  );
}

export function PayloadViewer({ note }: { note: Note }) {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPayload(null);
    setError(null);
    setLoading(false);
  }, [note.id]);

  if (!note.has_payload) return null;

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const p = await getPayload(note.id);
      setPayload(p);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? 'Sin payload disponible.' : 'No se pudo cargar el payload.');
    } finally {
      setLoading(false);
    }
  };

  if (error) {
    return (
      <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400">
        {error}
      </div>
    );
  }

  if (payload) {
    return (
      <div className="overflow-hidden rounded-md border border-ink-200 dark:border-ink-700">
        <div className="flex items-center justify-between gap-2 border-b border-ink-200 dark:border-ink-700 bg-ink-100/70 dark:bg-ink-850 px-3 py-1.5">
          <span className="font-mono text-[10px] uppercase tracking-wide text-ink-400 dark:text-ink-500">
            {payload.kind} · {payload.language}
          </span>
          <span className="font-mono text-[10px] text-ink-400 dark:text-ink-500">
            {formatBytes(payload.byte_size)} · {formatDate(payload.created_at)}
          </span>
        </div>
        <div className="overflow-x-auto bg-ink-900 p-3 dark:bg-ink-950">
          <HighlightedBody body={payload.body} language={payload.language} />
        </div>
      </div>
    );
  }

  return (
    <button
      onClick={load}
      disabled={loading}
      className="inline-flex items-center gap-2 rounded-md border border-dashed border-ink-300 dark:border-ink-600 px-3 py-2 text-sm text-ink-500 dark:text-ink-300 hover:border-tinto-500/60 hover:text-tinto-600 dark:hover:text-tinto-400 transition-colors disabled:opacity-60"
    >
      {loading ? (
        <Loader2 size={14} className="animate-spin" />
      ) : (
        <Paperclip size={14} className="rotate-45" />
      )}
      {loading ? 'Cargando payload…' : `Cargar payload (${note.payload_kind})`}
      {!loading && <RefreshCw size={0} className="hidden" />}
    </button>
  );
}
