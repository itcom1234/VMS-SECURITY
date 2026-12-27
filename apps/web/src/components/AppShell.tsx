'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import clsx from 'clsx';
import { Activity, Bell, Cctv, LayoutGrid, Search, Settings } from 'lucide-react';
import { authApi, clearToken, getToken, User } from '@/lib/api';

const nav = [
  { href: '/live', label: 'Live View', icon: LayoutGrid },
  { href: '/incidents', label: 'Stream Health', icon: Activity },
  { href: '/cameras', label: 'Cameras', icon: Cctv },
  { href: '/alerts', label: 'AI Alerts', icon: Bell },
  { href: '/search', label: 'Smart Search', icon: Search },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    authApi
      .me()
      .then(setUser)
      .catch(() => {
        clearToken();
        router.replace('/login');
      });
  }, [router]);

  function logout() {
    clearToken();
    router.push('/login');
  }

  return (
    <div className="flex flex-col md:flex-row min-h-screen">
      <aside className="md:w-52 md:sticky md:top-0 md:h-screen shrink-0 bg-surface-900 border-r border-slate-800 flex flex-col">
        <div className="hidden md:block px-5 py-6 border-b border-slate-800">
          <div className="text-accent font-mono text-xs tracking-widest">
            VMS // OPS
          </div>
          <h1 className="text-lg font-semibold mt-1">Security Console</h1>
        </div>
        <nav className="md:flex-1 flex md:flex-col overflow-auto p-3 gap-1">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                'flex gap-3 items-center whitespace-nowrap px-3 py-2.5 rounded-md text-sm transition',
                pathname.startsWith(item.href)
                  ? 'bg-accent/10 text-accent'
                  : 'text-slate-400 hover:text-white hover:bg-surface-800',
              )}
            >
              <item.icon size={17} />{item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 md:block px-5 py-3 md:py-5 border-t border-slate-800 text-xs text-slate-400">
          {user ? (
            <>
              <div className="text-slate-300">{user.name}</div>
              <div className="font-mono">{user.role}</div>
              <button
                type="button"
                onClick={logout}
                className="ml-auto md:mt-2 text-accent hover:underline"
              >
                Sign out
              </button>
            </>
          ) : (
            <span>Loading…</span>
          )}
        </div>
      </aside>
      <main className="min-w-0 flex-1">{user && children}</main>
    </div>
  );
}