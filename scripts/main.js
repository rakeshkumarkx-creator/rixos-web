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
            <img src="assets/rixos-logo.jpg" alt="RIXOS Crowned Lion Logo" class="brand-logo-img" />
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
            <a href="login.html" class="btn btn-outline">Login</a>
            <a href="register.html" class="btn btn-crimson">Register</a>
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
            <a href="login.html" class="btn btn-outline" style="flex:1;">Login</a>
            <a href="register.html" class="btn btn-crimson" style="flex:1;">Register</a>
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
          <div class="footer-grid">
            <div class="footer-col">
              <a href="index.html" class="brand-mark" style="margin-bottom: 0.85rem;">
                <img src="assets/rixos-logo.jpg" alt="RIXOS Logo" class="brand-logo-img" />
                <span class="brand-text-wrap">
                  <span class="brand-title">RIXOS</span>
                  <span class="brand-sub">Global Digital Ecosystem</span>
                </span>
              </a>
              <p style="margin: 0; max-width: 320px;">
                One Connected World. Multiple Digital Experiences. Automated BNB Smart Chain
                (BEP-20) USDT settlement &amp; Web3 ecosystem showcase.
              </p>
            </div>

            <div class="footer-col">
              <h4>Navigation</h4>
              <ul class="footer-links">
                <li><a href="index.html">Home</a></li>
                <li><a href="ecosystem.html">Ecosystem</a></li>
                <li><a href="business-plan.html">Business Plan</a></li>
                <li><a href="about.html">About Us</a></li>
                <li><a href="contact.html">Contact</a></li>
              </ul>
            </div>

            <div class="footer-col">
              <h4>Ecosystem</h4>
              <ul class="footer-links">
                <li><a href="ecosystem.html#ai">AI Technology</a></li>
                <li><a href="ecosystem.html#blockchain">Blockchain &amp; Crypto</a></li>
                <li><a href="ecosystem.html#nft">NFT &amp; Metaverse</a></li>
                <li><a href="ecosystem.html#casino">Gaming &amp; Casino</a></li>
                <li><a href="business-plan.html#policy">BEP-20 Policy</a></li>
              </ul>
            </div>

            <div class="footer-col">
              <h4>Company &amp; Legal</h4>
              <ul class="footer-links">
                <li><a href="about.html">Dubai, UAE (25.2048&deg; N, 55.2708&deg; E)</a></li>
                <li><a href="contact.html">Official Support Portal</a></li>
                <li><a href="business-plan.html#policy">Terms &amp; Withdrawal Policy</a></li>
                <li><a href="contact.html#social">Social Channels (Pending)</a></li>
              </ul>
            </div>
          </div>

          <div class="footer-bottom">
            <span>&copy; 2026 RIXOS GLOBAL DIGITAL ECOSYSTEM</span>
            <span>Phase 1 Public Website &bull; USDT (BEP-20)</span>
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

  // 4. Smart Video Playback — all visible videos play together (group)
  const smartVideos = document.querySelectorAll("video[data-smart-video]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saveData = navigator.connection && navigator.connection.saveData;

  if (!reduceMotion && !saveData && smartVideos.length) {
    const videoObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const vid = entry.target;
          if (entry.isIntersecting) {
            vid.play().catch(() => {});   // play all visible videos together
          } else {
            vid.pause();                    // pause offscreen to save data/battery
          }
        });
      },
      { threshold: 0.1 }
    );
    smartVideos.forEach((v) => videoObs.observe(v));
  }

  // Hero background: always muted + loop + autoplay
  const heroVideo = document.querySelector("video.video-bg-media");
  if (heroVideo) {
    heroVideo.muted = true;
    heroVideo.loop = true;
    heroVideo.autoplay = true;
    heroVideo.play().catch(() => {});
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
