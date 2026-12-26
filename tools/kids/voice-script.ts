/**
 * The script a person reads to record the app's voice: numbered pages, one phone recording per page.
 *   node tools/kids/voice-script.ts [folder]      writes script.html (print it) and docs/kids/voice-script.json
 * The JSON is what import-voice.ts cuts by: keep the one the speaker read from, even if the app's
 * content changes later.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { letter } from "../../src/kids/content/alphabet.ts";
import { allClips, type Clip } from "../../src/kids/content/speech.ts";

export interface Line { file: string; text: string; /** Shown beside the text, not read. */ hint?: string }
export interface Page { page: number; kind: Clip["kind"]; lines: Line[] }

/** What the computer voice does worst comes first, so even a half-finished recording helps. */
const PARTS: { kind: Clip["kind"]; title: string; how: string; size: number }[] = [
  { kind: "sound", title: "Авиа", size: 17, how: "Үсгийн нэрийг биш, авиаг нь богино, цэвэр хэлнэ үү. Жишээ нь «м» гэнэ, «эм» гэхгүй. Баруун талын үг бол жишээ. Түүнийг уншихгүй." },
  { kind: "name", title: "Үсгийн нэр", size: 18, how: "Үсгийн нэрийг хичээл дээр хэлдэг шигээ хэлнэ үү." },
  { kind: "syllable", title: "Үе", size: 18, how: "Хоёр үсгийг нийлүүлж хэлнэ үү." },
  { kind: "word", title: "Үг", size: 18, how: "Үг бүрийг тод, удаан хэлнэ үү." },
  { kind: "line", title: "Өгүүлбэр", size: 14, how: "Хүүхэдтэй ярьж байгаа юм шиг дулаан уншина уу. Нэг мөрөнд хэд хэдэн өгүүлбэр байвал дараалуулан уншина." },
];

export function pages(): Page[] {
  const out: Page[] = [];
  for (const { kind, size } of PARTS) {
    const lines = allClips().filter((c) => c.kind === kind).map((c): Line => {
      const id = c.id.split(":")[1]!;
      if (kind === "sound") return { file: c.file, text: id, hint: letter(id).words[0]! };
      if (kind === "name") return { file: c.file, text: c.text, hint: letter(id).upper };
      return { file: c.file, text: c.text };
    });
    for (let i = 0; i < lines.length; i += size) out.push({ page: out.length + 1, kind, lines: lines.slice(i, i + size) });
  }
  return out;
}

export const RULES = [
  "Чимээгүй өрөөнд, утасныхаа дуу бичигчээр бичнэ үү. Утсаа амнаасаа хорин см орчим зайд барина.",
  "Хуудас бүрийг тусад нь бичнэ. Файлын нэр нь хуудасны дугаар байна: 1, 2, 3.",
  "Мөрийн дугаарыг уншихгүй. Зөвхөн том үсгээр бичсэнийг уншина.",
  "Мөр бүрийн дараа дотроо хоёр хүртэл тоолоод, дараагийн мөрийг уншина.",
  "Алдвал тэр хуудсыг эхнээс нь дахин бичнэ үү.",
  "Зургаан настай хүүхэдтэй ярьж байгаа юм шиг удаан, тод, дулаан уншина уу.",
];

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** The app's own font inside the page, so it prints the same everywhere. */
export const fonts = () => (readFileSync(join(ROOT, "src", "kids", "app", "kids.css"), "utf8").match(/@font-face\s*\{[^}]*\}/g) ?? []).join("\n")
  .replace(/url\(["']?(?:[^"')]*\/)?([^"'/)]+\.woff2)["']?\)/g, (_, f: string) => `url(data:font/woff2;base64,${readFileSync(join(ROOT, "src", "kids", "fonts", f)).toString("base64")})`);

export const printCss = () => `${fonts()}
@page { size: A4; margin: 16mm 18mm; } * { box-sizing: border-box; }
body { font: 15px/1.5 "Andika", "Noto Sans", "DejaVu Sans", sans-serif; color: #1d1a33; margin: 0; }
section { break-after: page; } section:last-child { break-after: auto; } h1 { font-size: 30px; margin: 0 0 6px; } h2 { font-size: 24px; margin: 0 0 4px; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 3px solid #f2672a; margin-bottom: 8px; }
.no { font-size: 24px; font-weight: 700; } ol.rules li { margin: 10px 0; font-size: 18px; } p.how { margin: 0 0 8px; }
table { width: 100%; border-collapse: collapse; } td { border-bottom: 1px solid #ccc6da; padding: 5px 6px; } td:first-child { width: 42px; color: #6a6580; }
td.t { font-size: 23px; font-weight: 700; line-height: 1.3; } .line td.t { font-size: 20px; } td.h { width: 32%; color: #6a6580; text-align: right; }
.sign p { font-size: 18px; margin: 34px 0; }`;
export const table = (p: Page): string => `<table>${p.lines.map((l, i) => `<tr><td>${i + 1}</td><td class="t">${l.text}</td>${l.hint ? `<td class="h">${l.hint}</td>` : ""}</tr>`).join("")}</table>`;
export const howTo = (kind: Page["kind"]) => PARTS.find((p) => p.kind === kind)!;

export function html(all: Page[]): string {
  return `<!doctype html><html lang="mn"><head><meta charset="utf-8"><title>Дуу бичих хуудас</title><style>
${printCss()}
</style></head><body>
<section><h1>Ботгод дуу хоолойгоо өгнө үү</h1><p style="font-size:18px">Нийт ${all.length} хуудас, ${all.reduce((n, p) => n + p.lines.length, 0)} мөр. Ойролцоогоор нэг цаг болно.</p><ol class="rules">${RULES.map((r) => `<li>${r}</li>`).join("")}</ol></section>
${all.map((p) => `<section class="${p.kind}"><header><h2>${howTo(p.kind).title}</h2><span class="no">${p.page}-р хуудас</span></header><p class="how">${howTo(p.kind).how}</p>${table(p)}</section>`).join("\n")}
<section class="sign"><h2>Зөвшөөрөл</h2><p>Миний уншсан бичлэгийг «Зөв бичье!» тоглоомд болон түүний дараагийн хувилбаруудад ашиглахыг зөвшөөрч байна.</p><p>Нэр: ______________________________</p><p>Гарын үсэг: ________________________</p><p>Огноо: ____________________________</p></section>
</body></html>`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2] ?? join(ROOT, "dist", "voice-script");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "script.html"), html(pages()));
  writeFileSync(join(ROOT, "docs", "kids", "voice-script.json"), `${JSON.stringify(pages(), null, 1)}\n`);
  console.log(`${pages().length} pages ->`, join(out, "script.html"));
}
