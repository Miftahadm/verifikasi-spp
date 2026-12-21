import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface GlassyTabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
}

interface GlassyNavTabsProps<T extends string> {
  items: ReadonlyArray<GlassyTabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function GlassyNavTabs<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: GlassyNavTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const updateIndicator = useCallback(() => {
    const container = containerRef.current;
    const activeBtn = buttonRefs.current.get(activeId);
    if (!container || !activeBtn) return;

    const left = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    setIndicator((prev) =>
      prev.left === left && prev.width === width && prev.ready
        ? prev
        : { left, width, ready: true }
    );
  }, [activeId]);

  useLayoutEffect(() => {
    updateIndicator();
  }, [updateIndicator, items]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onResize = () => updateIndicator();
    window.addEventListener('resize', onResize);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onResize);
      observer.observe(container);
      buttonRefs.current.forEach((btn) => observer?.observe(btn));
    }

    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  }, [updateIndicator, items]);

  const setButtonRef = (id: string, node: HTMLButtonElement | null) => {
    if (node) {
      buttonRefs.current.set(id, node);
    } else {
      buttonRefs.current.delete(id);
    }
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`glassy-tabs-v5 relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl p-1 ${className}`}
    >
      {/* Animated Sliding Liquid-Glass Active Indicator */}
      <span
        aria-hidden="true"
        className={`glassy-tabs-v5-indicator pointer-events-none absolute top-1 bottom-1 left-0 rounded-xl transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          indicator.ready ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          width: `${indicator.width}px`,
          transform: `translate3d(${indicator.left}px, 0, 0)`,
        }}
      />

      {items.map((item) => {
        const Icon = item.icon;
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={(node) => setButtonRef(item.id, node)}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative z-10 inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl font-semibold whitespace-nowrap transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
              size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
            } ${
              active
                ? 'glassy-tabs-v5-active text-teal-900 dark:text-teal-200'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {Icon && <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
