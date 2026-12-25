/** Prints every recording the kids' app needs, as JSON: node tools/kids/clips.ts > clips.json */
import { allClips } from "../../src/kids/content/speech.ts";

console.log(JSON.stringify(allClips(), null, 1));
