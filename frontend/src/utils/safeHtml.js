import DOMPurify from "dompurify";

// Every string that reaches v-html goes through here. Model answers can be
// steered by web pages and search results, so they are untrusted HTML: scripts,
// event handlers and javascript: URLs are removed, ordinary formatting stays.
if (DOMPurify.isSupported) {
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName === "A" && node.getAttribute("href")) {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    }
  });
}

export function sanitizeHtml(html) {
  if (html == null) return "";
  return DOMPurify.sanitize(String(html), {
    FORBID_TAGS: ["style", "form", "input", "button", "iframe", "object", "embed"],
  });
}

export { escapeHtml } from "./escapeHtml";
