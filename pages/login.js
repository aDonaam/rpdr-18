// pages/login.js
import { useState, useEffect } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { sessionRequest, useSession } from "../lib/session";

export default function LoginPage() {
  const router = useRouter();
  const { beginSessionChange, user, ownership } = useSession();
  const [submitting, setSubmitting] = useState(false);
  const [retryAfter, setRetryAfter] = useState(0);

  const [username, setUsername] = useState(null);
  const [pin, setPin] = useState("");
  const [formOwner, setFormOwner] = useState(ownership);
  if (formOwner !== ownership) {
    setFormOwner(ownership);
    setPin("");
    if (!submitting) setUsername(null);
  }
  const [error, setError] = useState("");
  const [info, setInfo] = useState(
    "Logging in will route you to the domain hub page."
  );

  useEffect(() => {
    if (retryAfter <= 0) return;
    const timer = setTimeout(() => setRetryAfter((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [retryAfter]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting || retryAfter > 0) return;
    setSubmitting(true);
    setError("");
    setInfo("Logging in...");
    const { finish, signal } = beginSessionChange("login");
    try {
      const response = await sessionRequest("/api/rr-login", { username: username ?? user?.username ?? "", pin }, undefined, signal);
      const data = await response.json();
      if (signal.aborted) return;
      if (response.ok && data.success && data.userId && data.username) {
        if (finish({ username: data.username, userId: data.userId })) await router.replace("/");
        return;
      }
      if ([400, 401, 403, 429].includes(response.status)) finish(undefined, { rejected: true });
      if (response.status === 429) setRetryAfter(data.retryAfter || 1);
      setError(data.error || "Unable to sign in. Please try again.");
    } catch {
      if (!signal.aborted) setError("Unable to sign in. Please try again.");
    } finally {
      if (signal.aborted) setUsername(null);
      finish();
      setSubmitting(false);
      setInfo("Logging in will route you to the domain hub page.");
    }
  }

  // ----- styles -----
  const pageStyle = {
    minHeight: "100vh",
    padding: "56px 24px",
    background: "#0c0c0c",
    color: "#e7e7e7",
  };

  const contentStyle = {
    width: "100%",
    maxWidth: "900px",
    margin: "0 auto",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
  };

  const titleStyle = {
    margin: 0,
    height: "58px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "48px",
    lineHeight: 1,
    fontWeight: 800,
    letterSpacing: "0.04em",
  };

  const descriptionStyle = {
    maxWidth: "560px",
    margin: "32px 0 0",
    fontSize: "18px",
    lineHeight: 1.5,
  };

  const formStyle = {
    width: "100%",
    maxWidth: "420px",
    marginTop: "32px",
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    textAlign: "left",
  };

  const labelStyle = {
    fontSize: "20px",
    fontWeight: 600,
  };

  const inputStyle = {
    boxSizing: "border-box",
    width: "100%",
    padding: "12px 14px",
    marginTop: "8px",
    marginBottom: "20px",
    borderRadius: "8px",
    border: "2px solid #f2f0eb",
    backgroundColor: "#202020",
    color: "#f2f0eb",
    outline: "none",
    fontSize: "18px",
    fontWeight: 400,
    fontFamily: "inherit",
    textAlign: "left",
  };

  const buttonStyle = {
    alignSelf: "center",
    padding: "9px 18px",
    borderRadius: "8px",
    border: "2px solid #f2f0eb",
    cursor: "pointer",
    backgroundColor: "#202020",
    color: "#f2f0eb",
    fontWeight: 600,
    fontSize: "20px",
    fontFamily: "inherit",
  };

  const returnLinkStyle = {
    display: "inline-block",
    marginTop: "32px",
    padding: "9px 18px",
    borderRadius: "8px",
    border: "2px solid #f2f0eb",
    background: "#202020",
    color: "#f2f0eb",
    textDecoration: "none",
    fontSize: "20px",
    fontWeight: 600,
  };

  const errorStyle = {
    color: "#f97373",
    marginTop: "16px",
    textAlign: "center",
  };

  const infoStyle = {
    color: "#e7e7e7",
    marginTop: "16px",
    textAlign: "center",
  };

  // ----- component render -----
  return (
    <div style={pageStyle}>
      <main style={contentStyle}>
        <h1 className="hub-title" style={titleStyle}>
          LOG IN TO DONAAM.APP
        </h1>

        <p style={descriptionStyle}>
          Enter the username and PIN provided to you. If you don&apos;t have an
          account yet, please contact Andrew to be added.
        </p>

        <form onSubmit={handleSubmit} style={formStyle}>
          <label style={labelStyle}>
            Username
            <input
              className="donaam-login-input"
              style={inputStyle}
              value={username ?? user?.username ?? ""}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="off"
            />
          </label>

          <label style={labelStyle}>
            PIN
            <input
              className="donaam-login-input"
              style={inputStyle}
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoComplete="off"
            />
          </label>

          <button type="submit" disabled={submitting || retryAfter > 0} style={buttonStyle}>
            {retryAfter > 0 ? "Try again in " + retryAfter + "s" : "Log in"}
          </button>

          {error && <div style={errorStyle}>{error}</div>}
          {info && <div style={infoStyle}>{info}</div>}
        </form>

        <Link href="/" style={returnLinkStyle}>
          Return to domain hub
        </Link>
      </main>
    </div>
  );
}
