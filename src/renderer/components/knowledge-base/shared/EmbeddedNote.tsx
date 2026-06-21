import { FileText, Image } from "lucide-react";
import type { ReactNode } from "react";

interface EmbeddedNoteProps {
  target: string;
  kind?: "note" | "image" | string;
  src?: string;
  onOpen?: (target: string) => void;
  children?: ReactNode;
}

export function EmbeddedNote({ target, kind = "note", src, onOpen, children }: EmbeddedNoteProps) {
  if (kind === "image" && src) {
    return (
      <figure className="obsidian-embed obsidian-embed-image">
        <img src={src} alt={target} loading="lazy" />
        <figcaption>{target}</figcaption>
      </figure>
    );
  }

  if (children) {
    return (
      <section className="obsidian-embed obsidian-embed-note obsidian-embed-note-expanded">
        <button className="obsidian-embed-title" type="button" onClick={() => onOpen?.(target)}>
          <FileText size={16} aria-hidden="true" />
          <span>{target}</span>
        </button>
        <div className="obsidian-embed-content">{children}</div>
      </section>
    );
  }

  return (
    <button className="obsidian-embed obsidian-embed-note" type="button" onClick={() => onOpen?.(target)}>
      {kind === "image" ? <Image size={16} aria-hidden="true" /> : <FileText size={16} aria-hidden="true" />}
      <span>{target}</span>
    </button>
  );
}
