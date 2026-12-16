import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { normalizeBallot } from "./ballotSnapshot.mjs";

const SessionContext = createContext(null);

export function sessionRequest(path, body = {}, expectedAccount, signal) {
  return fetch(path, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", ...(expectedAccount && { "x-rr-account": expectedAccount }) },
    body: JSON.stringify(body),
  });
}

export function SessionProvider({ children }) {
  const [initialVotes, setInitialVotes] = useState(null);
  const [user, setUser] = useState(undefined);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ownership, setOwnership] = useState(0);
  const owner = useRef(null);
  const active = useRef(null);
  const mutation = useRef(null);
  const retry = useRef(null);
  const generation = useRef(0);

  const invalidate = useCallback(() => {
    active.current?.abort();
    active.current = null;
    clearTimeout(retry.current);
    mutation.current?.abort();
    mutation.current = null;
    setLogoutFailed(false);
    owner.current = null;
    setOwnership(++generation.current);
    setUser(undefined);
    setInitialVotes(null);
    setFailed(false);
  }, []);

  const check = useCallback(async function verify(early, canRetry = true) {
    if (active.current || mutation.current) return;
    clearTimeout(retry.current);
    const controller = early?.controller ?? new AbortController();
    active.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await (early ? early.response :
        sessionRequest("/api/rr-session", {}, undefined, controller.signal));
      let verified = null;
      let ballot = null;
      if (response?.status !== 401) {
        if (!response?.ok) throw Error("Session unavailable");
        const { userId, username, votes } = await response.json();
        if (early && votes) {
          ballot = normalizeBallot(votes);
          try {
            // A write in another tab can arrive while the document hydrates.
            if (early.voteRevision !== localStorage.getItem("rr_votes")) ballot = null;
          } catch {
            // Storage is optional. Ownership comes from the verified response.
          }
        }
        if (!userId || !username) throw Error("Missing session identity");
        verified = { userId, username };
      }
      if (active.current !== controller) return;
      if (owner.current && owner.current.userId !== verified?.userId) {
        setOwnership(++generation.current);
      }
      if (!verified || owner.current?.userId !== verified.userId || owner.current?.username !== verified.username) {
        setInitialVotes(ballot);
        owner.current = verified;
        setUser(verified);
      }
      setFailed(false);
    } catch {
      if (active.current !== controller) return;
      // Background failures retain a verified owner. Explicit changes already cleared it.
      if (canRetry) retry.current = setTimeout(() => void verify(null, false), 1000);
      else setFailed(true);
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) active.current = null;
    }
  }, []);

  const refreshSession = useCallback(() => check(), [check]);
  const ownershipChanged = useCallback(({ manualRetry = false } = {}) => {
    invalidate();
    if (manualRetry) setFailed(true);
    else void check();
  }, [check, invalidate]);

  // Resolve the operation only if it still owns this transition. A lost write
  // response can mean the cookie changed, so verify it before restoring the UI.
  const beginSessionChange = useCallback((action) => {
    invalidate();
    const operation = new AbortController();
    mutation.current = operation;
    function finish(verified, { rejected = false } = {}) {
      if (mutation.current !== operation) return false;
      mutation.current = null;
      // A response can be lost after the cookie changes. Invalidate peers
      // once, before recovery, so each tab verifies its own cookie even if
      // this tab goes offline. Verification itself never broadcasts.
      if (!rejected) {
        try {
          localStorage.setItem("rr_user", crypto.randomUUID?.() ?? String(Date.now()));
        } catch {
          // Storage availability does not affect the session.
        }
      }
      if (verified === undefined) {
        if (action === "logout") setLogoutFailed(true);
        void check();
        return false;
      }
      owner.current = verified;
      setUser(verified);
      return true;
    }
    return { finish, signal: operation.signal };
  }, [check, invalidate]);

  useEffect(() => {
    if (!failed || user !== undefined) return;
    window.addEventListener("online", refreshSession);
    return () => window.removeEventListener("online", refreshSession);
  }, [failed, user, refreshSession]);

  useEffect(() => {
    function storageChanged(event) {
      if (event.key === "rr_user" || event.key === null) ownershipChanged();
    }
    function visible() {
      if (document.visibilityState === "visible") void check();
    }
    function restored(event) {
      if (event.persisted) ownershipChanged();
    }
    void check(window.takeSessionCheck?.());
    const renewal = window.setInterval(visible, 15 * 60 * 1000);
    window.addEventListener("focus", visible);
    window.addEventListener("pageshow", restored);
    window.addEventListener("storage", storageChanged);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active.current?.abort();
      mutation.current?.abort();
      mutation.current = null;
      active.current = null;
      clearTimeout(retry.current);
      window.clearInterval(renewal);
      window.removeEventListener("focus", visible);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("storage", storageChanged);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [check, ownershipChanged]);

  const isCurrent = useCallback(() => generation.current === ownership, [ownership]);
  const sessionPending = user === undefined && !failed;
  return <SessionContext.Provider value={{ user, sessionPending, initialVotes, ownership, isCurrent, beginSessionChange, refreshSession, ownershipChanged }}>
    {logoutFailed && user && <div role="alert">Unable to log out. Please try again.</div>}
    {failed && user === undefined && <div role="status">Could not verify your sign-in.{" "}
      <button type="button" onClick={refreshSession}>Retry</button>
    </div>}
    {children}
  </SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
