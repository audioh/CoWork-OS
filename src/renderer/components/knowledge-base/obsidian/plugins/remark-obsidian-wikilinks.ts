import type { Plugin } from "unified";
import { htmlNode, textNode, visitMarkdownNodes, type MarkdownNode, type MarkdownRoot } from "./markdown-ast";

const WIKILINK_REGEX = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

function splitWikilinks(value: string): MarkdownNode[] {
  const nodes: MarkdownNode[] = [];
  let cursor = 0;
  for (const match of value.matchAll(WIKILINK_REGEX)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(textNode(value.slice(cursor, index)));
    const target = match[1].trim();
    const alias = match[2]?.trim();
    nodes.push(htmlNode("obsidian-wikilink", { target, alias }));
    cursor = index + match[0].length;
  }
  if (cursor < value.length) nodes.push(textNode(value.slice(cursor)));
  return nodes;
}

export const remarkObsidianWikilinks: Plugin<[], MarkdownRoot> = () => (tree) => {
  visitMarkdownNodes(tree, (node, index, parent) => {
    if (node.type !== "text" || typeof node.value !== "string" || !node.value.includes("[[")) return;
    const replacement = splitWikilinks(node.value);
    if (replacement.length > 1) parent.children?.splice(index, 1, ...replacement);
  });
};
