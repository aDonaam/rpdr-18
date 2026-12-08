import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { sessionRequest, useSession } from "./session";

const emptyVotes = Object.freeze({});
const VotesContext = createContext(null);

export function VotesProvider({ children }) {
  const router = useRouter();
  const { user, refreshSession } = useSession();
  const userId = user?.userId;
  const [saved, setSaved] = useState(() => newAccountVotes(userId));
  const current = saved.account.userId === userId ? saved : newAccountVotes(userId);
  if (current !== saved) setSaved(current);
  const { account } = current;
  const votes = useMemo(() => ({ ...current.confirmed, ...current.pending }), [current]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    async function loadVotes() {
      try {
        const response = await fetch("/api/user-votes", { signal: controller.signal });
        if (response.status === 401 && !controller.signal.aborted) void refreshSession();
        if (!response.ok) return;
        const { votes: incoming } = await response.json();
        if (!controller.signal.aborted) {
          setSaved((state) => {
            if (state.account !== account) return state;
            return { ...state, confirmed: { ...incoming, ...state.confirmed } };
          });
        }
      } catch {
        // Retain existing vote state during transient errors.
      }
    }
    void loadVotes();
    return () => controller.abort();
  }, [account, userId, refreshSession]);

  async function submitVote(lookUuid, value) {
    if (user === undefined) {
      void refreshSession();
      throw new Error("Checking your sign-in. Please try again.");
    }
    if (!userId) {
      void router.push("/login");
      return false;
    }

    // The same look can appear on multiple pages while its vote is saving.
    if (account.requests.has(lookUuid)) return false;
    account.requests.add(lookUuid);

    function finishVote(confirmed) {
      setSaved((state) => {
        if (state.account !== account) return state;
        const pending = { ...state.pending };
        delete pending[lookUuid];
        return { ...state, pending, confirmed: confirmed ? { ...state.confirmed, [lookUuid]: value } : state.confirmed };
      });
    }

    setSaved((state) => {
      if (state.account !== account) return state;
      return { ...state, pending: { ...state.pending, [lookUuid]: value } };
    });
    try {
      const response = await sessionRequest("/api/vote", { look_uuid: lookUuid, vote: value });
      if (response.ok) {
        finishVote(true);
        return true;
      }
      if (response.status === 401) {
        finishVote(false);
        void refreshSession();
        void router.push("/login");
        return false;
      }
    } catch {
      // Restore the previous vote below.
    } finally {
      account.requests.delete(lookUuid);
    }
    finishVote(false);
    throw new Error("Unable to save your vote. Please try again.");
  }

  return <VotesContext.Provider value={{ user, votes, submitVote }}>{children}</VotesContext.Provider>;
}

function newAccountVotes(userId) {
  return { account: { userId, requests: new Set() }, confirmed: emptyVotes, pending: emptyVotes };
}

export function useVotes() {
  return useContext(VotesContext);
}
