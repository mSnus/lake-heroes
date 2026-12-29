export function OwnershipFlag({ color }: { color: string }) {
  return (
    <svg className="tile-owner-flag" viewBox="0 0 36 52" color={color} aria-hidden="true">
      <path d="M31 5V50" stroke="#50301b" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M30.5 5V50" stroke="#d39347" strokeWidth="1.6" />
      <path d="M31 7Q18 6 1 16Q17 17 31 27Z" fill="currentColor" stroke="#51301a" strokeWidth="0.9" strokeLinejoin="round" />
      <path d="M30 17L30 26Q19 18 5 16Q20 21 30 17" fill="#260f0b" opacity=".25" />
      <path d="M5 15Q19 7 30 8V26" fill="none" stroke="#fff1b2" strokeWidth="1" />
      <circle cx="31" cy="4" r="3.3" fill="#ffcc5e" stroke="#492508" strokeWidth="0.8" />
      <circle cx="30" cy="3" r="1.2" fill="#fff7c5" />
    </svg>
  );
}
