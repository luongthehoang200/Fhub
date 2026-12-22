// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { sanitizeHtml, escapeHtml } from "../src/utils/safeHtml.js";

describe("sanitizeHtml", () => {
  it("removes scripts, event handlers and javascript: links", () => {
    const out = sanitizeHtml('<p onclick="steal()">hi</p><img src=x onerror="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)">x</a>');
    expect(out).not.toMatch(/onclick|onerror|<script|javascript:/i);
    expect(out).toContain("<p>hi</p>");
  });

  it("keeps ordinary formatting, tables and inline colors", () => {
    const html = '<h4>Summary</h4><strong>up</strong><table class="finbud-data-table"><tr><td style="color:#4CAF50;">+5%</td></tr></table>';
    const out = sanitizeHtml(html);
    expect(out).toContain("<h4>Summary</h4>");
    expect(out).toContain('class="finbud-data-table"');
    expect(out).toContain('style="color:#4CAF50;"');
  });

  it("blocks forms and style tags, and opens links in a new tab safely", () => {
    const out = sanitizeHtml('<form action="https://evil.test"><input name="password"></form><style>body{display:none}</style><a href="https://ok.test">ok</a>');
    expect(out).not.toMatch(/<form|<input|<style/);
    expect(out).toContain('<a href="https://ok.test" target="_blank" rel="noopener noreferrer">ok</a>');
  });

  it("handles empty values", () => {
    expect(sanitizeHtml(null)).toBe("");
    expect(sanitizeHtml(undefined)).toBe("");
  });
});

describe("escapeHtml", () => {
  it("escapes the five HTML characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});
