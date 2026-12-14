/* Petit utilitaire partagé pour parler au serveur Django en JSON :
   - getCsrfToken() récupère le jeton de sécurité CSRF de Django,
   - fetchJson() envoie la requête (GET ou POST JSON/FormData) et lève une erreur claire en cas d'échec. */

export function getCsrfToken() {
  const inp = document.querySelector('input[name="csrfmiddlewaretoken"]');
  if (inp && inp.value) return inp.value;
  const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export function fetchJson(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = Object.assign({ Accept: "application/json" }, options.headers || {});
  let body = options.body;

  if (method !== "GET" && method !== "HEAD" && !headers["X-CSRFToken"]) {
    headers["X-CSRFToken"] = getCsrfToken();
  }
  if (body && !(body instanceof FormData) && typeof body !== "string") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  return fetch(url, Object.assign({}, options, { method, headers, body })).then((r) =>
    r.json().catch(() => ({})).then((d) => {
      if (!r.ok) {
        throw new Error(d.error || `${gettext("Erreur serveur")} (${r.status})`);
      }
      return d;
    })
  );
}
