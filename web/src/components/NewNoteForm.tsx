import { useState } from 'react';
import { ChevronDown, Loader2, Plus } from 'lucide-react';
import { createNote } from '@/lib/api';
import { knownEntities } from '@/lib/format';
import { TYPE_META } from '@/lib/format';
import type { NewNoteInput, NoteType, PayloadKind } from '@/lib/types';

const TYPE_KEYS: NoteType[] = ['note', 'incident', '1on1', 'meeting', 'snippet'];
const PAYLOAD_KINDS: PayloadKind[] = ['snippet_raw', 'transcript', 'output'];
const LANG_SUGGESTIONS = ['sql', 'bash', 'json', 'text', 'ts', 'python'];

export function NewNoteForm({
  onCreated,
  onCancel,
}: {
  onCreated: (id: number) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState<NoteType>('note');
  const [entity, setEntity] = useState('');
  const [tags, setTags] = useState('');
  const [openQuestions, setOpenQuestions] = useState('');
  const [payloadOpen, setPayloadOpen] = useState(false);
  const [payloadBody, setPayloadBody] = useState('');
  const [payloadKind, setPayloadKind] = useState<PayloadKind>('snippet_raw');
  const [payloadLang, setPayloadLang] = useState('sql');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = title.trim() !== '' && content.trim() !== '';

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      const input: NewNoteInput = {
        title: title.trim(),
        content: content.trim(),
        type,
        entity: entity.trim(),
        tags: tags.trim(),
        open_questions: openQuestions.trim(),
        payload:
          payloadOpen && payloadBody.trim() !== ''
            ? { kind: payloadKind, language: payloadLang.trim() || 'text', body: payloadBody }
            : null,
      };
      const note = await createNote(input);
      // prototype: mirror the future POST shape
      console.log('[tinto] POST /api/notes →', JSON.stringify({ ...input, status: 'inbox' }, null, 2));
      onCreated(note.id);
    } catch {
      setError('No se pudo guardar la nota.');
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-ink-200 dark:border-ink-800 px-5 py-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-900 dark:text-ink-50">
          <Plus size={18} className="text-tinto-500" /> Nueva nota
        </h2>
        <p className="mt-0.5 text-xs text-ink-400 dark:text-ink-500">
          Prototipo: se guarda en memoria y se registra en consola.
        </p>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <Field label="Título" required>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Bug FTS en pagos-api"
            className="input-base"
            autoFocus
          />
        </Field>

        <Field label="Contenido (markdown)" required>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={5}
            placeholder={'Resumen ligero. Soporta **negrita**, `código`, listas…'}
            className="input-base font-mono text-xs leading-relaxed resize-y"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as NoteType)}
              className="input-base"
            >
              {TYPE_KEYS.map((t) => (
                <option key={t} value={t}>
                  {TYPE_META[t].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Entidad">
            <input
              value={entity}
              onChange={(e) => setEntity(e.target.value)}
              list="known-entities"
              placeholder="repo:tinto"
              className="input-base font-mono text-xs"
            />
            <datalist id="known-entities">
              {knownEntities().map((e) => (
                <option key={e} value={e} />
              ))}
            </datalist>
          </Field>
        </div>

        <Field label="Tags (separados por comas)">
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="sqlite,fts"
            className="input-base font-mono text-xs"
          />
        </Field>

        <Field label="Preguntas abiertas">
          <textarea
            value={openQuestions}
            onChange={(e) => setOpenQuestions(e.target.value)}
            rows={2}
            placeholder="Puntos pendientes de validar…"
            className="input-base resize-y"
          />
        </Field>

        {/* payload collapsible */}
        <div className="overflow-hidden rounded-md border border-ink-200 dark:border-ink-700">
          <button
            onClick={() => setPayloadOpen((o) => !o)}
            className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm font-medium text-ink-600 dark:text-ink-300 hover:bg-ink-100 dark:hover:bg-ink-850 transition-colors"
          >
            Payload adjunto (opcional)
            <ChevronDown size={14} className={`transition-transform ${payloadOpen ? 'rotate-180' : ''}`} />
          </button>
          {payloadOpen && (
            <div className="space-y-3 border-t border-ink-200 dark:border-ink-700 bg-ink-100/50 dark:bg-ink-850/50 p-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tipo">
                  <select
                    value={payloadKind}
                    onChange={(e) => setPayloadKind(e.target.value as PayloadKind)}
                    className="input-base"
                  >
                    {PAYLOAD_KINDS.map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Lenguaje">
                  <input
                    value={payloadLang}
                    onChange={(e) => setPayloadLang(e.target.value)}
                    list="payload-langs"
                    className="input-base font-mono text-xs"
                  />
                  <datalist id="payload-langs">
                    {LANG_SUGGESTIONS.map((l) => (
                      <option key={l} value={l} />
                    ))}
                  </datalist>
                </Field>
              </div>
              <Field label="Cuerpo">
                <textarea
                  value={payloadBody}
                  onChange={(e) => setPayloadBody(e.target.value)}
                  rows={6}
                  placeholder="Transcript completo, SQL crudo, output de comando…"
                  className="input-base font-mono text-xs leading-relaxed resize-y"
                />
              </Field>
            </div>
          )}
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-ink-200 dark:border-ink-800 px-5 py-3">
        <button onClick={onCancel} className="btn-ghost" disabled={saving}>
          Cancelar
        </button>
        <button onClick={submit} className="btn-primary" disabled={!valid || saving}>
          {saving && <Loader2 size={14} className="animate-spin" />}
          Guardar nota
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  required = false,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-400 dark:text-ink-500">
        {label}
        {required && <span className="text-tinto-500"> *</span>}
      </span>
      {children}
    </label>
  );
}
