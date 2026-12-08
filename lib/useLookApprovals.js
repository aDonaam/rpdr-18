import { useState } from "react";
import { supabase } from "./supabaseClient";

// Keep vote response overrides attached to the server props that initiated them.
export function useLookApprovals(initialLooks, submitVote, roundApproval = true) {
  const [state, setState] = useState(() => ({ source: { initialLooks }, looks: initialLooks }));
  const current = state.source.initialLooks === initialLooks
    ? state
    : { source: { initialLooks }, looks: initialLooks };
  if (current !== state) setState(current);

  async function handleVote(lookUuid, value) {
    if (!(await submitVote(lookUuid, value))) return;

    try {
      const { data, error } = await supabase.from("votes").select("vote").eq("look_uuid", lookUuid);
      if (error || !data) return;
      const total = data.length;
      const toots = data.filter((row) => row.vote === "TOOT").length;
      const percentage = total > 0 ? (toots / total) * 100 : null;
      const overallApproval = percentage !== null && roundApproval ? Math.round(percentage) : percentage;

      setState((latest) => {
        if (latest.source !== current.source) return latest;
        const looks = latest.looks.map((look) => look.id === lookUuid
          ? { ...look, overallApproval, overallVoteCount: total }
          : look);
        return { ...latest, looks };
      });
    } catch {
      // Keep the last public totals when a refresh fails.
    }
  }

  return { looks: current.looks, handleVote };
}
