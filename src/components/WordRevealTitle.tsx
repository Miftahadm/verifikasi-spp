import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useEffect, useMemo, useRef } from 'react';

gsap.registerPlugin(ScrollTrigger);

interface WordRevealTitleProps {
  text: string;
  as?: 'h1' | 'h2' | 'h3';
  className?: string;
}

export function WordRevealTitle({ text, as = 'h2', className = '' }: WordRevealTitleProps) {
  const containerRef = useRef<HTMLHeadingElement | null>(null);
  const words = useMemo(() => text.trim().split(/\s+/).filter(Boolean), [text]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || words.length === 0) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const ctx = gsap.context(() => {
      const targets = el.querySelectorAll('.gsap-word-inner');
      if (!targets.length) return;

      gsap.fromTo(
        targets,
        {
          yPercent: 105,
          opacity: 0,
        },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.52,
          stagger: 0.055,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 94%',
            once: true,
          },
        }
      );
    }, el);

    return () => {
      ctx.revert();
    };
  }, [words]);

  const Tag = as;

  return (
    <Tag ref={containerRef} className={className} aria-label={text}>
      {words.map((word, index) => (
        <span
          key={`${word}-${index}`}
          className="inline-block overflow-hidden align-bottom pb-[0.06em]"
          aria-hidden="true"
        >
          <span className="gsap-word-inner inline-block will-change-transform">
            {word}
            {index < words.length - 1 ? '\u00A0' : ''}
          </span>
        </span>
      ))}
    </Tag>
  );
}
