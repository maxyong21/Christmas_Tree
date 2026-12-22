import { useId } from 'react';

interface Props {
  size?: number;
  className?: string;
}

/** Small golden five-point star used in branding. */
export function StarGlyph({ size = 20, className = '' }: Props) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF4DC" />
          <stop offset="0.45" stopColor="#F3DFA7" />
          <stop offset="1" stopColor="#D6AD55" />
        </linearGradient>
      </defs>
      <path d="M32 6l7 17.2 18.5 1.4-14.2 11.9 4.5 18L32 44.6l-15.8 9.9 4.5-18L6.5 24.6 25 23.2z" fill={`url(#${id})`} />
    </svg>
  );
}
