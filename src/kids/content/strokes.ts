/**
 * How each letter is written: strokes in order, each drawn in the direction the hand moves.
 *
 * Every big letter in the app is drawn from these strokes, so the letter a child sees, the
 * demonstration and the line they trace are the same shape. Print (дармал) forms, top to bottom and
 * left to right. Units: capital letters stand on y = 110 and reach y = 10; small letters reach y = 45;
 * tails go to y = 134 (д, ц, щ) or 140 (р, у, ү, ф). The proportions follow printed type, compared with
 * seven typefaces: д, ц, щ stand on the line and only their tails hang below it. Only absolute M, L and
 * C commands are used, so the paths can be measured without a browser. Needs a teacher's check:
 * docs/kids/CONTENT-REVIEW.md.
 */
const CAPITALS: Record<string, string[]> = {
  а: ["M50 10 L16 110", "M50 10 L84 110", "M29 74 L71 74"],
  б: ["M26 10 L26 110", "M26 10 L74 10", "M26 54 L50 54 C86 54 86 110 50 110 L26 110"],
  в: ["M26 10 L26 110", "M26 10 L46 10 C76 10 76 56 46 56 L26 56", "M26 56 L50 56 C86 56 86 110 50 110 L26 110"],
  г: ["M28 10 L28 110", "M28 10 L78 10"],
  д: ["M37 10 C37 58 34 92 22 110", "M37 10 L74 10 L74 110", "M12 134 L12 110 L88 110 L88 134"],
  е: ["M28 10 L28 110", "M28 10 L76 10", "M28 58 L68 58", "M28 110 L76 110"],
  ё: ["M28 10 L28 110", "M28 10 L76 10", "M28 58 L68 58", "M28 110 L76 110", "M38 -15 L38 -14", "M64 -15 L64 -14"],
  ж: ["M5 10 L46 58 L3 110", "M95 10 L54 58 L97 110", "M50 10 L50 110"],
  з: ["M22 26 C28 15 37 10 48 10 C64 10 75 19 75 33 C75 47 64 56 46 56 C66 56 81 65 81 83 C81 99 67 110 48 110 C34 110 24 104 18 92"],
  и: ["M20 10 L20 110 L80 10 L80 110"],
  й: ["M20 10 L20 110 L80 10 L80 110", "M32 -23 C37 -7 63 -7 68 -23"],
  к: ["M26 10 L26 110", "M78 10 L28 62", "M44 47 L80 110"],
  л: ["M36 10 C36 70 34 110 10 110", "M36 10 L80 10 L80 110"],
  м: ["M12 10 L12 110", "M12 10 L50 98 L88 10 L88 110"],
  н: ["M22 10 L22 110", "M78 10 L78 110", "M22 58 L78 58"],
  о: ["M50 10 C30.7 10 15 32.4 15 60 C15 87.6 30.7 110 50 110 C69.3 110 85 87.6 85 60 C85 32.4 69.3 10 50 10"],
  п: ["M22 10 L22 110", "M22 10 L78 10 L78 110"],
  р: ["M26 10 L26 110", "M26 10 L50 10 C86 10 86 64 50 64 L26 64"],
  с: ["M82 29 C75 17 64 10 52 10 C30 10 14 32 14 60 C14 88 30 110 52 110 C64 110 75 103 82 91"],
  т: ["M12 10 L88 10", "M50 10 L50 110"],
  у: ["M18 10 L52 74", "M82 10 L51 76 C42 95 36 110 20 110"],
  ү: ["M16 10 L50 60 L50 110", "M84 10 L50 60"],
  ф: ["M50 10 L50 110", "M50 25 C29.6 25 13 39.8 13 58 C13 76.2 29.6 91 50 91 C70.4 91 87 76.2 87 58 C87 39.8 70.4 25 50 25"],
  х: ["M18 10 L82 110", "M82 10 L18 110"],
  ц: ["M18 10 L18 110 L92 110 L92 134", "M74 10 L74 110"],
  ч: ["M20 10 L20 40 C20 67 50 68 76 60", "M76 10 L76 110"],
  ш: ["M8 10 L8 110 L92 110", "M50 10 L50 110", "M92 10 L92 110"],
  щ: ["M4 10 L4 110 L95 110 L95 134", "M41 10 L41 110", "M78 10 L78 110"],
  э: ["M18 29 C25 17 36 10 48 10 C70 10 86 32 86 60 C86 88 70 110 48 110 C36 110 25 103 18 91", "M42 60 L86 60"],
  ю: ["M8 10 L8 110", "M8 60 L35 60", "M66 10 C48.9 10 35 32.4 35 60 C35 87.6 48.9 110 66 110 C83.1 110 97 87.6 97 60 C97 32.4 83.1 10 66 10"],
  я: ["M76 10 L50 10 C14 10 14 62 50 62 L76 62", "M76 10 L76 110", "M50 62 L20 110"],
  ъ: ["M8 10 L34 10 L34 110 L56 110 C92 110 92 56 56 56 L34 56"],
  ы: ["M14 10 L14 110 L32 110 C64 110 64 56 32 56 L14 56", "M86 10 L86 110"],
  ь: ["M28 10 L28 110 L52 110 C88 110 88 56 52 56 L28 56"],
};
CAPITALS["ө"] = [...CAPITALS["о"]!, "M15 60 L85 60"];

type Pt = { x: number; y: number };
const mapPath = (d: string, f: (p: Pt) => Pt) =>
  d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => { const p = f({ x: +x, y: +y }); return `${+p.x.toFixed(1)} ${+p.y.toFixed(1)}`; });
const shrink = ({ x, y }: Pt): Pt => ({ x: 50 + (x - 50) * 0.8, y: y > 110 ? 110 + (y - 110) * 0.9 : 45 + (y - 10) * 0.65 });

/** Small letters that are not simply a smaller capital. */
const SMALL: Record<string, string[]> = {
  а: ["M76 62 C70 51 61 45 50 45 C35 45 24 59 24 77.5 C24 96 35 110 50 110 C61 110 70 104 76 93", "M76 45 L76 110"],
  б: ["M76 10 C44 14 24 32 24 76 C24 98 34 110 50 110 C67 110 77 98 77 80 C77 62 67 52 50 52 C36 52 25 62 24 76"],
  е: ["M25 78 L77 78 C77 56 67 45 51 45 C33 45 24 60 24 78 C24 98 35 110 53 110 C63 110 71 106 76 98"],
  р: ["M26 45 L26 140", "M26 62 C32 51 41 45 52 45 C67 45 78 59 78 77.5 C78 96 67 110 52 110 C41 110 32 104 26 93"],
  у: ["M24 45 L51 106", "M76 45 L50 109 C43 126 36 139 22 139"],
  ү: ["M22 45 L50 100 L50 140", "M78 45 L50 100"],
  ф: ["M50 10 L50 140", "M50 45 C31.8 45 17 59.6 17 77.5 C17 95.4 31.8 110 50 110 C68.2 110 83 95.4 83 77.5 C83 59.6 68.2 45 50 45"],
};
SMALL["ё"] = [...SMALL["е"]!, "M38 20 L38 21", "M64 20 L64 21"];
SMALL["й"] = [...CAPITALS["и"]!.map((d) => mapPath(d, shrink)), "M34 13 C39 27 61 27 66 13"];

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

/** The frame every letter is drawn in; the headroom is for й. */
export const VIEW = "-8 -34 116 184";
