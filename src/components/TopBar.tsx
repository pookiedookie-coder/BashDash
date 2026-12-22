import type { User } from 'firebase/auth';

export type AppTab = 'race' | 'garage' | 'leaderboards';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  user,
  authLoading,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'race', label: 'Race' },
    { id: 'garage', label: 'Garage' },
    { id: 'leaderboards', label: 'Leaderboards' },
  ];

  return (
    <header className="relative z-20 flex h-16 w-full items-center justify-between gap-8 border-b border-white/10 bg-[#0B0F17]/92 px-6 md:px-10">
      <button
        type="button"
        onClick={() => onSelectTab('race')}
        className="font-display whitespace-nowrap shrink-0 text-xl font-bold tracking-wide text-white transition-colors hover:text-amber-400 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500"
      >
        Apex Dash
      </button>

      <nav className="flex items-center gap-6 md:gap-8">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500 ${
                active
                  ? 'border-amber-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center">
        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            className="whitespace-nowrap shrink-0 rounded-md border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-white/30 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            {user.displayName?.split(' ')[0] || 'Driver'} · Sign Out
          </button>
        ) : (
          <button
            type="button"
            disabled={authLoading}
            onClick={onSignIn}
            className="whitespace-nowrap shrink-0 rounded-md bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            {authLoading ? 'Loading...' : 'Sign In'}
          </button>
        )}
      </div>
    </header>
  );
}
