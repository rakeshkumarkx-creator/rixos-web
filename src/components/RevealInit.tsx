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
    if (smartVideos.length > 0 && "IntersectionObserver" in window) {
      const videoObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const vid = entry.target as HTMLVideoElement;
            if (entry.isIntersecting) {
              vid.muted = true;
              vid.playsInline = true;
              vid.loop = true;
              if (vid.preload === "none") vid.preload = "metadata";
              vid.play().catch(() => {});
            } else {
              vid.pause();
            }
          });
        },
        { threshold: 0.15 }
      );
      smartVideos.forEach((vid) => videoObserver.observe(vid));
      return () => videoObserver.disconnect();
    }
  }, [pathname]);

  return null;
}
