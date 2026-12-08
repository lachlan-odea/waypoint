import type { CSSProperties } from "react";
import type { SeasonalThemeId } from "../seasonalThemes";

const FLAKES = 28;

// The same scatter every render, so the snow doesn't jump when the app
// re-renders: each flake's place, size and pace come from its index.
function flakeStyle(i: number): CSSProperties {
  const spread = (n: number) => ((i * n) % 100) / 100;
  return {
    left: `${(spread(37) * 100).toFixed(1)}%`,
    fontSize: `${10 + Math.round(spread(53) * 12)}px`,
    animationDuration: `${9 + spread(71) * 10}s`,
    animationDelay: `${-spread(29) * 18}s`,
    "--drift": `${Math.round((spread(61) - 0.5) * 80)}px`,
  } as CSSProperties;
}

// What a seasonal theme draws over the app, beyond its colours. Christmas
// gets falling snow. It sits above the page and ignores the pointer, so
// nothing under it is harder to click; styled in src/seasonal.css.
export function SeasonalDecor({ theme }: { theme: SeasonalThemeId }) {
  if (theme !== "christmas") return null;
  return (
    <div className="seasonal-snow" aria-hidden="true">
      {Array.from({ length: FLAKES }, (_, i) => (
        <span key={i} className="seasonal-flake" style={flakeStyle(i)}>
          ❄
        </span>
      ))}
    </div>
  );
}
