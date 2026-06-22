export function MathBlock({ value, inline }: { value: string; inline?: boolean }) {
  return inline ? <code>{value}</code> : <pre className="obsidian-math-block">{value}</pre>;
}
