/** The spelling game's screens. Ids are unique in the page: only one spelling game is shown at a time. */
import { mascot } from "../art/mascot.ts";
import { VOICE } from "../content/voice.ts";
import { ICONS } from "../art/scene.ts";

export const template = () => `<section id="welcome" hidden>
  <div class="band">
    <button class="pill home" aria-label="Нүүр">${ICONS.home}</button>
    <h1>Зөв бичье!</h1>
    <p>Үсгээс эхлээд зөв бичих дүрэм хүртэл.</p>
  </div>
  <main>
    <div class="mascot">${mascot()}</div>
    <div class="bubble">Сайн уу! Хэдэн асуулт асууя. Тэгээд чамд таарах тоглоомыг олъё!</div>
    <div class="actions">
      <button class="btn" id="begin">Эхлэх ▶</button>
      <button class="btn alt small" id="begin-1">Эхний түвшнээс эхлэх</button>
      <button class="btn alt small install">📲 Утсан дээр хадгалах</button>
    </div>
    <p class="note">Мэдэхгүй асуулт гарвал зүгээр. Асуулт хэцүү бол илүү амархан асуулт гарна.</p>
  </main>
</section>

<section id="map" hidden>
  <div class="band">
    <button class="pill home" aria-label="Нүүр">${ICONS.home}</button>
    <div class="bandrow">
      <h1>Зөв бичье!</h1>
      <span>
        <button class="pill install" aria-label="Утсан дээр хадгалах">📲</button>
        <button class="pill" id="mute" aria-label="Дуу хаах">🔊</button>
      </span>
    </div>
    <div class="bandrow">
      <p>Түвшнээ сонгоод тоглоорой.</p>
      <span class="pill" id="total">⭐ 0</span>
    </div>
  </div>
  <main>
    <div class="sticker-box">Миний наалт<div id="stickers">—</div></div>
    <p id="load-error" hidden>Тоглоомыг ачаалж чадсангүй. Хуудсаа дахин ачаална уу.</p>
    <div class="path" id="path"></div>

    <details class="parents">
      <summary>Эцэг эх, багш нарт</summary>
      <p>10 түвшин: үсэг таних, үг угсрах, дутуу үсэг нөхөх, урт эгшиг, зөв бичлэг, асуух сул үг, том үсэг. Хүүхэд 5 асуулттай тойргоор тоглоно. Эхний оролдлогоор 4 буюу 5 асуултад зөв хариулбал дараагийн түвшин нээгдэнэ. Хоёр тойрогт дараалан 2 ба түүнээс цөөн зөв хариулбал өмнөх түвшинд буцаж бэлдэнэ.</p>
      <p>Түвшнийг насаар биш, хариултаар нь тогтооно: Гуравдугаар түвшнээс эхэлж, чадвал дээшилж, чадахгүй бол доошилно. Таамаглаж зөв хариулах магадлалыг тооцдог тул хүүхэд санамсаргүй зөв дарсан ч түвшин нь хэт өндөр гарахгүй.</p>
      <p>Хариулт бүрийг Монгол үг шалгагчийн дүрэм, 2018 оны журамласан толиор шалгасан. Тоглоомын дүрэм:</p>
      <ul>
        <li id="rule-particle"></li>
        <li id="rule-beve"></li>
        <li id="rule-capital"></li>
      </ul>
      <p>Интернэт хэрэггүй.${VOICE ? " Зураг дээр дарахад үгийг нь уншина." : ""} Оноо зөвхөн энэ төхөөрөмж дээр хадгалагдана.</p>
      <div class="actions">
        <button class="btn alt small" id="replace">Түвшин дахин тогтоох</button>
        <button class="btn alt small" id="reset">Бүгдийг эхнээс нь</button>
      </div>
      <p lang="en">Spelling game for ages 3–8: 10 levels from letters to spelling rules, with a placement test. Every answer is checked by the Mongolian spellchecker. Works offline; progress is kept on this device only.</p>
      <footer>Толь: dict-mn (MPL-2.0)-ийг 2018 оны журамласан толийн дагуу тохируулсан. <a href="licenses/THIRD_PARTY_NOTICES.md">Лицензүүд</a></footer>
    </details>
  </main>
</section>

<main id="intro" hidden>
  <div class="top"><button class="back" id="intro-back">← Буцах</button></div>
  <div class="big-icon" id="intro-icon" aria-hidden="true"></div>
  <p class="level-tag" id="intro-level"></p>
  <h2 class="level-name" id="intro-name"></h2>
  <div class="hintcard" id="intro-hint"></div>
  <button class="btn" id="start">Эхлэх ▶</button>
</main>

<main id="play" hidden>
  <div class="top">
    <button class="back" id="quit">← Буцах</button>
    <span class="mode" id="mode"></span>
  </div>
  <div class="dots" id="dots" aria-hidden="true"></div>
  <button class="pic" id="pic" type="button"></button>
  <p class="q" id="q"></p>
  <div class="slots" id="slots" hidden></div>
  <div class="opts" id="opts"></div>
  <p class="say" id="say" aria-live="polite"></p>
  <p class="hint" id="hint" hidden></p>
</main>

<main id="done" hidden>
  <div class="stars" id="stars"></div>
  <p class="score" id="score"></p>
  <p class="msg" id="msg"></p>
  <div class="unlock" id="unlock" hidden>
    <div class="st" id="unlock-sticker" aria-hidden="true"></div>
    Шинэ наалт! Шинэ түвшин нээгдлээ:
    <b id="unlock-name"></b>
  </div>
  <div class="unlock" id="down" hidden>
    <div class="st" aria-hidden="true">🤗</div>
    Энэ түвшин одоохондоо хэцүү байна. Өмнөх түвшинд дахиад тоглоод бэлдье:
    <b id="down-name"></b>
  </div>
  <div class="actions">
    <button class="btn" id="next">Дараагийн түвшин ▶</button>
    <button class="btn alt" id="again">Дахин тоглох</button>
    <button class="btn alt" id="menu">Түвшнүүд</button>
  </div>
</main>

<main id="placed" hidden>
  <div class="mascot">${mascot()}</div>
  <div class="bubble">Гайхалтай! Чиний түвшин:</div>
  <div class="big-icon" id="placed-icon" aria-hidden="true"></div>
  <h2 class="level-name" id="placed-level"></h2>
  <button class="btn" id="placed-go">Тоглоё! ▶</button>
</main>`;
