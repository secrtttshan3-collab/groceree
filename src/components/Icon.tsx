// Drawn here, so there is nothing to download. Always beside a word, or in a button with a name, so screen readers skip them.
const PATHS = {
  list: 'M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6h8M12 12h8M12 18h8',
  prices: 'M3 11V4a1 1 0 0 1 1-1h7l10 10-8 8zM7.5 7.5h.01',
  map: 'M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  receipts: 'M5 3v18l2.3-1.5L9.7 21l2.3-1.5 2.3 1.5 2.4-1.5L19 21V3zM9 8h6M9 12h6',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  flag: 'M6 21V4h12l-3 4.5 3 4.5H6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  remove: 'M7 7l10 10M17 7L7 17',
};

export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg aria-hidden="true" className="icon" viewBox="0 0 24 24"><path d={PATHS[name]} /></svg>
);
