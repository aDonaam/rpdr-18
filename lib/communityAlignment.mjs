import { compareRates, count } from "./exactStats.mjs";

export const MIN_ALIGNMENT_VOTES = 10;

function compareFractions(left, right) {
  return compareRates(left.agreements, left.comparisons, right.agreements, right.comparisons);
}

function percentage({ agreements, comparisons }) {
  return (agreements / comparisons) * 100;
}

// Votes come from one season, in look order. The database has one row per user and look.
export async function calculateSeasonAlignment(votes, subjectId, expectedVotes) {
  const users = new Map();
  const pairs = new Map();
  const lookVotes = new Map();

  function countLook() {
    const toots = [...lookVotes.values()].filter((vote) => vote === "TOOT").length;
    const boots = lookVotes.size - toots;
    const subjectVote = lookVotes.get(subjectId);

    for (const [userId, vote] of lookVotes) {
      const counts = users.get(userId) ?? { validVotes: 0, agreements: 0, comparisons: 0 };
      counts.validVotes++;
      counts.comparisons = count(counts.comparisons + (lookVotes.size - 1));
      counts.agreements += (vote === "TOOT" ? toots : boots) - 1;
      users.set(userId, counts);

      if (subjectVote && userId !== subjectId) {
        const pair = pairs.get(userId) ?? { userId, agreements: 0, comparisons: 0 };
        pair.comparisons++;
        if (vote === subjectVote) pair.agreements++;
        pairs.set(userId, pair);
      }
    }
  }

  let lookId;
  for await (const { look_uuid, user_id, vote } of votes) {
    const value = vote?.trim().toUpperCase();
    if (!user_id || (value !== "TOOT" && value !== "BOOT")) continue;
    if (lookId !== look_uuid) {
      countLook();
      lookVotes.clear();
      lookId = look_uuid;
    }
    lookVotes.set(user_id, value);
  }
  countLook();

  const subject = users.get(subjectId);
  if (expectedVotes !== undefined && (subject?.validVotes ?? 0) !== expectedVotes) throw Error("Season votes changed during alignment retrieval");
  if ((subject?.validVotes ?? 0) < MIN_ALIGNMENT_VOTES) return { insufficient: true };

  const overall = { agreements: subject.agreements, percentage: null, comparisons: subject.comparisons, ranking: null };
  if (subject.comparisons > 0) {
    let mostRank = 1;
    let leastRank = 1;
    let eligible = 0;
    let ties = 0;

    for (const counts of users.values()) {
      if (counts.validVotes < MIN_ALIGNMENT_VOTES || !counts.comparisons) continue;
      eligible++;
      const order = compareFractions(counts, subject);
      if (order > 0) mostRank++;
      else if (order < 0) leastRank++;
      else ties++;
    }

    overall.percentage = percentage(subject);
    overall.ranking = {
      rank: Math.min(mostRank, leastRank),
      direction: mostRank <= leastRank ? "most" : "least",
      eligible,
      tied: ties > 1,
    };
  }

  return { overall, pairs: [...pairs.values()].filter(({ comparisons }) => comparisons >= MIN_ALIGNMENT_VOTES) };
}

export function rankAlignmentPairs(pairs, usernames) {
  const sorted = pairs.map((pair) => ({ ...pair, username: usernames.get(pair.userId) }));
  sorted.sort((left, right) => compareFractions(right, left)
    || right.comparisons - left.comparisons
    || left.username.localeCompare(right.username, "en"));

  let rank;
  return sorted.map((pair, index) => {
    if (!index || compareFractions(pair, sorted[index - 1])) rank = index + 1;
    return { agreements: pair.agreements, username: pair.username, rank, percentage: percentage(pair), sharedLooks: pair.comparisons };
  });
}

export function splitAlignmentRows(rows) {
  if (rows.length <= 6) return { top: rows, middle: [], bottom: [] };
  const topEnd = rows.findLastIndex(({ rank }) => rank === rows[2].rank) + 1;
  const bottomStart = Math.max(topEnd, rows.at(-3).rank - 1);
  return {
    top: rows.slice(0, topEnd),
    middle: rows.slice(topEnd, bottomStart),
    bottom: rows.slice(bottomStart),
  };
}
