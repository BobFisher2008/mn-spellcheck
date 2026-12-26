# Placement and level changes in the kids' spelling game

How «Зөв бичье!» decides which of its 10 levels a child plays. No age is asked: a 4-year-old who
reads and an 8-year-old who does not should both get the right level. Code:
[`src/kids/spelling/placement.ts`](../src/kids/spelling/placement.ts). Checked by
[`test/kids/spelling/placement.test.ts`](../test/kids/spelling/placement.test.ts) (`npm run test:games`).

## The problem

- **Guessing.** Questions have 2 or 3 big buttons, so a child who knows nothing is right 33–50 % of
  the time. The first version passed a level on "2 of 3 right", which a pure guesser does on two
  buttons half the time.
- **Young children.** Tests must be short, and a run of questions the child cannot answer is
  discouraging. Being placed too high is worse than being placed too low, because play moves a child
  up quickly anyway.
- **Levels are only roughly ordered.** The rule levels (уу/үү, бэ/вэ, capital letter) do not
  strictly depend on each other, so one failed level should not end the test.

## The method: three established parts

### 1. One level = one mastery decision, by a sequential probability ratio test (SPRT)

Wald's SPRT is the usual stopping rule for pass/fail decisions in computerized mastery and
classification testing ([Reckase 1983; Spray & Reckase 1987](https://act.org/content/dam/act/unsecured/documents/ACT_RR87-17.pdf);
Eggen 1999, reviewed in [Eggen 2008](https://cito.nl/media/mralledz/2008-the-sequential-probability-ratio-test-in-educational-testing.pdf);
review: [Bartroff, Finkelman & Lai 2008](https://ar5iv.labs.arxiv.org/html/1106.2559)). After each answer it compares how likely
the answers so far are under two hypotheses, and stops as soon as one is clearly more likely.
So a child who knows a level, or clearly does not, needs only a few questions.

Guessing is part of each hypothesis: P(right) = g + (1 − g)·k, where

| | value | why |
|---|---|---|
| g, the guess rate | 1 / buttons on that question; 0.02 for spelling a word with tiles | a lucky first try |
| k for "not yet" | 0.30 | the child knows some answers |
| k for "mastered" | 0.85 | a child who knows the level still mis-taps sometimes |
| α, wrongly "mastered" | 0.10 | kept low: placing too high discourages |
| β, wrongly "not yet" | 0.20 | cheaper: play moves the child up after one good round |
| questions per level | 2 to 6 | at the 6th, "mastered" only if it is the more likely hypothesis |

So a pass takes 4 right on three buttons, 6 right on two buttons, or 3 words spelled from tiles.
One slip is forgiven. The placement test shows every option the question bank has, up to 3, even
where play shows fewer: more buttons means fewer lucky guesses and fewer questions. The bank got a
third option for this: another word for the picture game, юу/юү for уу/үү, and a vowel-harmony
slip in the long-vowel game. Every option is checked by the spellchecker like the others.

### 2. Which level to try next: start point, basal and ceiling

This is how individually given tests such as the Peabody Picture Vocabulary Test work: start at a
set item, go back until a **basal** (items the child gets right), and go forward until a **ceiling**
(a run of failures) ([PPVT-5: basal 3 right in a row, ceiling 6 wrong in a row](https://reachoutandread.org/evt-version-comparison);
[start points and basal/ceiling rules](https://info.riversideinsights.com/hubfs/Basal%20Ceiling%20Slides%20(1).pdf?hsLang=en)).
Here the units are levels, not single items:

- **Start at level 3** (spelling 2–3 letter words from tiles). Children who already read pass it
  in 3 questions. Those who do not fail it in 2 and move down, so the youngest meet the fewest
  questions they cannot answer. Starting at levels 4 or 5 was simulated too: fewer questions for
  strong readers, but more failures for the youngest.
- **Failed, and nothing passed yet: one level down** (the basal search: the user's example, "level
  3 fails, go to level 2"). Failing level 1 places the child at level 1.
- **Passed: one level up.** After two passes in a row, two levels up, as the PEST procedure grows
  its step (Taylor & Creelman 1967). A skipped level is tested if the next one fails. Steps of 3
  were simulated and placed children less accurately.
- **Ceiling = two levels failed in a row.** A single failure is followed by the next level up, so
  one bad level does not stop the climb.
- **Result:** the first not-yet-mastered level above the mastered ones, i.e. what the child is
  ready to learn next, the "zone of proximal development" (Vygotsky). All levels below it are
  opened. Limit: 30 questions.

### 3. In play: rounds of 5, up after 4, back after two weak rounds

- **4 or 5 right first time (80 %+) opens the next level.** This is close to the success rate found
  best for learning, about 85 % ([Wilson, Shenhav, Straccia & Cohen 2019, *Nature Communications* 10:4646](https://pmc.ncbi.nlm.nih.gov/articles/PMC6831579)),
  and to the 80–90 % criteria of mastery learning (Bloom 1968).
- **2 or fewer right (about guessing level) in two rounds in a row moves the child back one
  level.** The trail marker and the "next" button point to the easier level, with a friendly
  message. The harder level stays open, so the child can go back to it. Two rounds, not one, so a
  single bad round does not bounce the child up and down: the same reason transformed up-down
  staircases need more evidence to step one way than the other (Levitt 1971).
- 3 right: stay and play again.

## Checked on simulated children

Before real children use an adaptive test, it is run on simulated test takers. Each simulated
child has a true level T: levels below T are known 90 % of the time, level T 40 %, higher levels
10 %, and otherwise the child guesses among the buttons. That is 4,000 children per level, with
seeded random numbers, so the numbers are reproducible.

**Typical child** (knows 90 % of a mastered level):

| true level | placed exactly | within one level | mean questions | max |
|---|---|---|---|---|
| 1 | 71 % | 95 % | 9.3 | 17 |
| 2 | 71 % | 100 % | 9.7 | 18 |
| 3 | 77 % | 99 % | 8.2 | 27 |
| 4 | 72 % | 98 % | 10.7 | 30 |
| 5 | 71 % | 91 % | 14.9 | 30 |
| 6 | 67 % | 91 % | 18.5 | 30 |
| 7 | 65 % | 88 % | 20.5 | 30 |
| 8 | 57 % | 79 % | 24.3 | 30 |
| 9 | 47 % | 96 % | 24.6 | 30 |
| 10 | 89 % | 95 % | 24.9 | 30 |
| **mean** | **69 %** | **93 %** | **16.6** | |

**Compared with the first version** (3 questions per level, 2 right = pass, up after a pass, down
after a fail, stop when the direction turns), on the same children from the same start (level 3):
**37 %** placed exactly, **76 %** within one level, 13.8 questions. The new test costs about
3 more questions on average and nearly halves the misplacements.

A **careless child** (knows only 80 % of a mastered level) is placed within one level 85 % of the
time. Misses are mostly one level too low, which play corrects after one good round.

**Known limits.**
- Levels 8–10 have only 2 options for бэ/вэ and the capital letter. These are the least
  informative questions, so strong readers need about 25 questions.
- The simulation assumes that levels are ordered. Real children differ, and the "two levels in a
  row" ceiling is there for that.
- The 0.30 / 0.85 knowledge values are reasoned, not measured. Once real answers are collected,
  they should be fitted to data (e.g. with an item response model), which this offline app does not
  do: progress never leaves the device.

## References

- Bloom, B. S. (1968). Learning for mastery. *Evaluation Comment*, 1(2).
- Eggen, T. J. H. M. (1999). Item selection in adaptive testing with the sequential probability
  ratio test. *Applied Psychological Measurement*, 23, 249–261.
- Levitt, H. (1971). Transformed up-down methods in psychoacoustics. *JASA*, 49, 467–477.
- Reckase, M. D. (1983). A procedure for decision making using tailored testing. In D. J. Weiss
  (Ed.), *New horizons in testing*. Academic Press.
- Spray, J. A., & Reckase, M. D. (1987). *The effect of item parameter estimation error on decisions
  made using the sequential probability ratio test* (ACT Research Report 87-17).
- Taylor, M. M., & Creelman, C. D. (1967). PEST: Efficient estimates on probability functions.
  *JASA*, 41, 782–787.
- Vygotsky, L. S. (1978). *Mind in society*. Harvard University Press.
- Wald, A. (1947). *Sequential analysis*. Wiley.
- Wilson, R. C., Shenhav, A., Straccia, M., & Cohen, J. D. (2019). The eighty five percent rule for
  optimal learning. *Nature Communications*, 10, 4646.
- Dunn, D. M. (2018). *Peabody Picture Vocabulary Test, 5th ed.* Pearson (basal/ceiling rules).
