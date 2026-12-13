import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import Router from "next/router";
import { sessionRequest, useSession } from "./session";
import { createVoteRefresh } from "./voteRefresh.mjs";
import { validVote } from "./exactStats.mjs";

const emptyVotes = Object.freeze({});
const VotesContext = createContext(null);

function newAccount(userId) {
  return { account: { userId, pending: new Set(), version: 0, writes: new Map() },
    confirmed: emptyVotes, pending: emptyVotes, ready: !userId, error: false };
}

export function VotesProvider({ children }) {
  const { user, refreshSession } = useSession();
  const userId = user?.userId;
  const [saved, setSaved] = useState(() => newAccount(userId));
  const current = saved.account.userId === userId ? saved : newAccount(userId);
  if (current !== saved) setSaved(current);
  const { account } = current;
  const votes = useMemo(() => ({ ...(current.ready && current.confirmed), ...current.pending }), [current]);
  const [reload, setReload] = useState(0);
  const [refreshError, setRefreshError] = useState(false);
  const reconciler = useRef(null);

  useEffect(() => {
    const manager = createVoteRefresh(async () => {
      const ok = !Router.pathname.startsWith("/drag-race/[franchise]/[season]") ||
        await Router.replace(Router.asPath, undefined, { scroll: false });
      if (ok) setRefreshError(false);
      return ok;
    }, () => setRefreshError(true));
    reconciler.current = manager;
    const onError = (_, url) => manager.end(url);
    Router.events.on("routeChangeStart", manager.start);
    Router.events.on("routeChangeComplete", manager.end);
    Router.events.on("routeChangeError", onError);
    return () => {
      manager.dispose();
      Router.events.off("routeChangeStart", manager.start);
      Router.events.off("routeChangeComplete", manager.end);
      Router.events.off("routeChangeError", onError);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const start = account.version;
    async function loadVotes() {
      try {
        const response = await fetch("/api/user-votes", {
          headers: { "x-rr-account": userId }, signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) {
          if (!controller.signal.aborted && [401, 409].includes(response.status)) void refreshSession();
          throw Error("Unable to load votes");
        }
        const { votes: incoming } = await response.json();
        if (!incoming || Array.isArray(incoming) || typeof incoming !== "object") throw Error("Missing votes");
        const confirmed = {};
        for (const [id, raw] of Object.entries(incoming)) {
          const vote = validVote(raw);
          if (vote) confirmed[id] = vote;
        }
        for (const [id, write] of account.writes) {
          if (write.version > start) confirmed[id] = write.value;
        }
        if (!controller.signal.aborted) setSaved(state => state.account !== account ? state
          : { ...state, confirmed, ready: true, error: false });
      } catch {
        if (!controller.signal.aborted) setSaved(state => state.account !== account ? state
          : { ...state, ready: false, error: true });
      }
    }
    void loadVotes();
    return () => controller.abort();
  }, [account, userId, reload, refreshSession]);

  async function submitVote(lookUuid, value) {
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
        if ([401, 409].includes(response.status)) void refreshSession();
        throw Error("Vote was not confirmed");
      }
      const { vote } = await response.json();
      if (vote?.look_uuid !== lookUuid || vote?.vote !== value) throw Error("Unexpected vote receipt");
      committed = true;
      account.writes.set(lookUuid, { version: ++account.version, value });
      return true;
    } catch {
      // A lost response can follow a committed write. Reload the verified ballot.
      setReload(n => n + 1);
      throw Error("Unable to confirm your vote. Please check and try again.");
    } finally {
      account.pending.delete(lookUuid);
      setSaved(state => {
        if (state.account !== account) return state;
        const pending = { ...state.pending };
        delete pending[lookUuid];
        return { ...state, pending, ready: committed && state.ready,
          confirmed: committed ? { ...state.confirmed, [lookUuid]: value } : state.confirmed };
      });
      reconciler.current?.invalidate();
    }
  }
  return <VotesContext.Provider value={{ user, votes, confirmedVotes: user !== undefined && current.ready ? current.confirmed : null,
    voteLoadError: current.error, submitVote }}>
    {(current.error || refreshError) && <div role="status">Vote statistics could not be refreshed.{" "}
      <button type="button" onClick={() => { setReload(n => n + 1); void reconciler.current?.retry(); }}>Retry</button>
    </div>}
    {children}
  </VotesContext.Provider>;
}

export function useVotes() {
  return useContext(VotesContext);
}
