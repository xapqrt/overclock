// Writes every spoken line of the script (src/game/story.js) with its stable id to stdout as JSON.
// Used by tools/voice/generate.py. Run: node tools/voice/dump-lines.mjs > /tmp/lines.json
import { allLines, lineId } from '../../src/game/story.js';
const lines = allLines().map((l) => ({ id: lineId(l.speaker, l.text), ...l }));
process.stdout.write(JSON.stringify(lines, null, 1));
