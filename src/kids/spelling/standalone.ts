/** The spelling game on its own page (spelling.html), without the rest of the kids' app. */
import { setUpInstall } from "../app/install.ts";
import { mountSpelling } from "./spelling.ts";

setUpInstall();
const game = mountSpelling(document.getElementById("app")!);
window.mnKidsBack = game.back;
