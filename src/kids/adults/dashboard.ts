/** For parents and teachers: what the child knows, what to practise, and settings. Behind a small sum. */
import { VOICE } from "../content/voice.ts";
import { ICONS } from "../art/scene.ts";
import { get, reset, today, update } from "../app/state.ts";
import { letter, ORDER, VALLEYS } from "../content/alphabet.ts";
import { accuracy, dueLetters, metLetters, needsPractice, nextNew, status, type Skill } from "../core/mastery.ts";
import { MAX_SHAKY } from "../core/lesson.ts";
import type { Activity } from "../core/store.ts";
import { LEVELS } from "../spelling/levels.ts";
import { readSpelling } from "../spelling/spelling.ts";
import { button, h } from "../ui/dom.ts";

const percent = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);
const names = (ids: readonly string[]) => ids.map((id) => letter(id).upper).join(", ");
const bar = (label: string, value: number | null, note = "") =>
  `<div class="meter"><span>${label}</span><div><i style="width:${Math.round((value ?? 0) * 100)}%"></i></div><b>${percent(value)}</b>${note ? `<small>${note}</small>` : ""}</div>`;

export function mountDashboard(root: HTMLElement, back: () => void): void {
  const page = h("section", "adults");
  root.append(page);
  const top = () => { const t = h("header", "bar"); t.append(button("round", ICONS.home, "Нүүр", back), h("h1", "", "Эцэг эх, багш нарт")); return t; };

  // Not a lock, only a step a six-year-old will not take by accident
  const a = 6 + Math.floor(Math.random() * 4), b = 6 + Math.floor(Math.random() * 4);
  const gate = h("form", "gate", `<label for="sum">Насанд хүрэгчид зориулсан хэсэг. Хариуг бичнэ үү.</label><p class="sum">${a} × ${b} =</p><input id="sum" inputmode="numeric" autocomplete="off" maxlength="3"><button class="btn">Нээх</button>`);
  gate.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = gate.querySelector("input")!;
    if (Number(input.value) === a * b) draw(); else { input.value = ""; input.focus(); }
  });
  page.append(top(), gate);

  function draw() {
    const k = get(), all = k.letters, met = metLetters(all);
    const by = (s: string) => ORDER.filter((id) => status(all, id) === s);
    const learned = [...by("known"), ...by("mastered")];
    const weak = needsPractice(all), due = dueLetters(all, today()), next = nextNew(all);
    const shaky = by("learning").filter((id) => all[id]!.met < today());
    const week = Array.from({ length: 7 }, (_, i) => k.days.find((d) => d.day === today() - 6 + i));
    const minutes = week.map((d) => Math.round((d?.seconds ?? 0) / 60));
    const most = Math.max(10, ...minutes);
    const weekday = (i: number) => ["Ня", "Да", "Мя", "Лх", "Пү", "Ба", "Бя"][new Date((today() - 6 + i) * 86_400_000).getUTCDay()]!;
    const act = (x: Activity) => { const v = k.activity[x]; return v?.n ? v.ok / v.n : null; };
    const tries = (s: Skill) => met.reduce((t, id) => t + (all[id]!.skills[s]?.n ?? 0), 0);
    const wrote = met.filter((id) => (all[id]!.skills.trace?.box ?? 0) >= 2);
    const write = met.filter((id) => { const t = all[id]!.skills.trace; return t && t.box < 2 && t.n >= 2; });
    const sp = readSpelling();

    // Said in the order an adult should act: shaky letters, then letters due today, then new ones
    const advice = !met.length ? "Хичээл хараахан эхлээгүй байна. Нүүр хуудасны том улбар шар товчийг дарж эхлүүлнэ үү."
      : weak.length ? `Эхлээд ${names(weak.slice(0, 4))} үсгийг давтаарай. ${weak.length > 1 ? "Эдгээрийг" : "Үүнийг"} хүүхэд олон удаа андуурсан байна.`
      : shaky.length >= MAX_SHAKY ? `Шинэ үсэг түр хүлээнэ. Эхлээд ${names(shaky.slice(0, 5))} үсгийг бататгана.`
      : `${due.length ? `Өнөөдөр давтах үсэг: ${names(due.slice(0, 5))}. ` : ""}${next ? `Дараагийн шинэ үсэг: ${letter(next).upper}.` : "Бүх үсэгтэй танилцсан байна. Одоо үг угсрах, давтах дасгал чухал."}`;

    const main = h("main", "", `
<section class="lead"><h2>Одоо юу хийх вэ?</h2><p>${advice}</p></section>
<dl class="facts"><div><dt>Сурсан үсэг</dt><dd>${learned.length} / 35</dd></div><div><dt>Танилцсан үсэг</dt><dd>${met.length}</dd></div><div><dt>Угсарсан үг</dt><dd>${k.words.length}</dd></div><div><dt>Дууссан хичээл</dt><dd>${k.lessons}</dd></div></dl>
<section><h2>35 үсэг</h2><div class="abc">${VALLEYS.map((v) => v.map((id) => `<span class="${status(all, id)}${weak.includes(id) ? " weak" : ""}">${letter(id).upper}</span>`).join("")).join("")}</div>
<p class="key"><span class="new">А</span> шинэ <span class="learning">А</span> сурч байгаа <span class="known">А</span> сурсан <span class="mastered">А</span> бататгасан <span class="learning weak">А</span> давтах хэрэгтэй</p>
<p>«Сурсан» гэдэг нь дүрсээр нь таних, ${VOICE ? "сонсож таних, " : ""}том жижгийг нь тааруулах, бичих бүх дасгалд эхний оролдлогоороо хоёр удаа зөв хийснийг хэлнэ. «Бататгасан» үсгийг хүүхэд хэд хоногийн дараа ч мартаагүй байна.</p></section>
<section><h2>Зөв хариулт, эхний оролдлогоор</h2>${bar("Дүрсээр таних", accuracy(all, met, "see"), `${tries("see")} удаа`)}${VOICE ? bar("Сонсож таних", accuracy(all, met, "hear"), `${tries("hear")} удаа`) : ""}${bar("Том, жижиг үсэг", accuracy(all, met, "match"), `${tries("match")} удаа`)}</section>
<section><h2>Бичгийн дасгал</h2>${bar("Зураасаа дагаж бичсэн", accuracy(all, met, "trace"), `${tries("trace")} удаа`)}
<p>Сайн бичдэг: ${names(wrote) || "–"}<br>Дахин бичүүлэх: ${names(write) || "–"}</p><p>Дэлгэц дээр бичих нь харандаагаар бичихийг орлохгүй. Шинэ үсгээ цаасан дээр бас бичүүлээрэй.</p></section>
<section><h2>Дасгал бүрээр</h2>${bar("Давталт", act("review"))}${bar("Үе угсрах", act("syllable"))}${bar("Үг угсрах", act("word"))}${bar("Ботгод алим өгөх", act("feed"))}${bar("Зураг эвлүүлэх", act("strips"))}</section>
<section><h2>Сүүлийн 7 хоног, минутаар</h2><div class="week">${minutes.map((m, i) => `<div><b>${m || ""}</b><i style="height:${Math.round((m / most) * 100)}%"></i><span>${weekday(i)}</span></div>`).join("")}</div><p>Өдөрт нэг хичээл, 5–10 минут хангалттай.</p></section>
<section><h2>Зөв бичье</h2><p>Түвшин ${Math.min(sp.current ?? sp.unlocked, sp.unlocked) + 1}: ${LEVELS[Math.min(sp.current ?? sp.unlocked, sp.unlocked)]!.name}. Од: ${Object.values(sp.best).reduce((x, y) => x + y, 0)}</p></section>
<section class="settings"><h2>Тохиргоо</h2><label><input type="checkbox" id="open-all"${k.settings.openAll ? " checked" : ""}> Бүх үсэг, тоглоомыг нээх</label></section>
<section><h2>Мэдэх зүйл</h2><p>Хүүхдийн нэр, нас, зургийг асуухгүй. Бүх ахиц зөвхөн энэ төхөөрөмж дээр хадгалагдана, хаашаа ч илгээхгүй.</p><p>${VOICE ? `Дуу хоолойг компьютер уншсан тул зарим авиа алдаатай байж болно. Шинэ авиаг хүүхэдтэйгээ хамт хэлж өгөөрэй. <a href="review.html">Дуу шалгах</a>` : "Энэ хувилбарт дуу хоолой хараахан алга. Шинэ үсэг бүрийн авиаг хүүхдэдээ хэлж өгөөд, хамт давтаарай."}</p><p><a href="licenses/THIRD_PARTY_NOTICES.md">Лиценз</a></p><p lang="en">Letters are learnt in seven groups of five. Progress stays on this device.</p></section>`);
    main.querySelector<HTMLInputElement>("#open-all")!.addEventListener("change", (e) => { const openAll = (e.target as HTMLInputElement).checked; update((x) => ({ ...x, settings: { ...x.settings, openAll } })); });
    const wipe = button("btn alt", "Үсгийн ахицыг устгах", "Үсгийн ахицыг устгах", () => {
      if (!wipe.dataset.sure) { wipe.dataset.sure = "1"; wipe.textContent = "Итгэлтэй байна уу? Дахин дарна уу"; setTimeout(() => { delete wipe.dataset.sure; wipe.textContent = "Үсгийн ахицыг устгах"; }, 4000); return; }
      reset();
      draw();
    });
    main.querySelector(".settings")!.append(wipe);
    page.replaceChildren(top(), main);
    window.scrollTo(0, 0);
  }
}
