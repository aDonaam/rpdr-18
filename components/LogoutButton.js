import { useState } from "react";
import { sessionRequest, useSession } from "../lib/session";

export default function LogoutButton({ style }) {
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
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" disabled={pending} onClick={signOut}
        style={{ background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer", ...style }}>
        Log out
      </button>
      {error && <span role="alert">Unable to log out. Please try again.</span>}
    </>
  );
}
