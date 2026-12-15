"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function RevealInit() {
  const pathname = usePathname();

  useEffect(() => {
    const reveals = Array.from(document.querySelectorAll(".reveal"));
    if (reveals.length > 0 && "IntersectionObserver" in window) {
      const revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              revealObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08 }
      );
      reveals.forEach((el) => revealObserver.observe(el));
    } else {
      reveals.forEach((el) => el.classList.add("is-visible"));
    }

    const smartVideos = Array.from(
      document.querySelectorAll<HTMLVideoElement>("video[data-smart-video]")
    );
    smartVideos.forEach((vid) => {
      vid.muted = true;
      vid.playsInline = true;
      vid.loop = true;
      vid.play().catch(() => {});
    });
  }, [pathname]);

  return null;
}
