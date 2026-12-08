import { useState, type CSSProperties } from "react";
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
  // Lighter snow than Christmas: the paint can is the show here.
  homealone: { glyphs: ["❄"], count: 14 },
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

function PaintCan({ className }: { className: string }) {
  return (
    <div className={`seasonal-swing ${className}`}>
      <span className="seasonal-rope" />
      <span className="seasonal-can" />
    </div>
  );
}

const INTRO_SNOW: Drift = { glyphs: ["❄"], colors: ["#FFFFFF"], count: 26 };
// Where the house's windows sit, as centres across its front.
const WINDOW_COLUMNS = [100, 150, 200, 250, 300];

// Home Alone's opening scene, over the whole window for about seven
// seconds: night falls, the house comes up out of the snow and its windows
// light one by one, two paint cans swing across from either side, then the
// scream and the line. It fades out to the app in its theme, and says when
// it has, so it can be taken away. Our own drawing: nothing from the film.
function HomeAloneIntro({ onDone }: { onDone: () => void }) {
  const windows = [
    ...WINDOW_COLUMNS.map((x) => ({ x, y: 112 })),
    // The door takes the middle of the ground floor.
    ...WINDOW_COLUMNS.filter((x) => x !== 200).map((x) => ({ x, y: 154 })),
  ];
  return (
    <div
      className="seasonal-intro"
      aria-hidden="true"
      // The animations inside end too, and those bubble up to here.
      onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}
    >
      {Array.from({ length: INTRO_SNOW.count }, (_, i) => (
        <span key={i} className="seasonal-flake" style={driftStyle(i, INTRO_SNOW)}>
          ❄
        </span>
      ))}
      <svg className="seasonal-house" viewBox="0 0 400 220" preserveAspectRatio="xMidYMax meet">
        {/* Fir trees either side */}
        <path d="M38 200 L58 150 L50 150 L64 118 L78 150 L70 150 L90 200 Z" fill="#12402F" />
        <path d="M310 200 L330 150 L322 150 L336 118 L350 150 L342 150 L362 200 Z" fill="#12402F" />
        <path d="M56 136 L64 118 L72 136 Z M328 136 L336 118 L344 136 Z" fill="#E8F0FA" />
        {/* Chimney, roof and the snow lying on them */}
        <rect x="268" y="46" width="22" height="44" fill="#5B231B" />
        <rect x="265" y="42" width="28" height="7" rx="3" fill="#E8F0FA" />
        <path d="M52 102 L200 40 L348 102 Z" fill="#1B2A44" />
        <path d="M52 102 L200 40 L348 102" fill="none" stroke="#E8F0FA" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
        {/* The front of the house */}
        <rect x="70" y="100" width="260" height="100" fill="#6B2A20" />
        <circle cx="200" cy="78" r="9" className="seasonal-window" style={{ animationDelay: "2.3s" }} />
        {windows.map((w, i) => (
          <g key={`${w.x}-${w.y}`}>
            <rect
              x={w.x - 13}
              y={w.y}
              width="26"
              height="28"
              className="seasonal-window"
              style={{ animationDelay: `${(1 + ((i * 4) % 9) * 0.14).toFixed(2)}s` }}
            />
            <path
              d={`M${w.x} ${w.y} v28 M${w.x - 13} ${w.y + 14} h26`}
              stroke="#3A1712"
              strokeWidth="1.5"
            />
          </g>
        ))}
        {/* Front door, with its wreath */}
        <rect x="186" y="150" width="28" height="50" fill="#A3211B" />
        <circle cx="200" cy="166" r="7" fill="none" stroke="#1F6B45" strokeWidth="4" />
        <circle cx="200" cy="173" r="2" fill="#D0453B" />
        {/* Snow on the ground */}
        <ellipse cx="200" cy="212" rx="230" ry="20" fill="#E8F0FA" />
      </svg>
      <PaintCan className="big intro-a" />
      <PaintCan className="big intro-b" />
      <div className="seasonal-intro-shout">
        <span className="seasonal-intro-face">😱</span>
        <span className="seasonal-intro-line">Merry Christmas, you filthy animals!</span>
      </div>
    </div>
  );
}

// What a seasonal theme draws over the app, beyond its colours. All of it
// ignores the pointer, so nothing under it is harder to click; styled in
// src/seasonal.css. `intro` is set when the theme has just been turned on
// from the search, for a theme with an opening scene to play it once.
export function SeasonalDecor({ theme, intro = false }: { theme: SeasonalThemeId; intro?: boolean }) {
  const [introDone, setIntroDone] = useState(false);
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
    <>
      <div className={`seasonal-snow${drift.rise ? " rise" : ""}`} aria-hidden="true">
        {Array.from({ length: drift.count }, (_, i) => (
          <span key={i} className="seasonal-flake" style={driftStyle(i, drift)}>
            {drift.glyphs[i % drift.glyphs.length]}
          </span>
        ))}
      </div>
      {/* Home Alone: a paint can on a long rope, hung from the top of the
          window, that swings right across it every so often. */}
      {theme === "homealone" && (
        <div className="seasonal-scene" aria-hidden="true">
          <PaintCan className="big" />
        </div>
      )}
      {theme === "homealone" && intro && !introDone && (
        <HomeAloneIntro onDone={() => setIntroDone(true)} />
      )}
    </>
  );
}
