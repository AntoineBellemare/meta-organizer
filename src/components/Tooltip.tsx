import { useCallback, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';

interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

const WIDTH = 280;

/** One floating tooltip per chart. `bind(content)` gives a mark its hover and focus handlers. */
export function useTooltip() {
  const [tip, setTip] = useState<Tip | null>(null);

  const bind = useCallback(
    (content: ReactNode) => ({
      onPointerMove: (e: PointerEvent) => setTip({ x: e.clientX, y: e.clientY, content }),
      onPointerLeave: () => setTip(null),
      onFocus: (e: FocusEvent) => {
        const r = (e.currentTarget as Element).getBoundingClientRect();
        setTip({ x: r.left + r.width / 2, y: r.bottom, content });
      },
      onBlur: () => setTip(null),
    }),
    [],
  );

  let element: ReactNode = null;
  if (tip) {
    const flip = tip.x + 16 + WIDTH > window.innerWidth;
    element = (
      <div
        className="tooltip"
        role="tooltip"
        style={{ left: flip ? Math.max(8, tip.x - 16 - WIDTH) : tip.x + 16, top: Math.min(tip.y + 14, window.innerHeight - 120) }}
      >
        {tip.content}
      </div>
    );
  }
  return { bind, element };
}
