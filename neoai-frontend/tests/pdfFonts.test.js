import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as fontkit from "fontkit";

// A letter the font lacks is not reported, it is printed as another one ("Y1lmaz")
const REQUIRED = "ığüşöçİĞÜŞÖÇâîû…•–’";

for (const file of ["DejaVuSansCondensed.ttf", "DejaVuSansCondensed-Bold.ttf"]) {
  test(`${file} has every letter of Turkish names and notes`, () => {
    const font = fontkit.create(readFileSync(new URL(`../src/assets/fonts/${file}`, import.meta.url)));
    const missing = [...REQUIRED].filter((letter) => !font.hasGlyphForCodePoint(letter.codePointAt(0)));
    assert.deepEqual(missing, []);
  });
}
