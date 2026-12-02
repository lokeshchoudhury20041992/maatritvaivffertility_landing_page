// js/lead_popup.js
// "Request a Call Back" popup + floating button. Needs js/lead_form.js loaded
// before it; styles live in css/lead-form.css (added here if the page lacks it).
// Opens: after 20 s, at 45% scroll, or on exit intent (desktop) — once per
// browser session; never again for 7 days after a lead is submitted.
// Any element with data-lead-popup also opens it on click.

(function () {
    const SUBMITTED_KEY = "mt_popup_submitted_at";
    const SHOWN_KEY = "mt_popup_shown";
    const SUPPRESS_DAYS = 7;
    const DELAY_MS = 20000;
    const SCROLL_RATIO = 0.45;

    const store = {
        get(area, key) { try { return window[area].getItem(key); } catch (e) { return null; } },
        set(area, key, value) { try { window[area].setItem(key, value); } catch (e) { /* storage blocked */ } }
    };

    const recentlySubmitted = () => {
        const at = Number(store.get("localStorage", SUBMITTED_KEY) || 0);
        return at && Date.now() - at < SUPPRESS_DAYS * 864e5;
    };

    if (!document.querySelector('link[href$="css/lead-form.css"]')) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "css/lead-form.css";
        document.head.appendChild(link);
    }

    const html = `
<div class="lead-popup-overlay" id="leadPopup" role="dialog" aria-modal="true" aria-labelledby="leadPopupTitle">
  <div class="lead-card">
    <button type="button" class="lead-popup-close" aria-label="Close">&times;</button>
    <div class="lead-card-form">
      <div class="lead-card-head">
        <h3 id="leadPopupTitle">Request a Call Back</h3>
        <p>Share your details and our team will call you to answer your questions and help you book a consultation.</p>
      </div>
      <div class="lead-card-body">
        <form class="make-lead-form" data-no-alert>
          <input type="text" name="name" placeholder="Full Name *" required autocomplete="name" aria-label="Full Name">
          <input type="tel" name="contact_number" placeholder="Mobile Number *" required autocomplete="tel"
                 pattern="[0-9+\\s-]{10,15}" title="Please enter a valid mobile number" aria-label="Mobile Number">
          <select name="best_time_to_call" aria-label="Best Time to Call">
            <option value="" selected>Best Time to Call</option>
            <option value="Morning">Morning</option>
            <option value="Afternoon">Afternoon</option>
            <option value="Evening">Evening</option>
          </select>
          <textarea name="issue" placeholder="How can we help you? (optional)" aria-label="How can we help you?"></textarea>
          <button type="submit" class="lead-card-submit">Request Call Back</button>
          <p class="lead-card-note">By submitting, you agree to be contacted about your enquiry. See our <a href="privacy-policy.html">Privacy Policy</a>.</p>
        </form>
      </div>
    </div>
    <div class="lead-card-success">
      <h3>Thank you!</h3>
      <p>We have received your details. Our team will call you shortly.</p>
    </div>
  </div>
</div>`;
    const fab = '<button type="button" class="lead-popup-fab" data-lead-popup>&#128222; Request a Call Back</button>';

    document.body.insertAdjacentHTML("beforeend", html);

    // Pages with their own floating "Book" button reuse it; pages with another
    // floating bar get no extra button; all others get ours.
    const existingFloat = document.querySelector(".book-float a");
    if (existingFloat) existingFloat.setAttribute("data-lead-popup", "");
    else if (!document.querySelector(".floating-cta")) document.body.insertAdjacentHTML("beforeend", fab);

    const overlay = document.getElementById("leadPopup");
    const card = overlay.querySelector(".lead-card");
    const form = overlay.querySelector("form");
    let lastFocus = null;

    if (typeof window.bindLeadForm === "function") window.bindLeadForm(form);

    function open() {
        if (overlay.classList.contains("is-open")) return;
        lastFocus = document.activeElement;
        card.classList.remove("is-submitted");
        overlay.classList.add("is-open");
        store.set("sessionStorage", SHOWN_KEY, "1");
        setTimeout(() => form.querySelector("input[name=name]").focus(), 50);
    }

    function close() {
        overlay.classList.remove("is-open");
        if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    // Auto-open only once per session, and not if the visitor already enquired.
    function autoOpen() {
        if (store.get("sessionStorage", SHOWN_KEY) || recentlySubmitted()) return;
        // Don't interrupt someone typing in a form on the page.
        const active = document.activeElement;
        if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
        open();
    }

    overlay.querySelector(".lead-popup-close").addEventListener("click", close);
    overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });

    document.addEventListener("click", e => {
        const trigger = e.target.closest("[data-lead-popup]");
        if (trigger) { e.preventDefault(); open(); }
    });

    // Any lead form on the page (popup or inline) stops further auto-popups.
    document.addEventListener("lead:submitted", e => {
        store.set("localStorage", SUBMITTED_KEY, String(Date.now()));
        if (e.target === form) setTimeout(close, 4000);
    });

    // Hide floating CTAs while an on-page form is visible, so they don't cover it.
    const inlineCards = [...document.querySelectorAll(".lead-card")].filter(c => !overlay.contains(c));
    if (inlineCards.length && "IntersectionObserver" in window) {
        const visible = new Set();
        const floats = () => document.querySelectorAll(".lead-popup-fab, .book-float, .floating-cta");
        const observer = new IntersectionObserver(entries => {
            entries.forEach(en => en.isIntersecting ? visible.add(en.target) : visible.delete(en.target));
            floats().forEach(el => el.classList.toggle("lead-float-hidden", visible.size > 0));
        }, { threshold: 0.15 });
        inlineCards.forEach(c => observer.observe(c));
    }

    // Triggers
    setTimeout(autoOpen, DELAY_MS);

    const onScroll = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (max > 0 && window.scrollY / max >= SCROLL_RATIO) {
            window.removeEventListener("scroll", onScroll);
            autoOpen();
        }
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    if (window.matchMedia("(pointer:fine)").matches) {
        document.addEventListener("mouseout", e => {
            if (!e.relatedTarget && e.clientY <= 0) autoOpen();
        });
    }
})();
