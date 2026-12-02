// js/lead_form.js
// Sends .make-lead-form submissions to the Netlify Function, which saves the
// lead to Supabase and forwards it to Pabbly. No keys live in this file.

const LEAD_ENDPOINT = "/.netlify/functions/submit-lead";
const GOOGLE_ADS_CONVERSION_SEND_TO = "AW-17172169546/eMF7COOzxMwcEMqGqvw_";
const ATTRIBUTION_KEY = "mt_attribution";
const ATTRIBUTION_PARAMS = ["gclid", "gbraid", "wbraid", "utm_source", "utm_medium", "utm_campaign"];

function trackConsultationConversion() {
    if (typeof window.gtag === "function") {
        window.gtag("event", "conversion", { send_to: GOOGLE_ADS_CONVERSION_SEND_TO });
    }
}

// Remember ad / UTM parameters from the landing URL for the rest of the visit.
function rememberAttribution() {
    const params = new URLSearchParams(window.location.search);
    const found = {};
    ATTRIBUTION_PARAMS.forEach(key => {
        if (params.get(key)) found[key] = params.get(key);
    });
    if (Object.keys(found).length) {
        try { localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(found)); } catch (e) { /* storage blocked */ }
    }
}

function readAttribution() {
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem(ATTRIBUTION_KEY) || "{}"); } catch (e) { /* ignore */ }
    // The Google Ads tag on every page stores ad clicks in _gcl_aw / _gcl_gb cookies.
    stored.has_google_ads_cookie = /(?:^|;\s*)_gcl_(aw|gb)=/.test(document.cookie);
    return stored;
}

function bindLeadForm(form) {
        if (form.dataset.leadBound) return;
        form.dataset.leadBound = "1";

        // Hidden honeypot field to catch spam bots.
        const trap = document.createElement("input");
        trap.type = "text";
        trap.name = "website";
        trap.tabIndex = -1;
        trap.autocomplete = "off";
        trap.setAttribute("aria-hidden", "true");
        trap.style.cssText = "position:absolute;left:-9999px;width:1px;height:1px;opacity:0;";
        form.appendChild(trap);

        form.addEventListener("submit", async event => {
            event.preventDefault();

            const submitBtn = form.querySelector('button[type="submit"]');
            const originalText = submitBtn ? submitBtn.textContent : "Submit";
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = "Submitting...";
            }

            try {
                const response = await fetch(LEAD_ENDPOINT, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        form: Object.fromEntries(new FormData(form).entries()),
                        source_page: window.location.pathname,
                        attribution: readAttribution()
                    })
                });

                if (!response.ok) throw new Error("Lead endpoint returned " + response.status);

                trackConsultationConversion();
                form.dispatchEvent(new CustomEvent("lead:submitted", { bubbles: true }));
                if (!form.hasAttribute("data-no-alert")) {
                    alert("Thank you! Your details have been submitted successfully.");
                }
                form.reset();

                // Shared lead card (css/lead-form.css): swap to the thank-you panel.
                form.closest(".lead-card")?.classList.add("is-submitted");
            } catch (error) {
                console.error("Submission error:", error);
                alert("There was an issue submitting your form. Please try again or call us.");
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = originalText;
                }
            }
        });
}

window.bindLeadForm = bindLeadForm;
rememberAttribution();

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".make-lead-form").forEach(bindLeadForm);
});
