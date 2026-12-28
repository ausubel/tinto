import { Search } from 'lucide-react';

export function EmptyState({
  title,
  hint,
  suggestions,
  onSuggestion,
}: {
  title: string;
  hint?: string;
  suggestions?: string[];
  onSuggestion?: (q: string) => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-ink-300 dark:border-ink-700 text-ink-400">
        <Search size={20} />
      </div>
      <h3 className="text-sm font-semibold text-ink-700 dark:text-ink-200">{title}</h3>
      {hint && <p className="mt-1 max-w-xs text-xs text-ink-400 dark:text-ink-500">{hint}</p>}
      {suggestions && suggestions.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              onClick={() => onSuggestion?.(s)}
              className="rounded-full border border-ink-200 dark:border-ink-700 px-3 py-1 font-mono text-[11px] text-ink-500 dark:text-ink-400 hover:border-tinto-500/50 hover:text-tinto-600 dark:hover:text-tinto-400 transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
