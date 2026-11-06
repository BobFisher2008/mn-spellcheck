# supplement.dic — project-maintained additions to dict-mn

`mn_MN.aff` / `mn_MN.dic` are the unmodified upstream **dict-mn 2026.09.21**
(MPL-2.0, https://github.com/bataak/dict-mn). Do not edit them here; update them
by copying a new upstream release.

`supplement.dic` is merged at load time with Hunspell's `add_dic`, so upstream
files stay pristine. Every entry must have a source. Reporting to upstream is not
planned (owner decision 2026-11-06); if that changes, upstream accepts reports as
`Мэдэгдсэн үг: <word>` at https://github.com/bataak/dict-mn/issues. Remove an entry
once upstream ships it.

| Word | Why | Evidence | Reported upstream |
|------|-----|----------|-------------------|
| руу  | Directional postposition, written separately ("хот руу"). Absent from dict-mn as a stem, so it is flagged in almost every e-mail. | Used throughout the 2018 «Монгол хэлний зөв бичих дүрмийн журамласан толь» paradigm appendix, e.g. "ралли руу", "радиус руу" (pp. 485–510). | not planned |
| рүү  | Front-vowel variant of the same postposition ("гэр рүү"). | Same source, e.g. "бинт рүү", "дизель рүү". | not planned |

Note: `луу`/`лүү` are already in dict-mn (flagged NOSUGGEST), so they are not
repeated here.

Words where dict-mn and the 2018 dictionary *disagree on spelling* (e.g.
авлига vs авилга) are not handled here: the owner chose the 2018 standard, which is
implemented by the generated dictionary in `dictionaries/mn_MN_2018/`.
