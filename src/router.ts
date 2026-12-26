import { useEffect, useState } from 'react';

export function useRoute(): string {
  const [route, setRoute] = useState(() => location.hash.slice(1) || '/login');
  useEffect(() => {
    const onChange = () => setRoute(location.hash.slice(1) || '/login');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(path: string): void {
  if (location.hash.slice(1) === path) return;
  location.hash = path;
}

export function goBack(fallback = '/dashboard'): void {
  if (history.length > 1) history.back();
  else navigate(fallback);
}

/** '/patient/12' → ['patient', '12'] */
export function segments(route: string): string[] {
  return route.split('?')[0].split('/').filter(Boolean);
}

export function query(route: string): Record<string, string> {
  const part = route.split('?')[1] ?? '';
  return Object.fromEntries(new URLSearchParams(part));
}
