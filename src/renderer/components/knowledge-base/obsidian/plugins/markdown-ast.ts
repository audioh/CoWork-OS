export interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
  data?: {
    hName?: string;
    hProperties?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

export interface MarkdownRoot extends MarkdownNode {
  children: MarkdownNode[];
}

export function textNode(value: string): MarkdownNode {
  return { type: "text", value };
}

export function htmlNode(name: string, properties: Record<string, unknown>): MarkdownNode {
  return {
    type: "text",
    value: "",
    data: {
      hName: name,
      hProperties: properties,
    },
  };
}

export function visitMarkdownNodes(
  node: MarkdownNode,
  visitor: (node: MarkdownNode, index: number, parent: MarkdownNode) => void,
  parent: MarkdownNode = node,
  index = 0,
) {
  visitor(node, index, parent);
  node.children?.forEach((child, childIndex) => visitMarkdownNodes(child, visitor, node, childIndex));
}
