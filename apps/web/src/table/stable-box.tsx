import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * Výška, kterou si box drží: největší, jakou jeho obsah dosud potřeboval. Když se změní šířka (otočení telefonu, jiné
 * rozložení), začíná se znovu, protože se obsah zalomí jinak.
 */
export function lockedHeight(prev: { width: number; height: number }, measured: { width: number; height: number }): { width: number; height: number } {
  if (measured.width !== prev.width) return { width: measured.width, height: measured.height };
  return measured.height > prev.height ? { width: prev.width, height: measured.height } : prev;
}

/**
 * Box, který se nezmenšuje: pamatuje si největší výšku, jakou jeho obsah dosud potřeboval, a drží ji jako nejmenší výšku.
 * Widgety pod ním proto při hře neposkakují, když obsah na chvíli zmizí nebo se zkrátí (méně řádků, žádná zpráva).
 * `resetKey` zámek uvolní (sbalení widgetu, jiná sada widgetů); změna šířky ho uvolní sama.
 */
export function StableBox({ resetKey = '', className = '', children }: { resetKey?: string; className?: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const lock = useRef({ width: 0, height: 0 });
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = inner.current;
    const box = outer.current;
    lock.current = { width: 0, height: 0 };
    setHeight(0);
    if (!el || !box || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = lockedHeight(lock.current, { width: Math.round(box.getBoundingClientRect().width), height: Math.ceil(el.getBoundingClientRect().height) });
      if (next === lock.current) return;
      lock.current = next;
      setHeight(next.height);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(box);
    measure();
    return () => ro.disconnect();
  }, [resetKey]);
  return (
    <div ref={outer} className={`kd-lock ${className}`} style={{ ['--kd-lock' as string]: `${height}px` } as CSSProperties}>
      <div ref={inner}>{children}</div>
    </div>
  );
}
