const { cpSync, mkdirSync } = require("node:fs");
const { dirname, join } = require("node:path");

const source = dirname(require.resolve("@tldraw/assets/package.json"));
const target = join(__dirname, "..", "public", "board-assets");
mkdirSync(target, { recursive: true });
for (const directory of ["embed-icons", "fonts", "icons", "translations"]) {
  cpSync(join(source, directory), join(target, directory), { recursive: true });
}

const dictionary = dirname(require.resolve("dictionary-en"));
for (const file of ["index.aff", "index.dic", "license"]) {
  cpSync(join(dictionary, file), join(target, file));
}
