const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  play: 'M8 5.5v13l10.500-6.500z',
  pause: 'M8.500 5.500v13M15.500 5.500v13',
  repeat: 'M17 2.500l3 3-3 3M4 11V9.500a4 4 0 0 1 4-4h12M7 21.500l-3-3 3-3M20 13v1.500a4 4 0 0 1-4 4H4',
  prev: 'M18 6.500l-8 5.500 8 5.500zM6.500 6.500v11',
  next: 'M6 6.500l8 5.500-8 5.500zM17.500 6.500v11',
  cross: 'M6 6l12 12M18 6L6 18',
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  spark: 'M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.900zM18.500 14.500l.9 2.100 2.100.9-2.100.9-.9 2.100-.9-2.100-2.100-.9 2.100-.9z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  flame: 'M12 3c.5 3.500 5 5.500 5 10.500a5 5 0 0 1-10 0c0-1.800.7-3.200 1.800-4.300c.3 1.500 1.200 2.300 2.200 2.300c-.6-3 0-6 1-8.500z',
  chart: 'M5 20v-8M12 20V5M19 20v-11',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.500-4-6-3-4 0M12 7c1.500-4 6-3 4 0',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
