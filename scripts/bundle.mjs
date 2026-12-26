import { readFile, writeFile } from 'node:fs/promises';

const files = { STYLE: 'dist/editor.css', EDITOR: 'dist/editor.js', BRIDGE: 'macos/bridge.js' };
const template = await readFile('macos/Editor.template.html', 'utf8');
const sections = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([key, path]) =>
  [key, await readFile(path, 'utf8')])));
await writeFile('dist/Editor.html', template.replace(/{{(STYLE|EDITOR|BRIDGE)}}/g, (_, key) => sections[key]));
