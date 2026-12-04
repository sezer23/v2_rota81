import { useState, type FormEvent } from 'react';
import { KeyRound, LoaderCircle, LogIn, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../utils/supabase';

export function CloudAccess() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [accountType, setAccountType] = useState<'traveler' | 'hotel' | 'agency' | 'transport'>('traveler');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function resetPassword() {
    if (!supabase || busy) return;

    if (!email.trim()) {
      setMessage('E-posta adresinizi girin.');
      return;
    }

    setBusy(true);
    setMessage('');

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: window.location.origin }
      );

      if (error) throw error;

      setMessage('Hesabiniz varsa parola sifirlama baglantisi e-postaniza gonderilecektir.');
    } catch {
      setMessage('Islem tamamlanamadi. Lutfen daha sonra tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim(), phone: phone.trim(), account_type: accountType } },
        });
        if (error) throw error;
        if (!data.session) {
          setMessage('Hesabınız oluşturuldu. E-postanıza gelen doğrulama bağlantısına tıklayıp bu sayfaya geri dönün.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Giriş yapılamadı. Bilgileri kontrol edip tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-stone-50 flex items-center justify-center p-4 text-slate-900">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <KeyRound className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold">{mode === 'login' ? 'Profilinle giriş yap' : 'Rota81 hesabı oluştur'}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Tur taslağınızı oluşturmak, otel müsaitliği istemek ve taleplerinizi takip etmek için giriş yapın.
        </p>
        <form autoComplete="off" onSubmit={submit} className="mt-6 space-y-4">
          {mode === 'signup' && <>
            <label className="block text-sm font-medium">Hesap türü
              <select value={accountType} onChange={(event) => setAccountType(event.target.value as typeof accountType)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal">
                <option value="traveler">Gezgin</option>
                <option value="hotel">Otel</option>
                <option value="agency">Acente</option>
                <option value="transport">Araç firması</option>
              </select>
            </label>
            <label className="block text-sm font-medium">Ad soyad<input autoComplete="name" required value={fullName} onChange={(event) => setFullName(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100" /></label>
            <label className="block text-sm font-medium">Telefon<input autoComplete="tel" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100" /></label>
          </>}
          <label className="block text-sm font-medium">
            E-posta
            <input
              autoComplete="off" name="rota81-account-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
            />
          </label>
          <label className="block text-sm font-medium">
            Parola
            <div className="relative">
            <input
              autoComplete="new-password" name="rota81-account-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100 pr-12"
            />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? 'Parolayi gizle' : 'Parolayi goster'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {mode === 'signup' && <span className="mt-1 block text-xs font-normal text-slate-500">En az 8 karakter</span>}
          </label>
          {mode === 'login' && (
            <button
              type="button"
              disabled={busy}
              onClick={resetPassword}
              className="block ml-auto text-sm font-medium text-amber-800 hover:underline disabled:opacity-60"
            >
              {'\u015Eifremi unuttum'}
            </button>
          )}
          {message && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}
          <button
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
            {busy ? 'İşleniyor…' : mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}
          </button>
        </form>
        <button
          type="button"
          onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setMessage(''); setEmail(''); setPassword(''); }}
          className="mt-4 w-full text-sm font-medium text-amber-800 hover:underline"
        >
          {mode === 'login' ? 'İlk kez mi kullanıyorsunuz? Hesap oluşturun' : 'Zaten hesabınız var mı? Giriş yapın'}
        </button>
      </section>
    </main>
  );
}
