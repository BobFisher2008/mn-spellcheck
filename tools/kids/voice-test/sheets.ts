/** What is printed for the narrator test: the two speakers' pages, the guide for the adult, the parents' permission. */
import { allClips } from "../../../src/kids/content/speech.ts";
import { howTo, pages, printCss, RULES, table, type Page } from "../voice-script.ts";
import { BANDS, LINES, NAME, needed, SETS, VOICES, type Voice } from "./plan.ts";

export const TEST_PAGE = 20;
/** Page 1 of the real script, and one page of lines the test needs. All of it is real app text. */
export function testPages(): Page[] {
  const clips = new Map(allClips().map((c) => [c.id, c]));
  const ids = [...LINES, ...SETS.flatMap((s) => s.words.map((w) => `word:${w}`))];
  return [pages()[0]!, { page: TEST_PAGE, kind: "line", lines: ids.map((id) => { const c = clips.get(id)!; return { file: c.file, text: c.text }; }) }];
}

const doc = (title: string, body: string) => `<!doctype html><html lang="mn"><head><meta charset="utf-8"><title>${title}</title><style>
${printCss()}
h3 { font-size: 18px; margin: 12px 0 3px; } .text p, .text li { font-size: 15.5px; } .text p { margin: 8px 0; } .text li { margin: 3px 0; } .text .sign p { font-size: 18px; margin: 28px 0; } .text ol, .text ul { margin: 0; padding-left: 26px; } .need td, .need th { font-size: 16px; text-align: center; font-weight: 400; border-bottom: 1px solid #ccc6da; padding: 5px; } .need td:first-child { width: auto; color: inherit; }
</style></head><body>${body}</body></html>`;
const sign = (...lines: string[]) => lines.map((l) => `<p>${l}: ______________________________</p>`).join("");

function speaker(v: Voice): string {
  const me = NAME[v], how = (p: Page) => (p.page === TEST_PAGE
    ? { title: "Туршилтын хуудас", how: "Эхний арван нэгэн мөрийг хүүхэдтэй ярьж байгаа юм шиг дулаан уншина уу. Үлдсэн найман үгийг тод, удаан хэлнэ үү." } : howTo(p.kind));
  return `<section><header><h1>Аль хоолой вэ?</h1><span class="no">Уншигч ${me}</span></header>
<p style="font-size:18px">Хүүхдүүд аль хоолойтой дахин тоглохыг хүсдэгийг мэдэх гэж байна. Хоёр хүн яг ижил хоёр хуудсыг уншина. Сайн, муу хоолойг шалгаж байгаа юм биш. Нийт арван минут орчим болно.</p><ol class="rules">${[
    `Хоёр хуудсыг тусад нь бичнэ. Файлын нэр: <b>${me}1</b> ба <b>${me}${TEST_PAGE}</b>.`, RULES[0]!, "Боломжтой бол хоёр хүн нэг утсаар, нэг өрөөнд бичнэ.",
    "Өөрийнхөө ердийн хоолойгоор, дулаан, баяртай уншина уу. Хүүхдийн хоолой дуурайхгүй, хоолойгоо зориуд бүдүүрүүлэхгүй.", RULES[2]!, RULES[3]!, RULES[4]!].map((r) => `<li>${r}</li>`).join("")}</ol></section>
${testPages().map((p) => `<section class="${p.kind}"><header><h2>${how(p).title}</h2><span class="no">${me}${p.page}</span></header><p class="how">${how(p).how}</p>${table(p)}</section>`).join("\n")}
<section class="sign"><header><h2>Зөвшөөрөл</h2><span class="no">Уншигч ${me}</span></header><p>Миний бичлэгийг хүүхдүүдэд аль хоолой таалагдахыг мэдэх туршилтад ашиглахыг зөвшөөрч байна. Намайг сонгоогүй бол туршилтын дараа бичлэгийг минь устгана.</p>
<p>☐ Намайг сонговол бичлэгийг минь «Зөв бичье!» тоглоомд болон түүний дараагийн хувилбаруудад ашиглаж болно.</p>${sign("Нэр", "Гарын үсэг", "Огноо")}</section>`;
}
export const speakers = (): string => doc("Туршилтын бичлэг", VOICES.map(speaker).join("\n"));

const list = (tag: "ol" | "ul", items: string[]) => `<${tag}>${items.map((x) => `<li>${x}</li>`).join("")}</${tag}>`;
const SIZES = [12, 16, 20, 24, 30];
export const guide = (): string => doc("Туршилтын заавар", `<section class="text"><header><h2>Туршилт явуулах заавар</h2></header>
<h3>Бэлтгэл</h3>${list("ul", [
  "Эцэг эхээс нь зөвшөөрлийн хуудас авна.",
  `Хамгийн багадаа 24 хүүхэд оролцуулна: ${BANDS.map(([a, b]) => `${a}–${b}`).join(", ")} насны бүлэг бүрд 8 хүүхэд. Охин, хүүг тэнцүү авна.`,
  "Туршилтын файлыг компьютер эсвэл Android таблет дээр Chrome хөтчөөр нээнэ.",
  "Бүх хүүхдэд нэг төхөөрөмж хэрэглэнэ. Дууны чангыг эхлэхээс өмнө тохируулаад дахин бүү өөрчлөөрэй.",
  "Чимээгүй өрөөнд нэг нэгээр нь тоглуулна. Дараагийн хүүхэд харж, сонсохгүй байх ёстой."])}
<h3>Явц</h3>${list("ol", [
  "Насыг нь, охин эсвэл хүү гэдгийг нь сонгоод «Эхлэх» товчийг дарна.",
  "Хүүхдэд ингэж хэлнэ: «Хоёр Ботго чамтай тоглоно. Болихыг хүсвэл надад хэлээрэй.»",
  "Хүүхэд өөрөө тоглоно. Хариултыг нь бүү хэлж өгөөрэй. Улбар шар сумыг анзаарахгүй бол зааж өгч болно.",
  "Хоёр Ботго хамт гарч ирээд ээлжлэн мэндэлнэ. Дараа нь асууна: «Аль Ботготой тоглох вэ?» Хүүхэд дөрвөн удаа сонгоно. Өөр юу ч бүү хэлээрэй.",
  "Хүүхэд уйдвал баруун дээд талын ✕ товчийг дарж зогсооно.",
  "Өдөр бүр хуудсыг хаахаас өмнө «Дүн харах», «Хуулах» товчийг дарж, дүнг хадгална."])}
<h3>Анхаарах зүйл</h3>${list("ul", ["Хоолойг эрэгтэй, эмэгтэй, багш гэж бүү нэрлээрэй. Ботгыг ороолтынх нь өнгөөр ялгана.", "Аль нэгийг нь бүү магтаарай, бүү заагаарай.", "Хүүхдийн сонголтыг зөв, буруу гэж бүү хэлээрэй."])}
<h3>Яаж шийдэх вэ</h3><p>Энэ дүрмийг туршилт эхлэхээс өмнө тохирно. Хоёр хоолойг тэнцүү сонгосон хүүхдийг тооцохгүй.</p>
<table class="need"><tr><th>Хүүхдийн тоо</th>${SIZES.map((n) => `<td>${n}</td>`).join("")}</tr><tr><th>Нэг хоолойг сонгох ёстой</th>${SIZES.map((n) => `<td>${needed(n)}</td>`).join("")}</tr></table>
<p>Энэ тоонд хүрвэл тэр хоолойг сонгоно. Хүрэхгүй бол ялгаа тодорхой биш гэсэн үг: бүх мөрийг бичихэд бэлэн хүнийг сонгоно. Охид нэгийг, хөвгүүд нөгөөг нь сонгож байвал хоёр хоолойг зэрэг тоглоомд оруулахыг бодно.</p></section>
<section class="text"><header><h2>Эцэг эхийн зөвшөөрөл</h2></header>
<p>Бид «Зөв бичье!» тоглоомд ямар хоолой тохирохыг хүүхдүүдээс мэдэх гэж байна. Таны хүүхэд таблет эсвэл утсан дээр таван минут орчим тоглоно. Тоглож байхдаа хоёр хүний хоолойг сонсоод, алинтай нь дахин тоглохоо сонгоно.</p>
<p>Бид хүүхдийн насыг, охин эсвэл хүү гэдгийг нь, тоглоом доторх сонголтыг нь л тэмдэглэнэ. Хүүхдийн нэрийг тоглоомд оруулахгүй, дуу хоолойг нь бичихгүй, зургийг нь авахгүй. Хүүхэд хүссэн үедээ болино.</p>
<p>Энэ хуудсыг туршилтын дүнгээс тусад нь хадгална.</p><p>Хүүхдээ оролцуулахыг зөвшөөрч байна.</p><div class="sign">${sign("Хүүхдийн нэр", "Эцэг эхийн нэр", "Гарын үсэг", "Огноо")}</div></section>`);
