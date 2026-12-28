export type NoteStatus = 'inbox' | 'pinned' | 'archived';
export type NoteType = 'note' | '1on1' | 'incident' | 'meeting' | 'snippet';
export type PayloadKind = 'transcript' | 'snippet_raw' | 'output';

export interface Note {
  id: number;
  title: string;
  content: string;
  status: NoteStatus;
  type: NoteType;
  entity: string;
  tags: string;
  open_questions: string;
  created_at: string;
  updated_at: string;
  has_payload: boolean;
  payload_kind: PayloadKind | null;
  payload_lang: string | null;
}

export interface Payload {
  note_id: number;
  kind: PayloadKind;
  language: string;
  body: string;
  byte_size: number;
  created_at: string;
}

export interface NoteFilters {
  query?: string;
  status?: string;
  type?: string;
  entity?: string;
  tag?: string;
  limit?: number;
}

export interface Digest {
  since: string;
  total: number;
  by_type: Record<string, number>;
  by_status: Record<string, number>;
  incidents: number;
  notes_with_open_questions: Note[];
  recent: Note[];
}

export interface NewNoteInput {
  title: string;
  content: string;
  type: NoteType;
  entity: string;
  tags: string;
  open_questions: string;
  payload?: {
    kind: PayloadKind;
    language: string;
    body: string;
  } | null;
}

export interface Entity {
  name: string;
  kind: 'repo' | 'person';
  label: string;
}
