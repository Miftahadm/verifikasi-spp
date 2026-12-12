import { useState } from 'react';

interface BrandMarkProps {
  logoUrl: string;
  appName: string;
  size?: 'sm' | 'lg';
}

export function BrandMark({ logoUrl, appName, size = 'sm' }: BrandMarkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims = size === 'lg' ? 'h-16 w-16 rounded-2xl' : 'h-8 w-8 rounded-lg';

  if (!logoUrl || imgFailed) {
    return (
      <div
        className={`${dims} flex shrink-0 items-center justify-center bg-teal-700 text-white shadow-xs`}
        aria-label={appName}
      >
        <svg viewBox="0 0 64 64" className="h-3/5 w-3/5" fill="none" aria-hidden="true">
          <path
            d="M32 10L52 21V33C52 44.5 43.3 53.7 32 56C20.7 53.7 12 44.5 12 33V21L32 10Z"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M23 33L29.5 39.5L42 26.5"
            stroke="#5EEAD4"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={logoUrl}
      alt={appName}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${dims} shrink-0 border border-slate-200 bg-white object-contain p-1`}
    />
  );
}
