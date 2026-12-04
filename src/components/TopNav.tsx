
import { CircleUserRound, Plus } from 'lucide-react';
import { ActiveWorkspaceView } from '../types';

interface TopNavProps {
  activeView: ActiveWorkspaceView;
  onChangeView: (view: ActiveWorkspaceView) => void;
  onOpenCustomPlace: () => void;
  showAgency: boolean;
  email?: string;
  onSignOut: () => void;
  onOpenAccountSettings: () => void;
  isStaff: boolean;
  onOpenAdminPanel: () => void;
  signingOut: boolean;
  accountType: 'traveler' | 'hotel' | 'agency' | 'transport';
}

export function TopNav({
  activeView,
  onChangeView,
  onOpenCustomPlace,
  showAgency,
  email, onSignOut, signingOut, onOpenAccountSettings, isStaff, onOpenAdminPanel,
  accountType,
}: TopNavProps) {
  const navItems: Array<{ id: ActiveWorkspaceView; label: string }> = accountType === 'hotel'
    ? [{ id: 'hotels', label: 'Otel Hesabım' }]
    : accountType === 'agency'
      ? [{ id: 'agency', label: 'Acente Profili' }, { id: 'city-selection', label: 'Şehir Seç' }, { id: 'planner', label: 'Planlayıcı' }, { id: 'report', label: 'Rapor & Çıktı' }]
      : accountType === 'transport'
        ? [{ id: 'transport', label: 'Araç Firması Profili' }]
        : [{ id: 'city-selection', label: 'Şehir Seç' }, { id: 'planner', label: 'Planlayıcı' }, { id: 'hotels', label: 'Oteller' }, { id: 'turkey-atlas', label: '81 İl Kataloğu' }, { id: 'report', label: 'Rapor & Çıktı' }, ...(showAgency ? [{ id: 'agency' as const, label: 'Acente Profili' }] : [])];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        {/* Zone 1: Wordmark */}
        <button
          type="button"
          onClick={() => onChangeView(accountType === 'hotel' ? 'hotels' : accountType === 'agency' ? 'agency' : accountType === 'transport' ? 'transport' : 'planner')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
        >
          Rota81
        </button>

        {/* Zone 2: Navigation Links */}
        <nav className="flex items-center gap-3 sm:gap-6 overflow-x-auto no-scrollbar text-sm font-medium">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none ${
                  isActive
                    ? 'border-amber-600 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
        {email && <details className="relative">
          <summary aria-label="Profilim" className="flex cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-stone-50">
            <CircleUserRound className="size-4" /><span className="hidden sm:inline">Profilim</span>
          </summary>
          <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
            <p className="break-all px-2 pb-3 text-sm text-slate-600">{email}</p>
            <button
              type="button"
              onClick={onOpenAccountSettings}
              className="mb-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium hover:bg-stone-50"
            >
              {'Hesap ayarlar\u0131'}
            </button>
            {isStaff && (
              <button
                type="button"
                onClick={onOpenAdminPanel}
                className="mb-2 w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-left text-sm font-semibold text-amber-900"
              >
                {'Y\u00F6netici Paneli'}
              </button>
            )}
<button type="button" disabled={signingOut} onClick={onSignOut} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium hover:bg-stone-50">
              {signingOut ? 'Çıkış yapılıyor…' : 'Çıkış yap'}
            </button>
          </div>
        </details>}
        {accountType !== 'hotel' && accountType !== 'transport' && <button
          type="button"
          onClick={onOpenCustomPlace}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Durak Ekle</span>
        </button>}
        </div>
      </div>
    </header>
  );
}
