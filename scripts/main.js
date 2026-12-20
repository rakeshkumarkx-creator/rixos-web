/* ==========================================================================
   RIXOS GLOBAL DIGITAL ECOSYSTEM — Shared Layout, Smart Video & Animations
   ========================================================================== */

(function () {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const isRoute = (target) => {
    if (target === "index.html" && (path === "/" || path === "/index.html")) return true;
    return path.endsWith("/" + target) || path === "/" + target.replace(".html", "");
  };

  // 1. Reusable Sticky Header & Mobile Hamburger Menu
  const headerMount = document.getElementById("site-header-mount");
  if (headerMount) {
    const navItems = [
      { href: "index.html", label: "Home" },
      { href: "ecosystem.html", label: "Ecosystem" },
      { href: "business-plan.html", label: "Business Plan" },
      { href: "about.html", label: "About Us" },
      { href: "contact.html", label: "Contact" }
    ];

    const linksHtml = navItems
      .map(
        (item) =>
          `<a href="${item.href}" class="${isRoute(item.href) ? "is-active" : ""}">${item.label}</a>`
      )
      .join("");

    headerMount.innerHTML = `
      <header class="site-header">
        <div class="header-inner">
          <a href="index.html" class="brand-mark" aria-label="RIXOS Home">
            <img src="assets/rixos-logo-official.png" alt="RIXOS Crowned Lion Logo" class="brand-logo-img" />
            <span class="brand-text-wrap">
              <span class="brand-title">RIXOS</span>
              <span class="brand-sub">Global Digital Ecosystem</span>
            </span>
          </a>

          <nav class="nav-links" aria-label="Primary Navigation">
            ${linksHtml}
          </nav>

          <div class="header-actions">
            <button type="button" class="theme-toggle-btn" id="theme-toggle-btn" aria-label="Toggle Light/Night Mode" title="Toggle Theme">&#9790;</button>
            <a href="/login" data-auth-open="login" class="btn btn-outline">Login</a>
            <a href="/register" data-auth-open="register" class="btn btn-crimson">Register</a>
          </div>

          <button
            type="button"
            class="hamburger-btn"
            id="mobile-menu-toggle"
            aria-label="Toggle Menu"
            aria-expanded="false"
          >
            &#9776;
          </button>
        </div>

        <nav class="mobile-drawer" id="mobile-drawer" aria-label="Mobile Navigation">
          ${linksHtml}
          <div class="mobile-drawer-actions">
            <a href="/login" data-auth-open="login" class="btn btn-outline" style="flex:1;">Login</a>
            <a href="/register" data-auth-open="register" class="btn btn-crimson" style="flex:1;">Register</a>
          </div>
        </nav>
      </header>
    `;

    const toggleBtn = document.getElementById("mobile-menu-toggle");
    const drawer = document.getElementById("mobile-drawer");
    if (toggleBtn && drawer) {
      toggleBtn.addEventListener("click", () => {
        const open = drawer.classList.toggle("is-open");
        toggleBtn.setAttribute("aria-expanded", String(open));
      });
    }
  }

  // 2. Reusable Footer across all 5 pages
  const footerMount = document.getElementById("site-footer-mount");
  if (footerMount) {
    footerMount.innerHTML = `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid" style="display: block !important;">
            <div class="footer-col" style="text-align: center;">
              <a href="index.html" class="brand-mark" style="margin-bottom: 0.85rem; justify-content: center;">
                <img src="assets/rixos-logo-official.png" alt="RIXOS Logo" class="brand-logo-img" />
                <span class="brand-text-wrap">
                  <span class="brand-title">RIXOS</span>
                  <span class="brand-sub">Global Digital Ecosystem</span>
                </span>
              </a>
              <p style="margin: 0 auto; max-width: 420px;">
                One Connected World. Multiple Digital Experiences. Automated BNB Smart Chain
                (BEP-20) USDT settlement &amp; Web3 ecosystem showcase.
              </p>
            </div>
          </div>

          <div class="footer-bottom">
            <span>&copy; 2026 RIXOS GLOBAL DIGITAL ECOSYSTEM. All rights reserved.</span>
            <span>Developed by <strong style="color: #38bdf8;">Codevanta Technology</strong></span>
          </div>
        </div>
      </footer>
    `;
  }

  // 3. Scroll Reveal Animations
  const revealEls = document.querySelectorAll(".reveal");
  const revealObs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.02 }
  );
  revealEls.forEach((el) => revealObs.observe(el));

  // 4. Smart Video Playback — only ONE video plays at a time (Phase 1 perf fix).
  // Hero background videos carry data-smart-video too, so the observer handles
  // them; never force-play here (would bypass reduced-motion / save-data).
  const smartVideos = document.querySelectorAll("video[data-smart-video]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saveData = navigator.connection && navigator.connection.saveData;

  if (!reduceMotion && !saveData && smartVideos.length) {
    const pauseOthers = (playing) => {
      smartVideos.forEach((v) => {
        if (v !== playing && !v.paused) v.pause();
      });
    };
    const videoObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const vid = entry.target;
          if (entry.isIntersecting) {
            pauseOthers(vid);
            vid.play().catch(() => {});
          } else {
            vid.pause();                    // pause offscreen to save data/battery
          }
        });
      },
      { threshold: 0.35 }
    );
    smartVideos.forEach((v) => videoObs.observe(v));
  }
})();

// 5. Adaptive Night / Light Mode Toggle
(function () {
  const root = document.documentElement;
  const saved = localStorage.getItem("rixos-theme") || "dark";
  root.setAttribute("data-theme", saved);

  const btn = document.getElementById("theme-toggle-btn");
  const syncIcon = () => {
    if (!btn) return;
    btn.innerHTML = root.getAttribute("data-theme") === "light" ? "&#9728;" : "&#9790;";
  };
  syncIcon();

  if (btn) {
    btn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      root.setAttribute("data-theme", next);
      localStorage.setItem("rixos-theme", next);
      syncIcon();
    });
  }
})();

/* Auth modal — Join RIXOS / [data-auth-open] opens the Phase-2 portal
   login/register form right here (iframe), instead of leaving the site. */
(function () {
  var PORTAL = ""; // fixed: local routes
  var backdrop = document.createElement("div");
  backdrop.className = "auth-modal-backdrop";
  backdrop.setAttribute("aria-hidden", "true");
  backdrop.innerHTML =
    '<div class="auth-modal" role="dialog" aria-modal="true" aria-label="RIXOS Login and Registration">' +
    '<div class="auth-modal-head">' +
    '<div class="auth-modal-tabs">' +
    '<button type="button" class="auth-modal-tab" data-auth-tab="login">Login</button>' +
    '<button type="button" class="auth-modal-tab" data-auth-tab="register">Register</button>' +
    "</div>" +
    '<button type="button" class="auth-modal-close" aria-label="Close">&times;</button>' +
    "</div>" +
    '<iframe class="auth-modal-frame" title="RIXOS Member Login and Registration" loading="lazy"></iframe>' +
    "</div>";
  document.body.appendChild(backdrop);

  var frame = backdrop.querySelector(".auth-modal-frame");
  var tabs = backdrop.querySelectorAll(".auth-modal-tab");

  function setTab(tab) {
    tabs.forEach(function (b) { b.classList.toggle("is-active", b.getAttribute("data-auth-tab") === tab); });
    var src = PORTAL ? PORTAL + "/" + tab : "/" + tab;
    if (frame.getAttribute("src") !== src) frame.setAttribute("src", src);
  }
  function openAuth(tab) {
    setTab(tab === "register" ? "register" : "login");
    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }
  function closeAuth() {
    backdrop.classList.remove("is-open");
    backdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  document.addEventListener("click", function (e) {
    var trigger = e.target.closest("[data-auth-open]");
    if (trigger) {
      e.preventDefault();
      openAuth(trigger.getAttribute("data-auth-open"));
      return;
    }
    if (e.target === backdrop) closeAuth();
  });
  backdrop.querySelector(".auth-modal-close").addEventListener("click", closeAuth);
  tabs.forEach(function (b) {
    b.addEventListener("click", function () { setTab(b.getAttribute("data-auth-tab")); });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && backdrop.classList.contains("is-open")) closeAuth();
  });
})();
