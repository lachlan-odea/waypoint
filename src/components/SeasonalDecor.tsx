import type { CSSProperties } from "react";
import type { SeasonalThemeId } from "../seasonalThemes";

// Things that drift down (or up) the window: snow, stars, hearts, bats.
type Drift = {
  glyphs: string[];
  // Cycled through, one per glyph. Left out, the glyphs take --snow from
  // the theme, which is how snow changes between light and dark mode.
  colors?: string[];
  // Float up from the bottom instead of falling from the top.
  rise?: boolean;
  count: number;
};

// U+FE0E asks for the text form of a glyph, so it takes the colour it's
// given instead of turning into an emoji.
const TEXT = "︎";

const DRIFTS: Partial<Record<SeasonalThemeId, Drift>> = {
  christmas: { glyphs: ["❄"], count: 28 },
  newyear: {
    glyphs: ["✦", "★", "✧", "✦"],
    colors: ["#D4A017", "#E8B923", "#8B96A8", "#F2C94C", "#B88A00"],
    count: 30,
  },
  halloween: { glyphs: ["🦇", "👻", "🦇", "🎃"], rise: true, count: 14 },
  valentine: {
    glyphs: [`♥${TEXT}`],
    colors: ["#E0457B", "#F27BA3", "#C2185B"],
    rise: true,
    count: 24,
  },
};

const BULBS = 60;

// The same scatter every render, so nothing jumps when the app re-renders:
// each glyph's place, size and pace come from its index.
function driftStyle(i: number, drift: Drift): CSSProperties {
  const spread = (n: number) => ((i * n) % 100) / 100;
  return {
    left: `${(spread(37) * 100).toFixed(1)}%`,
    fontSize: `${10 + Math.round(spread(53) * 12)}px`,
    animationDuration: `${9 + spread(71) * 10}s`,
    animationDelay: `${-spread(29) * 18}s`,
    color: drift.colors?.[i % drift.colors.length],
    "--drift": `${Math.round((spread(61) - 0.5) * 80)}px`,
  } as CSSProperties;
}

// What a seasonal theme draws over the app, beyond its colours. All of it
// ignores the pointer, so nothing under it is harder to click; styled in
// src/seasonal.css.
export function SeasonalDecor({ theme }: { theme: SeasonalThemeId }) {
  if (theme === "lights") {
    return (
      <div className="seasonal-lights" aria-hidden="true">
        {Array.from({ length: BULBS }, (_, i) => (
          <span key={i} className="seasonal-light">
            <i />
          </span>
        ))}
      </div>
    );
  }
  const drift = DRIFTS[theme];
  if (!drift) return null;
  return (
    <div className={`seasonal-snow${drift.rise ? " rise" : ""}`} aria-hidden="true">
      {Array.from({ length: drift.count }, (_, i) => (
        <span key={i} className="seasonal-flake" style={driftStyle(i, drift)}>
          {drift.glyphs[i % drift.glyphs.length]}
        </span>
      ))}
    </div>
  );
}
