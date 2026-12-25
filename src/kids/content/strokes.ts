/**
 * How each letter is written: strokes in order, each drawn in the direction the hand moves.
 *
 * Every big letter in the app is drawn from these strokes, so the letter a child sees, the
 * demonstration and the line they trace are the same shape. Print (дармал) forms, top to bottom and
 * left to right. Units: capital letters stand on y = 110 and reach y = 10; small letters reach y = 45;
 * tails go to y = 142. Only absolute M, L and C commands are used, so the paths can be measured
 * without a browser. Needs a teacher's check: docs/kids/CONTENT-REVIEW.md.
 */
const CAPITALS: Record<string, string[]> = {
  а: ["M50 10 L16 110", "M50 10 L84 110", "M29 74 L71 74"],
  б: ["M26 10 L26 110", "M26 10 L74 10", "M26 54 L50 54 C86 54 86 110 50 110 L26 110"],
  в: ["M26 10 L26 110", "M26 10 L46 10 C76 10 76 56 46 56 L26 56", "M26 56 L50 56 C86 56 86 110 50 110 L26 110"],
  г: ["M28 10 L28 110", "M28 10 L78 10"],
  д: ["M38 10 C38 50 34 76 22 94", "M38 10 L74 10 L74 94", "M10 118 L10 94 L90 94 L90 118"],
  е: ["M28 10 L28 110", "M28 10 L76 10", "M28 58 L68 58", "M28 110 L76 110"],
  ё: ["M28 10 L28 110", "M28 10 L76 10", "M28 58 L68 58", "M28 110 L76 110", "M38 -10 L38 -9", "M64 -10 L64 -9"],
  ж: ["M12 10 L46 58 L12 110", "M88 10 L54 58 L88 110", "M50 10 L50 110"],
  з: ["M22 26 C32 2 76 4 76 32 C76 52 60 56 44 56 C64 56 82 62 82 84 C82 118 30 118 18 90"],
  и: ["M20 10 L20 110 L80 10 L80 110"],
  й: ["M20 10 L20 110 L80 10 L80 110", "M34 -14 C38 2 62 2 66 -14"],
  к: ["M26 10 L26 110", "M78 10 L28 62", "M44 47 L80 110"],
  л: ["M36 10 C36 70 34 110 10 110", "M36 10 L80 10 L80 110"],
  м: ["M16 10 L16 110", "M16 10 L50 76 L84 10 L84 110"],
  н: ["M22 10 L22 110", "M78 10 L78 110", "M22 58 L78 58"],
  о: ["M50 10 C22 10 10 34 10 60 C10 86 22 110 50 110 C78 110 90 86 90 60 C90 34 78 10 50 10"],
  п: ["M22 10 L22 110", "M22 10 L78 10 L78 110"],
  р: ["M26 10 L26 110", "M26 10 L50 10 C86 10 86 64 50 64 L26 64"],
  с: ["M82 28 C68 2 12 0 12 60 C12 120 68 118 82 92"],
  т: ["M12 10 L88 10", "M50 10 L50 110"],
  у: ["M18 10 L52 72", "M84 10 L52 72 C40 98 34 110 16 108"],
  ү: ["M16 10 L50 60 L50 110", "M84 10 L50 60"],
  ф: ["M50 10 L50 110", "M50 26 C4 26 4 90 50 90 C96 90 96 26 50 26"],
  х: ["M18 10 L82 110", "M82 10 L18 110"],
  ц: ["M20 10 L20 98 L88 98 L88 122", "M74 10 L74 98"],
  ч: ["M22 10 L22 40 C22 68 54 68 76 58", "M76 10 L76 110"],
  ш: ["M12 10 L12 110 L88 110", "M50 10 L50 110", "M88 10 L88 110"],
  щ: ["M10 10 L10 100 L92 100 L92 124", "M45 10 L45 100", "M80 10 L80 100"],
  э: ["M18 28 C32 2 88 0 88 60 C88 120 32 118 18 92", "M44 60 L87 60"],
  ю: ["M14 10 L14 110", "M14 60 L38 60", "M66 10 C46 10 38 34 38 60 C38 86 46 110 66 110 C86 110 94 86 94 60 C94 34 86 10 66 10"],
  я: ["M76 10 L50 10 C14 10 14 62 50 62 L76 62", "M76 10 L76 110", "M50 62 L20 110"],
  ъ: ["M8 10 L34 10 L34 110 L56 110 C92 110 92 56 56 56 L34 56"],
  ы: ["M14 10 L14 110 L32 110 C64 110 64 56 32 56 L14 56", "M86 10 L86 110"],
  ь: ["M28 10 L28 110 L52 110 C88 110 88 56 52 56 L28 56"],
};
CAPITALS["ө"] = [...CAPITALS["о"]!, "M11 60 L89 60"];

/** Small letters that are not simply a smaller capital. */
const SMALL: Record<string, string[]> = {
  а: ["M76 58 C64 40 24 40 24 78 C24 116 64 116 76 98", "M76 45 L76 110"],
  б: ["M76 10 C44 14 24 32 24 76 C24 98 34 110 50 110 C67 110 77 98 77 80 C77 62 67 52 50 52 C36 52 25 62 24 76"],
  е: ["M25 78 L77 78 C77 56 67 45 51 45 C33 45 24 60 24 78 C24 98 35 110 53 110 C63 110 71 106 76 98"],
  р: ["M26 45 L26 142", "M26 60 C38 38 78 38 78 78 C78 116 38 116 26 96"],
  у: ["M22 45 L52 104", "M80 45 L52 104 C44 126 36 142 18 139"],
  ү: ["M22 45 L50 100 L50 142", "M78 45 L50 100"],
  ф: ["M50 10 L50 142", "M50 46 C4 46 4 109 50 109 C96 109 96 46 50 46"],
};
SMALL["ё"] = [...SMALL["е"]!, "M38 22 L38 23", "M64 22 L64 23"];

type Pt = { x: number; y: number };
const mapPath = (d: string, f: (p: Pt) => Pt) =>
  d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => { const p = f({ x: +x, y: +y }); return `${+p.x.toFixed(1)} ${+p.y.toFixed(1)}`; });
const shrink = ({ x, y }: Pt): Pt => ({ x: 50 + (x - 50) * 0.8, y: y > 110 ? 110 + (y - 110) * 0.9 : y < 0 ? 28 + (y + 14) * 0.5 : 45 + (y - 10) * 0.65 });

export type Case = "upper" | "lower";
export function strokesOf(id: string, kase: Case): string[] {
  if (kase === "upper") return CAPITALS[id]!;
  return SMALL[id] ?? CAPITALS[id]!.map((d) => mapPath(d, shrink));
}

/** Points along a stroke, about `gap` units apart, first and last point included. */
export function samples(d: string, gap = 3): Pt[] {
  const dense: Pt[] = [];
  let at: Pt = { x: 0, y: 0 };
  for (const [, cmd, args] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = args!.trim().split(/[\s,]+/).map(Number);
    if (cmd === "M") { at = { x: n[0]!, y: n[1]! }; dense.push(at); continue; }
    const from = at, end = { x: n[n.length - 2]!, y: n[n.length - 1]! };
    for (let i = 1; i <= 60; i++) {
      const t = i / 60, u = 1 - t;
      dense.push(cmd === "L"
        ? { x: from.x * u + end.x * t, y: from.y * u + end.y * t }
        : { x: u ** 3 * from.x + 3 * u * u * t * n[0]! + 3 * u * t * t * n[2]! + t ** 3 * end.x, y: u ** 3 * from.y + 3 * u * u * t * n[1]! + 3 * u * t * t * n[3]! + t ** 3 * end.y });
    }
    at = end;
  }
  const out = [dense[0]!];
  let left = gap;
  for (let i = 1; i < dense.length; i++) {
    left -= Math.hypot(dense[i]!.x - dense[i - 1]!.x, dense[i]!.y - dense[i - 1]!.y);
    if (left <= 0) { out.push(dense[i]!); left = gap; }
  }
  const last = dense[dense.length - 1]!;
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

export const VIEW = "-8 -26 116 176";
