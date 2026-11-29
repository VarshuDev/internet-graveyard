import { ImageResponse } from 'next/og';

export const runtime = 'edge';

export const size = {
  width: 180,
  height: 180,
};
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#09090b',
          borderRadius: 36,
          border: '4px solid #ef4444',
        }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 32 32"
          width="130"
          height="130"
          fill="none"
        >
          <path
            d="M9 25V11a7 7 0 0 1 14 0v14"
            stroke="#f43f5e"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M5 25h22" stroke="#71717a" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="16" y1="8.5" x2="16" y2="16.5" stroke="#f43f5e" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="12.5" y1="11.5" x2="19.5" y2="11.5" stroke="#f43f5e" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="11.5" cy="21.5" r="1.1" fill="#38bdf8" />
          <circle cx="20.5" cy="21.5" r="1.1" fill="#c084fc" />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
