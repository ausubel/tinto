import { useState } from 'react';
import { Droplet, KeyRound } from 'lucide-react';
import { hasToken, setToken } from '@/lib/api';

/** Minimal gate: asks for the bearer token once and stores it in localStorage. */
export function TokenGate({ onReady }: { onReady: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) {
      setError('Pegá el token (cat /etc/tinto.env en el servidor).');
      return;
    }
    setToken(value);
    onReady();
  };

  return (
    <div className="flex h-screen items-center justify-center bg-ink-50 dark:bg-ink-950 px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-lg border border-ink-200 dark:border-ink-800 bg-white dark:bg-ink-900 p-6 shadow-sm"
      >
        <div className="flex items-center gap-2 mb-4">
          <Droplet size={18} className="text-tinto-500" strokeWidth={2.5} />
          <h1 className="text-sm font-semibold text-ink-900 dark:text-ink-50">tinto web</h1>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-ink-600 dark:text-ink-400 mb-2">
          <KeyRound size={13} />
          Token de acceso
        </label>
        <input
          type="password"
          autoFocus
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError('');
          }}
          placeholder="TINTO_TOKEN"
          className="w-full rounded border border-ink-300 dark:border-ink-700 bg-white dark:bg-ink-950 px-3 py-2 font-mono text-xs text-ink-900 dark:text-ink-100 focus:outline-none focus:ring-2 focus:ring-tinto-500"
        />
        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        <button
          type="submit"
          className="mt-4 w-full rounded bg-tinto-500 hover:bg-tinto-600 text-white text-xs font-semibold py-2 transition-colors"
        >
          Entrar
        </button>
        <p className="mt-3 text-[10px] text-ink-400 dark:text-ink-500">
          Se guarda solo en este navegador (localStorage). Nunca se envía a otro lado.
        </p>
      </form>
    </div>
  );
}

export { hasToken };
