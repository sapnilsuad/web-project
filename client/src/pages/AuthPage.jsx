import { useState } from "react";
import { api } from "../api";
import { errorMessage } from "../utils/taskHelpers.js";

export function AuthPage({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await api.post(
        `/auth/${mode}`,
        mode === "register" ? { fullName, email, password } : { email, password }
      );
      onAuth(response.data.user);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-brand">
        <div className="brand-mark">CF</div>
        <h1>ClubFlow</h1>
        <p>Organize People. Delegate Responsibilities. Achieve Together.</p>
        <div className="auth-flow">
          <span>Delegate</span><b>→</b><span>Progress</span><b>→</b><span>Review</span><b>→</b><span>Achieve</span>
        </div>
      </section>
      <section className="auth-card">
        <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
        <p className="muted">{mode === "login" ? "Sign in to your workspace" : "Register to join or create a club"}</p>
        <form onSubmit={submit}>
          {mode === "register" && (
            <label>
              Full name
              <input value={fullName} onChange={e => setFullName(e.target.value)} required />
            </label>
          )}
          <label>
            Email address
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required />
          </label>
          <label>
            Password
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
          </label>
          {error && <div className="error-message">{error}</div>}
          <button className="primary-button" disabled={busy}>
            {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <button className="link-button" onClick={() => setMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "New to ClubFlow? Create an account" : "Already have an account? Sign in"}
        </button>
      </section>
    </main>
  );
}
