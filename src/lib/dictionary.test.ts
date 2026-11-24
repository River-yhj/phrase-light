import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { htmlToPlainText } from "./dictionary.js";

describe("htmlToPlainText", () => {
  it("태그를 지우고 엔티티를 푼다", () => {
    assert.equal(htmlToPlainText('<a href="/x">rock</a> &amp; roll'), "rock & roll");
  });

  it("style 태그는 안의 CSS까지 지운다", () => {
    const html = 'Not often. <style data-mw-deduplicate="x">.mw-parser-output .defdate{font-size:smaller}</style>';
    assert.equal(htmlToPlainText(html), "Not often.");
  });
});
