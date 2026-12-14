import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import Router from "next/router";
import { sessionRequest, useSession } from "./session";
import { createVoteRefresh } from "./voteRefresh.mjs";
import { votingPath } from "./voteRoutes.mjs";
import { validVote } from "./exactStats.mjs";

const emptyVotes = Object.freeze({});
const VotesContext = createContext(null);

function normalizeVotes(incoming) {
  const confirmed = {};
  for (const [id, raw] of Object.entries(incoming)) {
    const vote = typeof raw === "string" && validVote(raw);
    if (vote) confirmed[id] = vote;
  }
  return confirmed;
}

function newAccount(userId, ownership, initialVotes) {
  return { account: { userId, ownership, loaded: !!initialVotes, pending: new Set(), version: 0, writes: new Map() },
    confirmed: initialVotes ? normalizeVotes(initialVotes) : emptyVotes,
    pending: emptyVotes, ready: !userId || !!initialVotes, error: false };
}

export function VotesProvider({ children }) {
  const { user, initialVotes, refreshSession, ownership, ownershipChanged, isCurrent } = useSession();
  const userId = user?.userId;
  const [saved, setSaved] = useState(() => newAccount(userId, ownership, initialVotes));
  const current = saved.account.userId === userId && saved.account.ownership === ownership ? saved : newAccount(userId, ownership, initialVotes);
  if (current !== saved) setSaved(current);
  const { account } = current;
  const votes = useMemo(() => {
    const confirmed = current.ready ? current.confirmed : emptyVotes;
    return Object.keys(current.pending).length ? { ...confirmed, ...current.pending } : confirmed;
  }, [current]);
  const reload = useRef(null);
  const [refreshError, setRefreshError] = useState(false);
  const rejectedOwner = useRef(null);
  const route = useRef(null);
  const reconciler = useRef(null);

  useEffect(() => {
    const manager = createVoteRefresh(async () => {
      const ok = !Router.pathname.startsWith("/drag-race/[franchise]/[season]") ||
        await Router.replace(Router.asPath, undefined, { scroll: false });
      if (ok) setRefreshError(false);
      return ok;
    }, () => setRefreshError(true));
    reconciler.current = manager;
    function start(url) {
      route.current = url;
      manager.start(url);
    }
    function end(url) {
      if (route.current === url) route.current = null;
      manager.end(url);
    }
    const onError = (_, url) => end(url);
    Router.events.on("routeChangeStart", start);
    Router.events.on("routeChangeComplete", end);
    Router.events.on("routeChangeError", onError);
    return () => {
      manager.dispose();
      Router.events.off("routeChangeStart", start);
      Router.events.off("routeChangeComplete", end);
      Router.events.off("routeChangeError", onError);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let controller, timer, publicTimer;
    let disposed = false;
    let dirty = false;
    let publicDirty = false;
    let lastRead = account.loaded ? Date.now() : 0;
    let disconnected = !navigator.onLine;
    const onVotingPage = () => votingPath.test(route.current ?? Router.asPath);

    async function loadVotes() {
      if (controller || !isCurrent()) return;
      dirty = false;
      const start = account.version;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 15000);
      try {
        const response = await fetch("/api/user-votes", {
          headers: { "x-rr-account": userId }, signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) {
          if (!controller.signal.aborted && isCurrent() && [401, 409].includes(response.status)) {
            // Bound the loop if session verification keeps returning the rejected account.
            ownershipChanged({ manualRetry: rejectedOwner.current === userId });
            rejectedOwner.current = userId;
          }
          throw Error("Unable to load votes");
        }
        const { votes: incoming } = await response.json();
        if (controller.signal.aborted || !isCurrent() || dirty) return;
        rejectedOwner.current = null;
        if (!incoming || Array.isArray(incoming) || typeof incoming !== "object") throw Error("Missing votes");
        const confirmed = normalizeVotes(incoming);
        for (const [id, write] of account.writes) {
          if (write.version > start) confirmed[id] = write.value;
        }
        account.writes.clear();
        lastRead = Date.now();
        account.loaded = true;
        setSaved(state => state.account !== account ? state
          : { ...state, confirmed, ready: true, error: false });
      } catch {
        if (disposed || !isCurrent()) return;
        account.loaded = false;
        lastRead = 0;
        setSaved(state => state.account !== account ? state
          : { ...state, ready: false, error: true });
      } finally {
        clearTimeout(timeout);
        controller = null;
        if (dirty && !disposed && onVotingPage()) schedule();
      }
    }

    // A change during an outstanding read needs one subsequent snapshot.
    // A burst of notifications shares the same timer and request.
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!dirty || !onVotingPage() || !isCurrent() || document.hidden) return;
        if (account.pending.size || controller) return;
        void loadVotes();
      }, 60);
    }
    function invalidate(changed = true) {
      if (changed) dirty = true;
      if (!dirty) return;
      if (onVotingPage()) schedule();
    }
    function refreshPublic() {
      if (!publicDirty || publicTimer || document.hidden) return;
      publicTimer = setTimeout(() => {
        publicTimer = null;
        publicDirty = false;
        reconciler.current?.invalidate();
      }, 60);
    }
    function changed(event) {
      if (event.key !== "rr_votes") return;
      publicDirty = true;
      invalidate();
      refreshPublic();
    }
    function navigate(url) {
      if (votingPath.test(url) && (!account.loaded || (dirty && !document.hidden)) && !account.pending.size) void loadVotes();
    }
    function cancelled() {
      if (!route.current) navigate(Router.asPath);
    }
    function resume() {
      if (document.hidden) return;
      refreshPublic();
      if (!onVotingPage() || controller) return;
      if (dirty || Date.now() - lastRead > 60000) invalidate();
    }
    function offline() { disconnected = true; }
    function online() {
      if (disconnected && account.loaded) invalidate();
      else resume();
      disconnected = false;
    }
    reload.current = invalidate;
    navigate(route.current ?? Router.asPath);
    Router.events.on("routeChangeStart", navigate);
    Router.events.on("routeChangeError", cancelled);
    window.addEventListener("storage", changed);
    window.addEventListener("focus", resume);
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", resume);
    return () => {
      disposed = true;
      controller?.abort();
      clearTimeout(timer);
      clearTimeout(publicTimer);
      reload.current = null;
      Router.events.off("routeChangeStart", navigate);
      Router.events.off("routeChangeError", cancelled);
      window.removeEventListener("storage", changed);
      window.removeEventListener("focus", resume);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [account, userId, ownershipChanged, isCurrent]);

  async function submitVote(lookUuid, value) {
    if (!isCurrent()) return false;
    if (user === undefined) {
      void refreshSession();
      throw Error("Checking your sign-in. Please try again.");
    }
    if (!userId) { void Router.push("/login"); return false; }
    if (account.pending.has(lookUuid)) return false;
    account.pending.add(lookUuid);
    setSaved(state => state.account !== account ? state
      : { ...state, pending: { ...state.pending, [lookUuid]: value } });
    let committed = false;
    try {
      const response = await sessionRequest("/api/vote", { look_uuid: lookUuid, vote: value }, userId);
      if (!response.ok) {
        if (isCurrent() && [401, 409].includes(response.status)) ownershipChanged();
        throw Error("Vote was not confirmed");
      }
      const { vote } = await response.json();
      if (vote?.look_uuid !== lookUuid || vote?.vote !== value) throw Error("Unexpected vote receipt");
      committed = true;
      account.writes.set(lookUuid, { version: ++account.version, value });
      return true;
    } catch {
      // A lost response can follow a committed write. Reload the verified ballot.
      if (!isCurrent()) return false;
      throw Error("Unable to confirm your vote. Please check and try again.");
    } finally {
      account.pending.delete(lookUuid);
      if (isCurrent()) reload.current?.(!committed);
      setSaved(state => {
        if (state.account !== account) return state;
        const pending = { ...state.pending };
        delete pending[lookUuid];
        return { ...state, pending, ready: committed && state.ready,
          confirmed: committed ? { ...state.confirmed, [lookUuid]: value } : state.confirmed };
      });
      try {
        // Only a nonce crosses tabs, including when a receipt may have been lost.
        localStorage.setItem("rr_votes", crypto.randomUUID?.() ?? String(Date.now()));
      } catch {
        // Focus revalidation remains available when storage is disabled.
      }
      reconciler.current?.invalidate();
    }
  }
  return <VotesContext.Provider value={{ user, votes, ownership, confirmedVotes: user !== undefined && current.ready ? current.confirmed : null,
    voteLoadError: current.error, submitVote }}>
    {(current.error || refreshError) && <div role="status">Vote statistics could not be refreshed.{" "}
      <button type="button" onClick={() => { reload.current?.(); void reconciler.current?.retry(); }}>Retry</button>
    </div>}
    {children}
  </VotesContext.Provider>;
}

export function useVotes() {
  return useContext(VotesContext);
}
