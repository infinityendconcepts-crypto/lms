"use client";

import { useEffect, useRef } from "react";
import { HERO_IMAGES, type HeroImage } from "@/lib/frontend-assets";

export function HeroSlideshow({ slides = [...HERO_IMAGES] }: { slides?: HeroImage[] }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const slideKey = slides.join("|");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const slideElements = Array.from(root.querySelectorAll<HTMLElement>("[data-slide]"));
    if (slideElements.length === 0) return;

    let cleanup = () => {};
    let cancelled = false;

    (async () => {
      const { gsap } = await import("gsap");
      if (cancelled || !rootRef.current) return;

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        gsap.set(slideElements, { opacity: 0 });
        gsap.set(slideElements[0], { opacity: 1 });
        return;
      }

      gsap.set(slideElements, { opacity: 0, scale: 1.04 });
      gsap.set(slideElements[0], { opacity: 1, scale: 1 });

      const tl = gsap.timeline({ repeat: -1 });
      slideElements.forEach((slide, i) => {
        const next = slideElements[(i + 1) % slideElements.length];
        const start = i * 5;
        tl.to(slide, { scale: 1.04, duration: 5, ease: "none" }, start)
          .to(next, { opacity: 1, scale: 1, duration: 1.2, ease: "power2.inOut" }, start + 3.8)
          .to(slide, { opacity: 0, duration: 1.2, ease: "power2.inOut" }, start + 3.8)
          .set(slide, { scale: 1.04 }, start + 5);
      });

      cleanup = () => tl.kill();
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [slideKey]);

  const sources = slides.length ? slides : [...HERO_IMAGES];
  return (
    <div ref={rootRef} aria-hidden className="pointer-events-none absolute inset-0 -z-20 overflow-hidden">
      {sources.map((src) => (
        <div
          key={src}
          data-slide
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url('${src}')`, opacity: src === sources[0] ? 1 : 0 }}
        />
      ))}
    </div>
  );
}
