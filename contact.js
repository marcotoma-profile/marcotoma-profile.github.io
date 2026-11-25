// Modulo di contatto: validazione lato browser (per comodità) e invio a /api/contact.
// La validazione vera è sul server: questa serve solo a dare un riscontro immediato.
(() => {
  "use strict";
  const form = document.querySelector(".contact-form");
  if (!form || !window.fetch) return;

  const startedAt = Date.now();
  const status = form.querySelector(".form-status");
  const button = form.querySelector(".send");
  const label = button.querySelector("span");
  const message = form.querySelector("#cf-message");
  const counter = form.querySelector(".counter");

  const MESSAGES = {
    name: "Inserisci il tuo nome (almeno 2 caratteri).",
    email: "Inserisci un indirizzo email valido.",
    message: "Scrivi un messaggio di almeno 10 caratteri.",
  };

  const show = (text, kind) => {
    status.textContent = text;
    status.className = "form-status" + (kind ? ` is-${kind}` : "");
  };

  message.addEventListener("input", () => {
    counter.textContent = `${message.value.length} / 4000`;
  });

  form.querySelectorAll("input, textarea").forEach((el) => {
    el.addEventListener("input", () => el.removeAttribute("aria-invalid"));
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    for (const name of ["name", "email", "message"]) {
      const el = form.elements[name];
      el.value = el.value.trim();
      if (!el.checkValidity()) {
        el.setAttribute("aria-invalid", "true");
        el.focus();
        show(MESSAGES[name], "error");
        return;
      }
    }

    button.disabled = true;
    label.textContent = "Invio in corso…";
    show("", "");

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.elements.name.value,
          email: form.elements.email.value,
          message: form.elements.message.value,
          website: form.elements.website.value,
          ts: startedAt,
        }),
      });
      let data = {};
      try { data = await res.json(); } catch (e) { /* risposta non JSON */ }

      if (res.ok && data.ok) {
        form.reset();
        counter.textContent = "0 / 4000";
        show("Grazie, il messaggio è stato inviato. Ti risponderò all’indirizzo che hai indicato.", "ok");
      } else {
        show(data.error || "Non è stato possibile inviare il messaggio. Riprova più tardi.", "error");
      }
    } catch (e) {
      show("Connessione non riuscita. Controlla la rete e riprova.", "error");
    } finally {
      button.disabled = false;
      label.textContent = "Invia messaggio";
    }
  });
})();
