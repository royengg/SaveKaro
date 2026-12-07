import "./search-reindeer.css";

// Fixed layout so the snowfall renders identically on server and client.
const FLAKES = [
  { left: 4, size: 2, duration: 7.5, delay: -1.2 },
  { left: 11, size: 3, duration: 9.5, delay: -6.1 },
  { left: 19, size: 2, duration: 8.2, delay: -3.4 },
  { left: 27, size: 2.5, duration: 10.4, delay: -8.3 },
  { left: 35, size: 2, duration: 7.8, delay: -4.9 },
  { left: 43, size: 3, duration: 11, delay: -2.2 },
  { left: 51, size: 2, duration: 8.8, delay: -7.6 },
  { left: 59, size: 2.5, duration: 9.2, delay: -0.4 },
  { left: 67, size: 2, duration: 10.1, delay: -5.5 },
  { left: 75, size: 3, duration: 8.4, delay: -3.0 },
  { left: 83, size: 2, duration: 9.8, delay: -9.1 },
  { left: 91, size: 2.5, duration: 7.6, delay: -6.7 },
];

/** Decorative, low-contrast snowfall clipped to the search bar's pill shape. */
export function SearchSnow() {
  return (
    <span aria-hidden="true" className="search-snow">
      {FLAKES.map((flake) => (
        <span
          key={flake.left}
          className="search-snow__flake"
          style={{
            left: `${flake.left}%`,
            width: flake.size,
            height: flake.size,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
          }}
        />
      ))}
    </span>
  );
}
