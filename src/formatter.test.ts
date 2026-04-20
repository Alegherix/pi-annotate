import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatResult, formatEditCapture } from "./formatter.js";
import type { AnnotationResult, EditCapture } from "../types.js";

// ── formatResult tests ───────────────────────────────────────────────────────

describe("formatResult", () => {
  it("cancelled by user (no reason or reason='user') → standard message", async () => {
    const result: AnnotationResult = { success: false, cancelled: true };
    const out = await formatResult(result);
    assert.equal(out, "Annotation cancelled by user.");
  });

  it("cancelled with explicit reason (not 'user') → custom message", async () => {
    const result: AnnotationResult = {
      success: false,
      cancelled: true,
      reason: "Session expired",
    };
    const out = await formatResult(result);
    assert.equal(out, "Annotation cancelled: Session expired");
  });

  it("failure (not cancelled) → failure message with reason", async () => {
    const result: AnnotationResult = {
      success: false,
      cancelled: false,
      reason: "WebSocket disconnected",
    };
    const out = await formatResult(result);
    assert.equal(out, "Annotation failed: WebSocket disconnected");
  });

  it("failure with no reason → Unknown error fallback", async () => {
    const result: AnnotationResult = { success: false };
    const out = await formatResult(result);
    assert.equal(out, "Annotation failed: Unknown error");
  });

  it("success with elements → output contains selector, tag and box model", async () => {
    const result: AnnotationResult = {
      success: true,
      url: "https://example.com",
      viewport: { width: 1280, height: 720 },
      elements: [
        {
          selector: ".hero-btn",
          tag: "button",
          id: null,
          classes: ["hero-btn"],
          text: "Click me",
          rect: { x: 10, y: 20, width: 200, height: 50 },
          attributes: {},
          boxModel: {
            content: { width: 180, height: 36 },
            padding: { top: 8, right: 16, bottom: 8, left: 16 },
            border: { top: 1, right: 1, bottom: 1, left: 1 },
            margin: { top: 0, right: 0, bottom: 0, left: 0 },
          },
        },
      ],
    };
    const out = await formatResult(result);
    assert.ok(out.includes(".hero-btn"), "selector present");
    assert.ok(out.includes("**button**"), "tag present");
    assert.ok(out.includes("Box Model"), "box model section present");
    assert.ok(out.includes("content: 180×36"), "box model content dimensions");
    assert.ok(out.includes("Page Annotation: https://example.com"), "URL in header");
    assert.ok(out.includes("1280×720"), "viewport present");
  });
});

// ── formatEditCapture tests ──────────────────────────────────────────────────

describe("formatEditCapture", () => {
  it("with inline styles and DOM changes → correct section headers", () => {
    const capture: EditCapture = {
      inlineStyles: [
        {
          selector: ".box",
          tag: "div",
          changed: [{ property: "color", from: "red", to: "blue" }],
          added: { "font-size": "16px" },
          removed: ["margin"],
        },
      ],
      rules: [],
      dom: [
        { type: "text", selector: "h1", detail: "text changed from 'Hello' to 'World'" },
      ],
      duration: 3000,
      changeCount: 2,
    };

    const out = formatEditCapture(capture);
    assert.ok(out.includes("### Inline Style Changes"), "inline styles header");
    assert.ok(out.includes(".box"), "selector present");
    assert.ok(out.includes("color"), "changed property present");
    assert.ok(out.includes("font-size"), "added property present");
    assert.ok(out.includes("margin"), "removed property present");
    assert.ok(out.includes("### DOM Changes"), "DOM changes header");
    assert.ok(out.includes("h1"), "DOM selector present");
  });

  it("with warnings → note blockquotes appear before changes", () => {
    const capture: EditCapture = {
      inlineStyles: [],
      rules: [],
      dom: [],
      duration: 1000,
      changeCount: 0,
      warnings: ["Some elements were not captured"],
    };

    const out = formatEditCapture(capture);
    assert.ok(out.includes("> **Note:** Some elements were not captured"), "warning note present");
  });
});
