import type { Plugin } from "unified";
import { visitMarkdownNodes, type MarkdownNode, type MarkdownRoot } from "./markdown-ast";

function getTextValue(node: MarkdownNode | undefined): string {
  if (!node) return "";
  if (typeof node.value === "string") return node.value;
  return node.children?.map(getTextValue).join("") ?? "";
}

function removeCalloutMarker(node: MarkdownNode, markerLength: number) {
  if (node.type === "text" && typeof node.value === "string") {
    node.value = node.value.slice(markerLength).trimStart();
    return true;
  }
  for (const child of node.children ?? []) {
    if (removeCalloutMarker(child, markerLength)) return true;
  }
  return false;
}

export const remarkObsidianCallouts: Plugin<[], MarkdownRoot> = () => (tree) => {
  visitMarkdownNodes(tree, (node) => {
    if (node.type !== "blockquote") return;
    const firstChild = node.children?.[0];
    const firstText = firstChild?.type === "paragraph" ? getTextValue(firstChild.children?.[0]) : "";
    const match = firstText.match(/^\[!([A-Za-z0-9_-]+)\]([+-])?(?:\s+(.*))?/);
    if (!match) return;

    const title = match[3]?.trim() || match[1];
    if (firstChild) {
      const markerNode = firstChild;
      removeCalloutMarker(markerNode, match[0].length);
    }
    node.data = {
      ...(node.data ?? {}),
      hName: "obsidian-callout",
      hProperties: {
        type: match[1].toLowerCase(),
        title,
        fold: match[2] || undefined,
      },
    };
  });
};
