/**
 * Everyday words the spelling games ask about. Only the words are chosen by hand: every answer
 * comes from the checker (tools/games/build-bank.ts), and test/games/bank.test.ts fails if the
 * dictionary rejects a word here. Words the rules leave undecided (бэ/вэ after л or ь, mixed
 * vowel harmony) are dropped from that game automatically.
 */
export const WORDS: readonly string[] = `
ном гэр хүүхэд ээж аав ах эгч дүү найз багш сурагч сургууль хот гудамж машин морь үхэр хонь ямаа
тэмээ нохой муур ширээ сандал цонх хаалга цай сүү мах талх ус ой уул гол нуур тэнгэр нар сар од
бороо цас салхи өдөр шөнө өглөө орой жил цаг мөнгө дэлгүүр эмч эмнэлэг хувцас гутал малгай цүнх
үзэг дэвтэр харандаа утас хоол будаа алим жимс ногоо байшин өрөө зураг дуу бүжиг тоглоом бөмбөг
дугуй онгоц зам гүүр цэцэг мод өвс чулуу элс далай арал улс хүн охин хүү өвөө эмээ хөл гар нүд чих
хамар ам шүд үс толгой зүрх сонин кино дэлгэц тэрэг хувин аяга таваг халбага сэрээ хутга ор хөнжил
дэр толь самбар шал хана дээвэр тариа гурил өндөг бяслаг тос давс чихэр бялуу шүүс айраг тараг хаан
баатар цэрэг тариачин малчин жолооч тогооч зохиолч хөгжим
`.trim().split(/\s+/);
