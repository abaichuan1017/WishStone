import test from "node:test";
import assert from "node:assert/strict";
import {wrapText} from "../app/static/card.js";
import {renderArt} from "../app/static/art.js";
import {writeAndVerify} from "../app/static/nfc.js";

test("the card keeps explicit line breaks and Chinese punctuation", () => {
  assert.deepEqual(wrapText("愿你平安，顺遂。\n\n常乐", s => s.length <= 4),
    ["愿你平", "安，顺", "遂。", "", "常乐"]);
});

test("the card preserves combined characters and a long wish", () => {
  const text = "愿你🎓👩‍🎓和家人健康平安";
  const parts = [...new Intl.Segmenter("zh").segment(text)].map(s => s.segment);
  assert.deepEqual(wrapText(text, () => false), parts);
  const long = "平安".repeat(500);
  const lines = wrapText(long, s => s.length <= 18);
  assert.equal(lines.join(""), long);
  assert.ok(lines.every(line => line.length <= 18));
});

test("a remote or unsafe artwork name falls back to a local illustration", () => {
  for (const artwork of ["https://example.com/a.png", "../a.png", "file.svg", "a.jpg?x", null]) {
    const root = {id: "preview"};
    renderArt(root, {motif: "bi", artwork});
    assert.match(root.innerHTML, /^<svg/);
    assert.doesNotMatch(root.innerHTML, /example\.com/);
  }
});

test("NFC reservation locks the selected item even if writing fails", async t => {
  const oldNfc = globalThis.NDEFReader;
  t.after(() => {
    if (oldNfc === undefined) delete globalThis.NDEFReader;
    else globalThis.NDEFReader = oldNfc;
  });
  const sequence = [];
  globalThis.NDEFReader = class {
    async scan() { this.onreading({serialNumber: "04:AB:CD:EF", message: {records: []}}); }
    async write() { sequence.push("write"); throw new Error("interrupted"); }
  };
  t.mock.method(globalThis, "fetch", async () => Response.json({binding: {status: "registered"}}));
  await assert.rejects(writeAndVerify(
    {public_url_configured: true, url: "https://example.test/b/test", records: []},
    {id: "sample", selected_souvenir: {sku: "demo"}}, () => {}, undefined,
    binding => sequence.push(binding.status)), /interrupted/);
  assert.deepEqual(sequence, ["registered", "write"]);
});
