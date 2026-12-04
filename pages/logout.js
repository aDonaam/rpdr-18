import Link from "next/link";
import { useState } from "react";
import { sessionRequest, useSession } from "../lib/session";

export default function Logout() {
  const { acceptUser } = useSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setPending(true);
    setError(false);
    try {
      const response = await sessionRequest("/api/rr-logout");
      if (!response.ok) throw new Error("Logout failed");
      acceptUser(null);
      window.location.replace("/");
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <main style={{ padding: "56px 24px", textAlign: "center" }}>
      <h1>Log out</h1>
      <p>Log out on this browser?</p>
      <button type="button" disabled={pending} onClick={signOut}>Log out</button>{" "}
      <Link href="/">Cancel</Link>
      {error && <p role="alert">Unable to log out. Please try again.</p>}
    </main>
  );
}
