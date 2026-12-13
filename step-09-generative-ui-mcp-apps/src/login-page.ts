/**
 * Minimal HTML sign-in / sign-up page for the OAuth login flow (`/login`).
 * Supports returning to the OAuth authorize URL after authentication.
 */
export function renderLoginPage(redirectTo: string): string {
  const safeRedirect = JSON.stringify(redirectTo || "/");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Stockroom MCP — Sign In</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; margin: 0; }
    .card { background: #1e293b; padding: 2rem; border-radius: 12px; width: 100%; max-width: 380px; box-shadow: 0 10px 30px rgba(0,0,0,0.4); }
    h1 { margin: 0 0 0.5rem; font-size: 1.35rem; }
    p { margin: 0 0 1.25rem; color: #94a3b8; font-size: 0.9rem; }
    label { display: block; font-size: 0.85rem; margin-bottom: 0.35rem; color: #cbd5e1; }
    input { width: 100%; box-sizing: border-box; padding: 0.6rem 0.75rem; margin-bottom: 1rem; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; }
    button { width: 100%; padding: 0.65rem; border: none; border-radius: 8px; background: #3b82f6; color: #fff; font-weight: 600; cursor: pointer; margin-bottom: 0.5rem; }
    button.secondary { background: #334155; }
    .msg { margin-top: 0.75rem; font-size: 0.85rem; color: #f87171; min-height: 1.2em; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Stockroom MCP Sign In</h1>
    <p>Sign in or create an account to connect your MCP client.</p>
    <form id="authForm">
      <label for="name">Name (for sign up)</label>
      <input id="name" type="text" placeholder="Ali Raza" />
      <label for="email">Email</label>
      <input id="email" type="email" required placeholder="ali@karachifoods.pk" />
      <label for="password">Password</label>
      <input id="password" type="password" required minlength="8" placeholder="••••••••" />
      <button type="submit">Sign In</button>
      <button type="button" class="secondary" id="signupBtn">Create Account</button>
    </form>
    <div class="msg" id="msg"></div>
  </div>
  <script>
    const redirectTo = ${safeRedirect};
    const msg = document.getElementById("msg");
    const signInBtn = document.querySelector('button[type="submit"]');
    const signupBtn = document.getElementById("signupBtn");
    async function submitAuth(mode) {
      msg.textContent = "";
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;
      const name = document.getElementById("name").value.trim() || email.split("@")[0];
      const endpoint = mode === "signup" ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email";
      const payload = mode === "signup" ? { name, email, password } : { email, password };
      signInBtn.disabled = true;
      signupBtn.disabled = true;
      const activeBtn = mode === "signup" ? signupBtn : signInBtn;
      const prevLabel = activeBtn.textContent;
      activeBtn.textContent = mode === "signup" ? "Creating account..." : "Signing in...";
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          msg.textContent = err.message || "Authentication failed.";
          return;
        }
        window.location.href = redirectTo;
      } catch {
        msg.textContent = "Network error. Please try again.";
      } finally {
        activeBtn.textContent = prevLabel;
        signInBtn.disabled = false;
        signupBtn.disabled = false;
      }
    }
    document.getElementById("authForm").addEventListener("submit", (e) => {
      e.preventDefault();
      submitAuth("signin");
    });
    signupBtn.addEventListener("click", () => submitAuth("signup"));
  </script>
</body>
</html>`;
}

/**
 * Minimal OAuth consent page (`/consent`) so users can approve MCP client access.
 */
export function renderConsentPage(query: string): string {
  const safeQuery = JSON.stringify(query || "");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Stockroom MCP — Authorize Client</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; margin: 0; }
    .card { background: #1e293b; padding: 2rem; border-radius: 12px; width: 100%; max-width: 380px; box-shadow: 0 10px 30px rgba(0,0,0,0.4); }
    h1 { margin: 0 0 0.5rem; font-size: 1.35rem; }
    p { margin: 0 0 1.25rem; color: #94a3b8; font-size: 0.9rem; }
    button { width: 100%; padding: 0.65rem; border: none; border-radius: 8px; background: #22c55e; color: #052e16; font-weight: 700; cursor: pointer; margin-bottom: 0.5rem; }
    button.deny { background: #334155; color: #f8fafc; }
    .msg { margin-top: 0.75rem; font-size: 0.85rem; color: #f87171; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Authorize Stockroom MCP</h1>
    <p>Allow this MCP client to access your company's Stockroom notes?</p>
    <button id="approve">Allow Access</button>
    <button class="deny" id="deny">Deny</button>
    <div class="msg" id="msg"></div>
  </div>
  <script>
    const params = new URLSearchParams(${safeQuery});
    const oauthQuery = params.toString();
    const approveBtn = document.getElementById("approve");
    const denyBtn = document.getElementById("deny");
    async function decide(accept) {
      approveBtn.disabled = true;
      denyBtn.disabled = true;
      const activeBtn = accept ? approveBtn : denyBtn;
      const prev = activeBtn.textContent;
      activeBtn.textContent = accept ? "Authorizing..." : "Denying...";
      try {
        const res = await fetch("/api/auth/oauth2/consent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accept, oauth_query: oauthQuery }),
        });
        const data = await res.json().catch(() => ({}));
        const target = data.url || data.redirectURI;
        if (target) {
          window.location.href = target;
        } else {
          document.getElementById("msg").textContent = data.message || data.error_description || "Could not complete consent.";
        }
      } finally {
        activeBtn.textContent = prev;
        approveBtn.disabled = false;
        denyBtn.disabled = false;
      }
    }
    approveBtn.addEventListener("click", () => decide(true));
    denyBtn.addEventListener("click", () => decide(false));
  </script>
</body>
</html>`;
}
