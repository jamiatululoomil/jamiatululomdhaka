"use client";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

// data-reveal: নিজে ভেসে ওঠে | data-stagger: ভেতরের কার্ডগুলো একে একে আসে
export function useGsap(animate, deps = []) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => animate(gsap, ref.current), ref);
    ScrollTrigger.refresh();
    return () => ctx.revert();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

export function useReveal(deps = []) {
  return useGsap((g, root) => {
    const from = (targets, trigger, extra) =>
      g.from(targets, { y: 50, opacity: 0, duration: 0.7, ease: "power3.out", clearProps: "all", scrollTrigger: { trigger, start: "top 88%", once: true }, ...extra });
    root.querySelectorAll("[data-reveal]").forEach((el) => from(el, el));
    root.querySelectorAll("[data-stagger]").forEach((el) => from(el.children, el, { stagger: 0.09 }));
  }, deps);
}
