// Collapsible view of the raw .svp JSON. Children render only when a node is
// opened, so even a 1 MB project with thousands of notes stays fast.
import { useState } from 'preact/hooks';

const MAX_CHILDREN = 200; // long arrays (notes, curve points) are cut off with a "+N more" line

export function JsonTree({
  name,
  value,
  open = false,
}: {
  name: string;
  value: unknown;
  open?: boolean;
}) {
  const [isOpen, setOpen] = useState(open);

  if (value === null || typeof value !== 'object') {
    return (
      <div class="jt-leaf">
        <span class="jt-key">{name}</span>:{' '}
        <span class={`jt-${typeof value}`}>{JSON.stringify(value)}</span>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);
  const summary = Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`;

  return (
    <div class="jt-node">
      <button class="jt-toggle" onClick={() => setOpen(!isOpen)}>
        {isOpen ? '▾' : '▸'} <span class="jt-key">{name}</span>{' '}
        <span class="jt-summary">{summary}</span>
      </button>
      {isOpen && (
        <div class="jt-children">
          {entries.slice(0, MAX_CHILDREN).map(([k, v]) => (
            <JsonTree key={k} name={k} value={v} />
          ))}
          {entries.length > MAX_CHILDREN && (
            <div class="jt-more">… +{entries.length - MAX_CHILDREN} more</div>
          )}
        </div>
      )}
    </div>
  );
}
