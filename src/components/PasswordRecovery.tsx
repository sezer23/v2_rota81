import { useState, type FormEvent } from 'react';
import { KeyRound, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { supabase } from '../utils/supabase';

export function PasswordRecovery() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [completed, setCompleted] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!supabase || busy) return;

    if (password.length < 8) {
      setMessage('Parola en az 8 karakter olmal\u0131d\u0131r.');
      return;
    }

    if (password !== confirm) {
      setMessage('Parolalar birbiriyle e\u015Fle\u015Fmiyor.');
      return;
    }

    setBusy(true);
    setMessage('');

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) throw error;

      setPassword('');
      setConfirm('');
      setVisible(false);
      setCompleted(true);
    } catch {
      setMessage('Parola g\u00FCncellenemedi. Yeni bir sifirlama baglantisi isteyin.');
    } finally {
      setBusy(false);
    }
  }

  async function returnToLogin() {
    if (!supabase) return;

    setBusy(true);

    const { error } = await supabase.auth.signOut();

    if (error) {
      setMessage('Oturum kapatilamadi. Tekrar deneyin.');
      setBusy(false);
      return;
    }

    window.location.replace(window.location.origin);
  }

  return (
    <main className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <KeyRound className="h-6 w-6" />
        </div>

        <h1 className="text-xl font-bold">
          Yeni parola belirle
        </h1>

        {completed ? (
          <div className="mt-5 space-y-4">
            <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
              {'Parolan\u0131z ba\u015Far\u0131yla g\u00FCncellendi.'}
            </p>
            <button
              disabled={busy}
              onClick={returnToLogin}
              className="w-full rounded-lg bg-slate-900 px-4 py-3 text-white disabled:opacity-60"
            >
              {'Giri\u015F ekran\u0131na d\u00F6n'}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} autoComplete="off" className="mt-6 space-y-4">
            <label className="block text-sm font-medium">
              Yeni parola
              <div className="relative">
                <input
                  type={visible ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-12"
                />
                <button
                  type="button"
                  aria-label={visible ? 'Parolayi gizle' : 'Parolayi goster'}
                  onClick={() => setVisible(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>

            <label className="block text-sm font-medium">
              Yeni parola tekrar
              <input
                type={visible ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              />
            </label>

            <p className="text-xs text-slate-500">
              En az 8 karakter
            </p>

            <button
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-3 text-white disabled:opacity-60"
            >
              {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {'Parolay\u0131 g\u00FCncelle'}
            </button>
          </form>
        )}

        {message && (
          <p role="status" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {message}
          </p>
        )}
      </section>
    </main>
  );
}