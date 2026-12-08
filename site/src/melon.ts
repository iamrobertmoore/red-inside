// The drawn melon: one outline, used for the whole skin and the cut cross-section.
// All geometry lives in a 700 x 500 box; the stage scales it.

const OUTLINE =
  "M 34 252 C 30 120 190 34 352 30 C 526 26 668 110 668 248 C 670 392 520 474 350 472 C 182 470 38 386 34 252 Z";

/** A seeded pseudo-random sequence, so the melon looks the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Wavy darker bands running end to end, the way a lying watermelon's stripes do. */
function stripes(): string {
  const r = rng(11);
  const bands: string[] = [];
  for (let i = 0; i < 9; i++) {
    const y = 28 + i * 56 + (r() - 0.5) * 10;
    const w = 20 + r() * 14;
    const top: string[] = [];
    const bottom: string[] = [];
    for (let x = 0; x <= 700; x += 35) {
      const wob = Math.sin(x / 48 + i * 1.7) * 7 + (r() - 0.5) * 6;
      // bands bow with the melon's curvature
      const bow = ((y - 250) / 250) * Math.sin((x / 700) * Math.PI) * -26;
      top.push(`${x},${(y + wob + bow).toFixed(1)}`);
      bottom.unshift(`${x},${(y + wob + bow + w + Math.sin(x / 31 + i) * 4).toFixed(1)}`);
    }
    bands.push(`<polygon points="${top.join(" ")} ${bottom.join(" ")}"/>`);
  }
  return bands.join("");
}

export function skinSvg(id: string): string {
  return `<svg class="melon-svg" viewBox="0 0 700 500" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <defs>
    <clipPath id="${id}-clip"><path d="${OUTLINE}"/></clipPath>
    <radialGradient id="${id}-light" cx="34%" cy="26%" r="78%">
      <stop offset="0" stop-color="#e9f5c9" stop-opacity=".42"/>
      <stop offset=".45" stop-color="#e9f5c9" stop-opacity="0"/>
      <stop offset="1" stop-color="#051a0c" stop-opacity=".55"/>
    </radialGradient>
  </defs>
  <path d="${OUTLINE}" fill="#6f9f43"/>
  <g clip-path="url(#${id}-clip)" fill="#1d4f27">${stripes()}</g>
  <path d="${OUTLINE}" fill="url(#${id}-light)"/>
  <path d="${OUTLINE}" fill="none" stroke="#0b2612" stroke-width="3"/>
  <ellipse cx="664" cy="252" rx="7" ry="10" fill="#4d3a1c"/>
</svg>`;
}

/** The cross-section: dark rind, pale pith, red flesh, seeds kept clear of the text band. */
export function fleshSvg(): string {
  const r = rng(5);
  const seeds: string[] = [];
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2;
    const ring = 0.72 + r() * 0.16;
    const x = 351 + Math.cos(a) * 300 * ring;
    const y = 251 + Math.sin(a) * 205 * ring;
    if (Math.abs(y - 250) < 70) continue; // keep the band behind the words clear
    const rot = (a * 180) / Math.PI + 90 + (r() - 0.5) * 30;
    seeds.push(`<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)})" d="M0 -9 C 5 -4 5 5 0 8 C -5 5 -5 -4 0 -9 Z"/>`);
  }
  return `<svg class="melon-svg" viewBox="0 0 700 500" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="flesh-g" cx="50%" cy="50%" r="62%">
      <stop offset="0" stop-color="#ef4d55"/>
      <stop offset=".7" stop-color="#e2363f"/>
      <stop offset="1" stop-color="#c9283a"/>
    </radialGradient>
  </defs>
  <path d="${OUTLINE}" fill="#1d4f27"/>
  <path d="${OUTLINE}" fill="#eef3d8" transform="translate(17 12) scale(.952)"/>
  <path d="${OUTLINE}" fill="url(#flesh-g)" transform="translate(40 29) scale(.886)"/>
  <g fill="#1a1210">${seeds.join("")}</g>
</svg>`;
}
