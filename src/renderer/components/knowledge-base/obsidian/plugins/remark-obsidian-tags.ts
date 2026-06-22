import type { Plugin } from "unified";
import { htmlNode, textNode, visitMarkdownNodes, type MarkdownNode, type MarkdownRoot } from "./markdown-ast";

const TAG_REGEX = /(^|\s)#([A-Za-z0-9_/-]+)/g;

function splitTags(value: string): MarkdownNode[] {
  const nodes: MarkdownNode[] = [];
  let cursor = 0;
  for (const match of value.matchAll(TAG_REGEX)) {
    const index = match.index ?? 0;
    const prefix = match[1] ?? "";
    if (index + prefix.length > cursor) nodes.push(textNode(value.slice(cursor, index + prefix.length)));
    const tag = match[2];
    nodes.push(htmlNode("obsidian-tag", { tag }));
    cursor = index + match[0].length;
  }
  if (cursor < value.length) nodes.push(textNode(value.slice(cursor)));
  return nodes;
}

export const remarkObsidianTags: Plugin<[], MarkdownRoot> = () => (tree) => {
  visitMarkdownNodes(tree, (node, index, parent) => {
    if (node.type !== "text" || typeof node.value !== "string" || !node.value.includes("#")) return;
    const replacement = splitTags(node.value);
    if (replacement.length > 1) parent.children?.splice(index, 1, ...replacement);
  });
};
