# For a native first-grade teacher to check

The app was built without a native speaker listening or a teacher reviewing. Spelling was checked against
the 2018 dictionary; everything below was not checked by a person.

| # | What | Where | Why it needs a person |
|---|---|---|---|
| 1 | **33 letter sounds** | `review.html`, first list | Cut by a program from spoken syllables. The least certain part of the app, б г д п т к ц ч above all |
| 2 | All other recordings | `review.html` | Computer voice. A speech recogniser scored them (`audio/generated/quality.json`), which does not judge accent or tone |
| 3 | **Stroke order and direction** | Trace, or `content/strokes.ts` | Usual school practice for print letters; no official Mongolian source was found |
| 4 | Print or cursive | the whole Trace activity | Teachers' guide for grade 1: children learn to **recognise** print (дармал) and to **write** cursive (бичмэл, leaning 65°). The app has them write print shapes |
| 5 | Order of the letters | `content/alphabet.ts` `VALLEYS` | Our own order, not a textbook's |
| 6 | Letter names | `content/alphabet.ts` | Used: эл, эм, эн, эр, эс, эф, эш, ща, ка, хэ, хагас и, эр үгийн ы, хатуугийн/зөөлний тэмдэг. Schools differ (ша/эш, фэ/эф, ха/хэ) |
| 7 | в, ж, з, е, ё, ю, я as sounds | `content/speech.ts` | в is [w], з [ts], ж [tʃ] without breath in Khalkha; one short sound cannot show every use |
| 8 | Long vowels in words | Build | лаа, үүл are built letter by letter |
| 9 | Key words and drawings | `content/alphabet.ts`, `art/pictures.ts` | Is each drawing called this by a six-year-old? Doubtful: щит, вагон, ваар, ёотон, юүдэн, еэвэн, явъя, аавын (a grandfather-like man for «father's») |
| 10 | Wording of instructions | `content/speech.ts` `LINES` | Correct spelling, but is it how a teacher speaks to a child? |

## Letter shapes

The letters are the app's own drawings (`content/strokes.ts`). In December 2026 they were measured against seven
open typefaces with Cyrillic (Andika, Noto Sans, PT Sans, Nunito, Rubik, Playpen Sans, Comic Relief) and compared
by eye with the alphabet cards pictured in the grade 1 teachers' guide, «Нэгдүгээр ангийн монгол хэлний сургалтын цөм хөтөлбөрийг
хэрэгжүүлэх зөвлөмж», p. 35 (slideshare.net/slideshow/271736465). No official model of the print letters was found.

| Letter | Was | Now, as in print |
|---|---|---|
| Д Ц Щ, small and capital | hung above the line, with stubs for tails | stand on the line, tails well below it |
| Й, Ё | the mark touched or nearly touched the letter | clear of it |
| М | the middle stopped at two thirds | reaches almost to the line |
| О Ө | wider than Ш | narrower ovals |
| Ж Ш Щ Ю | cramped | wider |
| З С У Ф Ч Э, small а and р | uneven curves | even curves |

`test/kids/content.test.ts` keeps these proportions. A teacher should still look at every letter.

**Known to be doubtful in the computer voice** (the recogniser heard something else, best of several takes):

- Names: вэ, дэ, е, ё, жэ, зэ, ө, пэ, эф, цэ, чэ, эш, ща, ю, я
- Sounds: д, е, ё, ө, п, ф, ц, ю, я. The sounds that can be held (м, н, л, р, с, ш, в, з, ж, х) were cut from
  syllables that were understood exactly; щ uses the recording of ш, й and ы that of и
- Words: вагон, еэвэн, лаа, нар, ор, өвөө, сүү

`review.html` lists doubtful recordings first. Record these first; a class should not learn е, ё, ө from this voice.

To correct: change the line in the file, run `npm run test:games`; for voice see [VOICE.md](VOICE.md).
