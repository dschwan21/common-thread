"use client";

import { useEffect, useState } from "react";

/**
 * Keeps the sticky bar honest about where the reader is: "Source 3 of 7",
 * plus a thin progress line in the rabbit hole's color.
 */
export function TrailProgress({ total }: { total: number }) {
  const [current, setCurrent] = useState(0);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-source-n]"));
    function update() {
      const line = window.innerHeight * 0.35;
      let n = 0;
      for (const el of els) {
        if (el.getBoundingClientRect().top <= line) n = Number(el.dataset.sourceN);
      }
      setCurrent(n);
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      setPct(max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [total]);

  return (
    <>
      <span className="pos mono" aria-live="polite">
        {total === 0 ? "No sources yet" : current === 0 ? `${total} ${total === 1 ? "source" : "sources"}` : `Source ${current} of ${total}`}
      </span>
      <span className="progress" style={{ width: `${pct}%` }} aria-hidden="true" />
    </>
  );
}
