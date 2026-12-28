import { useCallback, useEffect, useState } from 'react';
import { Droplet, FilePlus2, LayoutDashboard, Moon, Sun } from 'lucide-react';
import { NotesList } from '@/components/NotesList';
import { NoteDetail } from '@/components/NoteDetail';
import { EntityContext } from '@/components/EntityContext';
import { DigestView } from '@/components/DigestView';
import { NewNoteForm } from '@/components/NewNoteForm';
import { EmptyState } from '@/components/EmptyState';
import { TokenGate, hasToken } from '@/components/TokenGate';
import { useTheme } from '@/lib/useTheme';
import type { NoteFilters } from '@/lib/types';

type Route =
  | { view: 'notes' }
  | { view: 'entity'; entity: string; days: number }
  | { view: 'digest'; days: number }
  | { view: 'new' };

type DetailPane =
  | { kind: 'none' }
  | { kind: 'note'; id: number };

const DEFAULT_FILTERS: NoteFilters & { status: string; type: string } = {
  query: '',
  status: 'inbox',
  type: 'all',
  entity: '',
  tag: '',
};

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const [route, setRoute] = useState<Route>({ view: 'notes' });
  const [detail, setDetail] = useState<DetailPane>({ kind: 'none' });
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [refreshKey, setRefreshKey] = useState(0);
  const [authed, setAuthed] = useState(hasToken());

  const openEntity = useCallback((entity: string) => {
    setRoute({ view: 'entity', entity, days: 30 });
    setDetail({ kind: 'none' });
  }, []);

  const goNotes = useCallback(() => setRoute({ view: 'notes' }), []);

  // keyboard: Escape closes detail / returns from context
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (detail.kind === 'note') setDetail({ kind: 'none' });
        else if (route.view === 'entity' || route.view === 'digest' || route.view === 'new') goNotes();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detail, route, goNotes]);

  const noteCreated = () => {
    setRefreshKey((k) => k + 1);
    setRoute({ view: 'notes' });
  };

  const isDetailOpen = detail.kind === 'note';
  const showRightPane =
    route.view === 'notes' || route.view === 'entity' || route.view === 'new';

  if (!authed) {
    return <TokenGate onReady={() => setAuthed(true)} />;
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* header */}
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-ink-200 dark:border-ink-800 bg-white dark:bg-ink-900 px-4">
        <button
          onClick={goNotes}
          className="flex items-center gap-2 text-sm font-semibold text-ink-900 dark:text-ink-50"
        >
          <Droplet size={18} className="text-tinto-500" strokeWidth={2.5} />
          tinto <span className="font-mono text-[10px] font-normal text-ink-400 dark:text-ink-500">web</span>
        </button>

        <nav className="ml-4 flex items-center gap-1">
          <NavTab active={route.view === 'notes'} onClick={goNotes}>
            Notas
          </NavTab>
          <NavTab
            active={route.view === 'digest'}
            onClick={() => {
              setRoute({ view: 'digest', days: 7 });
              setDetail({ kind: 'none' });
            }}
          >
            Digest
          </NavTab>
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={() => {
              setRoute({ view: 'new' });
              setDetail({ kind: 'none' });
            }}
            className="btn-primary !px-2.5 !py-1.5"
            title="Nueva nota (prototipo)"
          >
            <FilePlus2 size={14} />
            <span className="hidden sm:inline">Nueva</span>
          </button>
          <button
            onClick={toggleTheme}
            className="btn-ghost !px-2 !py-1.5"
            title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      {/* body */}
      <main className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* left pane */}
        <section
          className={`min-h-0 flex-1 md:w-[45%] md:flex-none ${
            isDetailOpen ? 'hidden md:block' : 'flex'
          }`}
        >
          {route.view === 'notes' && (
            <div className="flex w-full flex-col">
              <NotesList
                filters={filters}
                onFiltersChange={setFilters}
                selectedId={detail.kind === 'note' ? detail.id : null}
                onSelectNote={(id) => setDetail({ kind: 'note', id })}
                onEntityClick={openEntity}
                onTagClick={(tag) => setFilters((f) => ({ ...f, tag: f.tag === tag ? '' : tag }))}
                refreshKey={refreshKey}
              />
            </div>
          )}
          {route.view === 'entity' && (
            <EntityContext
              entity={route.entity}
              days={route.days}
              onDaysChange={(days) => setRoute({ ...route, days })}
              onBack={goNotes}
              onSelectNote={(id) => setDetail({ kind: 'note', id })}
            />
          )}
          {route.view === 'new' && (
            <NewNoteForm onCreated={noteCreated} onCancel={goNotes} />
          )}
          {route.view === 'digest' && (
            <DigestView
              days={route.days}
              onDaysChange={(days) => setRoute({ ...route, days })}
              onSelectNote={(id) => setDetail({ kind: 'note', id })}
              onEntityClick={openEntity}
            />
          )}
        </section>

        {/* right pane: detail (desktop two-pane, mobile full page) */}
        {showRightPane && (
          <section
            className={`fixed inset-0 z-30 bg-white dark:bg-ink-900 md:static md:z-auto md:w-[55%] md:flex-1 md:border-l md:border-ink-200 md:dark:border-ink-800 ${
              isDetailOpen ? 'flex' : 'hidden md:flex'
            }`}
          >
            {detail.kind === 'note' ? (
              <>
                {/* mobile close affordance */}
                <button
                  onClick={() => setDetail({ kind: 'none' })}
                  className="absolute left-3 top-3 z-10 rounded-md bg-ink-100 dark:bg-ink-800 p-1.5 text-ink-500 md:hidden"
                  aria-label="Cerrar detalle"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
                <div className="w-full">
                  <NoteDetail
                    noteId={detail.id}
                    onEntityClick={openEntity}
                    onTagClick={(tag) => {
                      setFilters((f) => ({ ...f, tag }));
                      goNotes();
                    }}
                  />
                </div>
              </>
            ) : (
              route.view === 'notes' && (
                <div className="hidden w-full md:block">
                  <EmptyState
                    title="Selecciona una nota"
                    hint="Haz clic en cualquier nota de la lista para ver el detalle, o crea una nueva."
                    suggestions={['fts', 'WAL', '#deploy']}
                    onSuggestion={(s) => setFilters((f) => ({ ...f, query: s.replace(/^#/, '') }))}
                  />
                </div>
              )
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function NavTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
        active
          ? 'bg-tinto-500/15 text-tinto-700 dark:text-tinto-300'
          : 'text-ink-500 dark:text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800'
      }`}
    >
      {children}
    </button>
  );
}
