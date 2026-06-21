import type { Plugin } from "unified";
import { htmlNode, textNode, visitMarkdownNodes, type MarkdownNode, type MarkdownRoot } from "./markdown-ast";

const EMBED_REGEX = /!\[\[([^\]]+)\]\]/g;
const IMAGE_EXTENSIONS = new Set(["avif", "gif", "jpeg", "jpg", "png", "svg", "webp"]);

function isImageTarget(target: string) {
  const cleanTarget = target.split("#")[0].split("|")[0].trim().toLowerCase();
  const extension = cleanTarget.includes(".") ? cleanTarget.split(".").at(-1) : "";
  return Boolean(extension && IMAGE_EXTENSIONS.has(extension));
}

function splitEmbeds(value: string): MarkdownNode[] {
  const nodes: MarkdownNode[] = [];
  let cursor = 0;
  for (const match of value.matchAll(EMBED_REGEX)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(textNode(value.slice(cursor, index)));
    const target = match[1].trim();
    nodes.push(htmlNode("obsidian-embed", { target, kind: isImageTarget(target) ? "image" : "note" }));
    cursor = index + match[0].length;
  }
  if (cursor < value.length) nodes.push(textNode(value.slice(cursor)));
  return nodes;
}

export const remarkObsidianEmbeds: Plugin<[], MarkdownRoot> = () => (tree) => {
  visitMarkdownNodes(tree, (node, index, parent) => {
    if (node.type !== "text" || typeof node.value !== "string" || !node.value.includes("![[")) return;
    const replacement = splitEmbeds(node.value);
    if (replacement.length > 1 || replacement[0] !== node) {
      parent.children?.splice(index, 1, ...replacement);
    }
  });
};
