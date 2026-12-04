import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { sessionRequest, useSession } from "./session";

const emptyVotes = Object.freeze({});

export function useVotes() {
  const router = useRouter();
  const { user, refreshSession } = useSession();
  const userId = user?.userId;
  const [saved, setSaved] = useState(null);
  const current = userId && saved?.userId === userId ? saved : null;
  const votes = useMemo(() => current ? { ...current.confirmed, ...current.pending } : emptyVotes, [current]);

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
            const own = state?.userId === userId ? state : null;
            return { userId, confirmed: { ...incoming, ...own?.confirmed }, pending: own?.pending || emptyVotes };
          });
        }
      } catch {
        // Retain existing vote state during transient errors.
      }
    }
    void loadVotes();
    return () => controller.abort();
  }, [userId, refreshSession]);

  async function submitVote(lookUuid, value) {
    if (user === undefined) {
      void refreshSession();
      throw new Error("Checking your sign-in. Please try again.");
    }
    if (!userId) {
      void router.push("/login");
      return false;
    }

    function finishVote(confirmed) {
      setSaved((state) => {
        if (state?.userId !== userId) return state;
        const pending = { ...state.pending };
        delete pending[lookUuid];
        return { userId, pending, confirmed: confirmed ? { ...state.confirmed, [lookUuid]: value } : state.confirmed };
      });
    }

    setSaved((state) => {
      const own = state?.userId === userId ? state : null;
      return { userId, confirmed: own?.confirmed || emptyVotes, pending: { ...own?.pending, [lookUuid]: value } };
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
    }
    finishVote(false);
    throw new Error("Unable to save your vote. Please try again.");
  }

  return { user, votes, submitVote };
}
