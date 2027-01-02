const icons = {
  route: <><circle cx="5" cy="18" r="2.6" /><path d="M8 18h9a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h3" /><circle cx="17" cy="6" r="3.4" /></>,
  flag: <><path d="M4 22V3m0 0h16v12H4" /><path fill="currentColor" stroke="none" d="M4 3h4v4H4zm8 0h4v4h-4zM8 7h4v4H8zm8 0h4v4h-4zM4 11h4v4H4zm8 0h4v4h-4z" /></>,
  arrow: <path d="M4 12h16m-7-7 7 7-7 7" />,
  globe: <><circle cx="12" cy="12" r="9.5" /><ellipse cx="12" cy="12" rx="4" ry="9.5" /><path d="M3 12h18" /></>,
  group: <><circle cx="9" cy="7" r="4" /><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m1-18a4 4 0 0 1 0 8m1 3a5 5 0 0 1 4 5v2" /></>,
  ticket: <><path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4Z" /><path d="M15 5v2m0 4v2m0 4v2" /></>,
  clock: <><circle cx="12" cy="14" r="8" /><path d="M12 14l3-3M9 2h6m-3 0v4m6 2 2-2" /></>,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M5 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2" /></>,
  link: <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-2 2m1 13-2 2a5 5 0 0 1-7-7l3-3a5 5 0 0 1 7.5.5" />,
  share: <path d="M12 15V2m-5 5 5-5 5 5M6 11H3v10h18V11h-3" />,
};

export function MenuIcon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}
