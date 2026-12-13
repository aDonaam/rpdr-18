import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const SessionContext = createContext(null);

export function sessionRequest(path, body = {}, expectedAccount) {
  return fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(expectedAccount && { "x-rr-account": expectedAccount }) },
    body: JSON.stringify(body),
  });
}

export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const revision = useRef(0);

  const acceptUser = useCallback((verified) => {
    revision.current += 1;
    setUser(verified);
    try {
      if (verified) localStorage.setItem("rr_user", JSON.stringify(verified));
      else localStorage.removeItem("rr_user");
    } catch {
      // Storage availability does not affect the session.
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const request = ++revision.current;
    try {
      const response = await sessionRequest("/api/rr-session");
      if (request !== revision.current) return;
      if (response.status === 401) acceptUser(null);
      else if (response.ok) {
        const { userId, username } = await response.json();
        if (request === revision.current) acceptUser({ userId, username });
      }
    } catch {
      // A failed request does not revoke a previously verified identity.
    }
  }, [acceptUser]);

  useEffect(() => {
    function storageChanged(event) {
      if (event.key === "rr_user" || event.key === null) void refreshSession();
    }
    function visible() {
      if (document.visibilityState === "visible") void refreshSession();
    }
    const bootstrap = window.setTimeout(refreshSession, 0);
    const renewal = window.setInterval(visible, 15 * 60 * 1000);
    window.addEventListener("focus", visible);
    window.addEventListener("storage", storageChanged);
    document.addEventListener("visibilitychange", visible);
    return () => {
      revision.current += 1;
      window.clearTimeout(bootstrap);
      window.clearInterval(renewal);
      window.removeEventListener("focus", visible);
      window.removeEventListener("storage", storageChanged);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refreshSession]);

  return <SessionContext.Provider value={{ user, acceptUser, refreshSession }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
