import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { UserRound, X, Lock, Save, LogOut, LoaderCircle, ShieldCheck, KeyRound, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../utils/supabase';

interface AccountSettingsProps {
  user: User;
  accountType: 'traveler' | 'hotel' | 'agency' | 'transport';
  isStaff: boolean;
  onClose: () => void;
  onSignOut: () => void;
  signingOut: boolean;
}

const accountLabels = {
  traveler: 'Gezgin',
  hotel: 'Otel',
  agency: 'Acente',
  transport: 'Ara\u00E7 firmas\u0131',
};

export function AccountSettings({
  user,
  accountType,
  isStaff,
  onClose,
  onSignOut,
  signingOut,
}: AccountSettingsProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileReady, setProfileReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      setProfileLoading(true);
      setProfileReady(false);
      setMessage('');
      setSuccess(false);

      try {
        if (!supabase) throw new Error('Supabase unavailable');

        const { data, error } = await supabase
          .from('rota81_user_profiles')
          .select('full_name, phone')
          .eq('user_id', user.id)
          .single();

        if (error || !data) throw error || new Error('Profile not found');

        if (!cancelled) {
          setFullName(data.full_name || '');
          setPhone(data.phone || '');
          setProfileReady(true);
        }
      } catch {
        if (!cancelled) {
          setMessage('Profil bilgileri y\u00FCklenemedi. Pencereyi kapat\u0131p tekrar a\u00E7\u0131n.');
        }
      } finally {
        if (!cancelled) setProfileLoading(false);
      }
    }

    void loadProfile();

    return () => {
      cancelled = true;
    };
  }, [user.id]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!supabase || busy || !profileReady || profileLoading) return;

    setBusy(true);
    setMessage('');
    setSuccess(false);

    try {
      const { error } = await supabase.rpc(
        'rota81_update_own_profile',
        {
          p_full_name: fullName.trim(),
          p_phone: phone.trim(),
        }
      );

      if (error) throw error;

      setSuccess(true);
      setMessage('Hesap bilgileriniz g\u00FCncellendi.');
    } catch {
      setMessage('Bilgiler kaydedilemedi. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();

    if (!supabase || !user.email || passwordBusy) return;

    setPasswordMessage('');
    setPasswordSuccess(false);

    if (newPassword.length < 8) {
      setPasswordMessage('Yeni parola en az 8 karakter olmal\u0131d\u0131r.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMessage('Yeni parolalar e\u015Fle\u015Fmiyor.');
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordMessage('Yeni parola mevcut paroladan farkl\u0131 olmal\u0131d\u0131r.');
      return;
    }

    setPasswordBusy(true);

    try {
      const { data, error: authError } =
        await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });

      if (authError || data.user?.id !== user.id) {
        setPasswordMessage('Mevcut parola do\u011Frulanamad\u0131.');
        return;
      }

      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordVisible(false);
      setPasswordSuccess(true);
      setPasswordMessage('Parolan\u0131z ba\u015Far\u0131yla g\u00FCncellendi.');
    } catch {
      setPasswordMessage('Parola g\u00FCncellenemedi. Tekrar deneyin.');
    } finally {
      setPasswordBusy(false);
    }
  }

  const inputClass =
    'mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm';

  return (
    <dialog
      ref={dialogRef}
      onCancel={onClose}
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50"
    >
      <section className="p-6">
        <div className="flex items-center gap-3 border-b pb-5">
          <div className="rounded-xl bg-amber-50 p-3 text-amber-700">
            <UserRound size={24} />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-bold">
              {'Hesap ayarlar\u0131'}
            </h2>
            <p className="text-xs text-slate-500">
              {'Ki\u015Fisel bilgiler ve hesap g\u00FCvenli\u011Fi'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-2 hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={saveProfile} className="mt-5 space-y-4">
          {profileLoading && (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <LoaderCircle size={16} className="animate-spin" />
              {'Profil bilgileri y\u00FCkleniyor...'}
            </div>
          )}
          <h3 className="text-sm font-bold">
            {'Ki\u015Fisel bilgiler'}
          </h3>

          <label className="block text-sm font-medium">
            Ad ve soyad
            <input
              required
              maxLength={120}
              disabled={profileLoading || !profileReady || busy}
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-medium">
            E-posta adresi
            <input
              value={user.email || ''}
              readOnly
              className={inputClass + ' bg-slate-50 text-slate-500'}
            />
          </label>

          <label className="block text-sm font-medium">
            {'Telefon numaras\u0131'}
            <input
              type="tel"
              maxLength={30}
              disabled={profileLoading || !profileReady || busy}
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-medium">
            {'Hesap t\u00FCr\u00FC'}
            <div className="mt-1.5 flex items-center justify-between rounded-lg border bg-slate-50 px-3 py-2.5 text-slate-600">
              {accountLabels[accountType]}
              <Lock size={15} />
            </div>
          </label>

          <button
            disabled={busy || profileLoading || !profileReady}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}
            {'De\u011Fi\u015Fiklikleri kaydet'}
          </button>

          {message && (
            <p role="status" className={'rounded-lg p-3 text-sm ' + (success ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800')}>
              {message}
            </p>
          )}
        </form>

        <div className="mt-5 border-t border-slate-200 pt-4">
          <p className="mb-2 text-sm font-medium">
            Sistem yetkisi
          </p>
          <div className={'flex items-center gap-2 rounded-lg border px-3 py-3 text-sm ' + (isStaff ? 'border-green-200 bg-green-50 text-green-800' : 'border-slate-200 bg-slate-50 text-slate-600')}>
            {isStaff ? <ShieldCheck size={18} /> : <UserRound size={18} />}
            <span className="flex-1 font-semibold">
              {isStaff ? 'Y\u00F6netici (Admin)' : 'Standart kullan\u0131c\u0131'}
            </span>
            <Lock size={15} />
          </div>
        </div>

        <div className="mt-5 border-t border-slate-200 pt-4">
          <h3 className="mb-3 text-sm font-bold">
            {'Hesap g\u00FCvenli\u011Fi'}
          </h3>

          <button
            type="button"
            disabled={passwordBusy}
            onClick={() => {
              setPasswordOpen(v => !v);
              setCurrentPassword('');
              setNewPassword('');
              setConfirmPassword('');
              setPasswordMessage('');
              setPasswordVisible(false);
            }}
            className="flex w-full items-center gap-3 rounded-lg border border-slate-200 px-3 py-3 text-left text-sm hover:bg-slate-50"
          >
            <KeyRound size={18} />
            <span className="flex-1 font-medium">
              {'Parola de\u011Fi\u015Ftir'}
            </span>
            <span>{passwordOpen ? '-' : '+'}</span>
          </button>

          {passwordOpen && (
            <form onSubmit={changePassword} autoComplete="off" className="mt-4 space-y-3">
              <label className="block text-sm font-medium">
                Mevcut parola
                <input
                  required
                  type={passwordVisible ? 'text' : 'password'}
                  autoComplete="off"
                  value={currentPassword}
                  onChange={e => setCurrentPassword(e.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="block text-sm font-medium">
                Yeni parola
                <input
                  required
                  minLength={8}
                  type={passwordVisible ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="block text-sm font-medium">
                Yeni parola tekrar
                <input
                  required
                  minLength={8}
                  type={passwordVisible ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </label>

              <button
                type="button"
                onClick={() => setPasswordVisible(v => !v)}
                className="flex items-center gap-2 text-xs text-slate-600"
              >
                {passwordVisible ? <EyeOff size={15} /> : <Eye size={15} />}
                {passwordVisible ? 'Parolalari gizle' : 'Parolalari goster'}
              </button>

              <button
                disabled={passwordBusy}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {passwordBusy && <LoaderCircle size={16} className="animate-spin" />}
                {'Parolay\u0131 g\u00FCncelle'}
              </button>

              {passwordMessage && (
                <p role="status" className={'rounded-lg p-3 text-sm ' + (passwordSuccess ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800')}>
                  {passwordMessage}
                </p>
              )}
            </form>
          )}
        </div>

        <div className="mt-6 border-t pt-4">
          <button
            type="button"
            disabled={signingOut || busy}
            onClick={onSignOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            <LogOut size={17} />
            {signingOut ? '\u00C7\u0131k\u0131\u015F yap\u0131l\u0131yor...' : '\u00C7\u0131k\u0131\u015F yap'}
          </button>
        </div>
      </section>
    </dialog>
  );
}