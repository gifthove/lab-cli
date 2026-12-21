// Prints a summary of a repository's data. Run it on the host before and after a probe, and compare.
//   node snapshot.mjs <path of the .git folder> [path of a .git pointer file]
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';

const [data, pointer] = process.argv.slice(2);
const read = (path) => (lstatSync(path).isSymbolicLink() ? readlinkSync(path) : readFileSync(path));
const digest = (path) => createHash('sha256').update(read(path)).digest('hex').slice(0, 16);
const files = readdirSync(data, { recursive: true }).filter((name) => !lstatSync(join(data, name)).isDirectory()).sort();
for (const name of files) console.log(digest(join(data, name)), name.replaceAll('\\', '/'));
if (pointer) console.log(lstatSync(pointer).isFile() ? digest(pointer) : 'not a file', 'pointer');
