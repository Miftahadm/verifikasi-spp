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
        <svg viewBox="0 0 64 64" className="h-4/5 w-4/5" fill="none" aria-hidden="true">
          <path
            d="M32 10L49 16.5V31C49 41.5 41.8 49.6 32 53C22.2 49.6 15 41.5 15 31V16.5L32 10Z"
            fill="#FFFFFF"
          />
          <rect x="26" y="18.5" width="12" height="2.4" rx="1.2" fill="#14B8A6" />
          <path
            d="M24 32.5L29.5 38L40.5 26.5"
            stroke="#0F766E"
            strokeWidth="4.2"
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
