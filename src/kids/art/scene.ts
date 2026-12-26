/** The steppe the app lives in, and the icons on its doors. */
const INK = "#2b2350";
/** Sky, sun, far mountains and grass, for the home screen: drawn wide, cropped by the screen. */
export const steppe = () => `<svg class="scene" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fa9e6"/><stop offset="1" stop-color="#c9eefa"/></linearGradient></defs>
<rect width="1200" height="900" fill="url(#sky)"/>
<g class="s-sun"><circle cx="930" cy="150" r="92" fill="#ffe37a" opacity=".45"/><circle cx="930" cy="150" r="62" fill="#ffd23f"/></g>
<g class="s-cloud" fill="#fff"><path d="M210 190c-46 0-46-60-4-60 2-44 70-50 80-14 30-14 56 8 48 34 34 4 26 40-6 40z"/></g>
<g class="s-cloud two" fill="#fff" opacity=".9"><path d="M640 120c-34 0-34-44-3-44 2-32 52-36 60-10 22-10 42 6 36 25 25 3 19 29-4 29z"/></g>
<path d="M0 520L150 370l90 80 130-150 150 170 120-100 150 130 130-170 160 180 120-90v240H0z" fill="#8fb4dc"/>
<path d="M370 300l-52 60 26 10 24-16 28 24 30-10zM920 330l-46 60 26 6 22-14 26 18 24-4z" fill="#fff"/>
<path d="M0 560c160-90 330-60 480-10s320 50 440-20 200-50 280-30v400H0z" fill="#8ccf6d"/>
<path d="M0 650c200-70 380-30 560 0s420 40 640-50v300H0z" fill="#6dbb55"/>
<path d="M0 760c240-60 460-30 640 0s380 30 560-30v170H0z" fill="#57a645"/>
<g fill="#fff4dc">${[[120, 700], [330, 730], [860, 716], [1040, 690], [610, 850], [260, 850], [960, 850]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6"/><circle cx="${x! + 11}" cy="${y! + 4}" r="6"/><circle cx="${x! + 3}" cy="${y! + 11}" r="6"/><circle cx="${x! + 6}" cy="${y! + 5}" r="5" fill="#ffb921"/>`).join("")}</g>
</svg>`;

/** A ger whose door shows what is inside. `roof` colours the felt edge, `icon` is drawn on the door. */
export const ger = (roof: string, icon: string) => `<svg viewBox="0 0 200 170" class="ger" aria-hidden="true">
<ellipse cx="100" cy="158" rx="94" ry="9" fill="${INK}" opacity=".16"/>
<rect x="92" y="4" width="10" height="26" rx="4" fill="#6d7489"/>
<path d="M12 84h176v66c-54 12-122 12-176 0z" fill="#fffaf0"/><path d="M150 84h38v66c-14 3-28 5-44 7 8-22 10-48 6-73z" fill="#e8dcc2"/>
<path d="M100 20c28 0 72 38 92 66-60 14-124 14-184 0 20-28 64-66 92-66z" fill="${roof}"/><path d="M114 22c26 6 60 38 78 64-20 5-40 8-60 9 4-28-2-56-18-73z" fill="${INK}" opacity=".14"/>
<path d="M82 22h36l7 14c-16 5-34 5-50 0z" fill="#8d5a34"/>
<path d="M8 86c60 14 124 14 184 0" fill="none" stroke="#fff4dc" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 13"/>
<rect x="58" y="78" width="84" height="80" rx="8" fill="#b93d1c"/><rect x="65" y="85" width="70" height="73" rx="5" fill="#f2672a"/>
<g transform="translate(70 92) scale(.6)">${icon}</g></svg>`;

const line = (d: string, w = 8, col = "#fff") => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const svg = (body: string) => `<svg viewBox="0 0 100 100" class="icon" aria-hidden="true">${body}</svg>`;

export const DOORS = {
  letters: line("M12 84L36 16l24 68M20 62h32", 11, "#fff4dc") + line("M88 58c-6-12-26-10-26 7s20 19 26 7M88 48v36", 9, "#ffd23f"),
  games: `<path d="M12 12h34v16c14-8 24 10 12 18 -4 3-8 2-12 0v16H12V46c-14 8-20-14-6-18 2 0 4 0 6 2z" transform="translate(6 0)" fill="#ffd23f"/><path d="M50 50h36v36H50V74c12 6 18-12 6-14-2 0-4 0-6 2z" fill="#fff4dc"/>`,
  stickers: `<path d="M50 8l13 27 30 4-22 21 6 30-27-15-27 15 6-30L7 39l30-4z" fill="#ffd23f"/>`,
  spelling: line("M18 82l8-26L70 12l18 18-44 44z", 8, "#fff4dc") + line("M60 24l16 16", 7, "#fff4dc"),
};

export const ICONS = {
  play: svg(`<path d="M32 18c0-6 6-9 11-6l38 31c5 4 5 10 0 14L43 88c-5 3-11 0-11-6z" fill="#fff"/>`),
  home: svg(`<path d="M50 14c14 0 34 18 42 32H8c8-14 28-32 42-32z" fill="${INK}"/><path d="M14 52h72v32H62V60H38v24H14z" fill="${INK}"/>`),
  back: svg(line("M62 18L30 50l32 32", 14, INK)),
  ear: svg(`<path d="M12 36h16l24-20v68L28 64H12z" fill="${INK}"/>` + line("M66 34c10 10 10 22 0 32M78 22c18 18 18 38 0 56", 8, INK)),
  mute: svg(`<path d="M12 36h16l24-20v68L28 64H12z" fill="${INK}"/>` + line("M66 38l24 24M90 38L66 62", 8, INK)),
  adults: svg(`<circle cx="36" cy="28" r="15" fill="${INK}"/><path d="M8 84c0-26 12-36 28-36s28 10 28 36z" fill="${INK}"/><circle cx="74" cy="46" r="10" fill="${INK}"/><path d="M68 84c2-10 0-16-4-22 14-6 28 2 28 22z" fill="${INK}"/>`),
  eye: svg(`<path d="M6 50c22-34 66-34 88 0-22 34-66 34-88 0z" fill="#fff"/><circle cx="50" cy="50" r="17" fill="#2f86d6"/><circle cx="50" cy="50" r="8" fill="${INK}"/><circle cx="45" cy="44" r="4" fill="#fff"/>`),
  pencil: svg(`<g transform="rotate(45 50 50)"><rect x="38" y="4" width="24" height="60" fill="#ffd23f"/><rect x="52" y="4" width="10" height="60" fill="#ffb921"/><rect x="38" y="2" width="24" height="11" rx="4" fill="#f0708a"/><path d="M38 64h24L50 94z" fill="#ffe3b5"/><path d="M45 81h10l-5 13z" fill="${INK}"/></g>`),
  lens: svg(line("M64 64l24 24", 13, "#8d5a34") + `<circle cx="42" cy="42" r="30" fill="#d7f1fd" stroke="#2f86d6" stroke-width="9"/><path d="M26 38c3-8 9-12 16-12" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none"/>`),
  listen: svg(`<path d="M18 62C10 28 32 10 50 10s40 18 32 52" fill="none" stroke="#2f86d6" stroke-width="9" stroke-linecap="round"/><rect x="8" y="50" width="22" height="36" rx="10" fill="#f2672a"/><rect x="70" y="50" width="22" height="36" rx="10" fill="#f2672a"/>`),
  blocks: svg(`<rect x="8" y="50" width="40" height="40" rx="7" fill="#d93a6a"/><rect x="52" y="50" width="40" height="40" rx="7" fill="#2f86d6"/><rect x="30" y="8" width="40" height="40" rx="7" fill="#ffb921"/>`),
  star: svg(`<path d="M50 6l13 28 31 4-23 21 6 31-27-15-27 15 6-31L6 38l31-4z" fill="#ffc629"/><path d="M50 6l13 28 31 4-23 21 6 31-27-15z" fill="#ffae17"/>`),
  feed: svg(`<path d="M50 34C36 22 14 30 14 54c0 22 16 38 27 36 5-1 13-1 18 0 11 2 27-14 27-36 0-24-22-32-36-20z" fill="#e8412f"/><path d="M56 26c4-12 18-14 26-10-3 10-15 16-26 10z" fill="#5da336"/>` + line("M50 34c0-9 2-13 5-18", 5, "#6b4226")),
  pairs: svg(`<rect x="8" y="20" width="46" height="62" rx="8" fill="#2f86d6" transform="rotate(-10 31 51)"/><rect x="44" y="18" width="46" height="62" rx="8" fill="#fff4dc" stroke="#ffb921" stroke-width="6" transform="rotate(8 67 49)"/>`),
  hunt: svg(`<path d="M10 88c0-40 20-52 40-52s40 12 40 52z" fill="#5db56a"/><path d="M50 36c20 0 40 12 40 52H62c4-20 0-40-12-52z" fill="#37804a"/><circle cx="38" cy="62" r="7" fill="#fff"/><circle cx="62" cy="62" r="7" fill="#fff"/><circle cx="39" cy="63" r="3.500" fill="${INK}"/><circle cx="61" cy="63" r="3.500" fill="${INK}"/>`),
  strips: svg(`<rect x="6" y="14" width="26" height="72" rx="5" fill="#ffb921"/><rect x="37" y="22" width="26" height="72" rx="5" fill="#d93a6a"/><rect x="68" y="6" width="26" height="72" rx="5" fill="#2f86d6"/>`),
};
