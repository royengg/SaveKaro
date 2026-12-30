/**
 * Data for the browser, in a script element it does not execute. Every "<" is escaped, so stored
 * text cannot close the element or open a comment.
 */
export function embedJson(id: string, value: unknown) {
  return `<script type="application/json" id="${id}">${JSON.stringify(value).replaceAll("<", "\\u003c")}</script>`;
}
