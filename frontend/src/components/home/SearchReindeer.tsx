import { useId } from "react";
import "./search-reindeer.css";

/** Decorative Christmas reindeer, anchored where the search bar's seasonal icon sits. */
export function SearchReindeer() {
  const id = useId();

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      className="search-reindeer"
    >
      <defs>
        <linearGradient id={`${id}-fur`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#c48a5c" />
          <stop offset="1" stopColor="#9a6240" />
        </linearGradient>
        <radialGradient id={`${id}-nose`} cx="0.38" cy="0.35" r="0.7">
          <stop stopColor="#ff8a80" />
          <stop offset="0.55" stopColor="#e53935" />
          <stop offset="1" stopColor="#b71c1c" />
        </radialGradient>
        <radialGradient id={`${id}-glow`}>
          <stop stopColor="#ff5252" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ff5252" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g fill="none" stroke="#7a4a2c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 17C16 12 13 9 9 4M14 11 8 10.5M11.5 7.5 13.5 3" />
        <path d="M30 17C32 12 35 9 39 4M34 11 40 10.5M36.5 7.5 34.5 3" />
      </g>

      <ellipse cx="12.5" cy="21" rx="5" ry="2.6" transform="rotate(25 12.5 21)" fill="#a8704a" />
      <ellipse cx="12.8" cy="21.2" rx="3" ry="1.3" transform="rotate(25 12.8 21.2)" fill="#f0c4a3" />
      <ellipse cx="35.5" cy="21" rx="5" ry="2.6" transform="rotate(-25 35.5 21)" fill="#a8704a" />
      <ellipse cx="35.2" cy="21.2" rx="3" ry="1.3" transform="rotate(-25 35.2 21.2)" fill="#f0c4a3" />

      <path d="M24 15C31 15 34 20 34 26C34 33 30 41 24 41S14 33 14 26C14 20 17 15 24 15Z" fill={`url(#${id}-fur)`} />
      <path d="M24 29C28.5 29 31 32 30.5 35.5C30 39 27 41 24 41S18 39 17.5 35.5C17 32 19.5 29 24 29Z" fill="#f3dcc2" />

      <circle cx="20" cy="25" r="1.7" fill="#2b1a12" />
      <circle cx="28" cy="25" r="1.7" fill="#2b1a12" />
      <circle cx="20.6" cy="24.4" r="0.55" fill="#fff" />
      <circle cx="28.6" cy="24.4" r="0.55" fill="#fff" />
      <circle cx="17.6" cy="29" r="1.6" fill="#ff8a8a" opacity="0.35" />
      <circle cx="30.4" cy="29" r="1.6" fill="#ff8a8a" opacity="0.35" />

      <path d="M22 37Q24 38.6 26 37" fill="none" stroke="#7a4a2c" strokeWidth="1.1" strokeLinecap="round" />

      <circle className="search-reindeer__glow" cx="24" cy="32" r="7" fill={`url(#${id}-glow)`} />
      <circle cx="24" cy="32" r="3.3" fill={`url(#${id}-nose)`} />
      <ellipse cx="22.9" cy="30.9" rx="1" ry="0.7" fill="#fff" opacity="0.75" />
    </svg>
  );
}
