import assert from "node:assert/strict";
import test from "node:test";
import { calculateSeasonAlignment, rankAlignmentPairs, splitAlignmentRows } from "../lib/communityAlignment.mjs";

function recordsFor(user, votes, firstLook = 1) {
  return votes.map((vote, index) => ({ look_uuid: firstLook + index, user_id: user, vote }));
}

function calculate(user, ...records) {
  return calculateSeasonAlignment(records.flat().sort((left, right) => left.look_uuid - right.look_uuid), user);
}

test("overall alignment weights each vote comparison, and the two eligibility rules are independent", async () => {
  const result = await calculate("Subject",
    recordsFor("Subject", [...Array(10).fill("TOOT"), "skip", null]),
    recordsFor("Alpha", [...Array(8).fill("TOOT"), "BOOT", "BOOT", "TOOT"]),
    recordsFor("Beta", [...Array(5).fill(" toot "), ...Array(5).fill("BOOT"), "TOOT"]),
    recordsFor("Short", ["BOOT", "BOOT", null, "pending"]),
    recordsFor("Delta", Array(10).fill("TOOT"), 11),
    recordsFor("Isolated", Array(10).fill("TOOT"), 21),
    recordsFor(null, Array(10).fill("TOOT")),
  );

  assert.deepEqual(result.overall, {
    agreements: 13, percentage: (13 / 22) * 100,
    comparisons: 22,
    ranking: { rank: 2, direction: "least", eligible: 4, tied: false },
  });
  assert.deepEqual(result.pairs, [
    { userId: "Alpha", agreements: 8, comparisons: 10 },
    { userId: "Beta", agreements: 5, comparisons: 10 },
  ]);
});

test("insufficient, unavailable, and zero alignment are distinct", async () => {
  const nine = recordsFor("Subject", [...Array(9).fill("TOOT"), null, "absent"]);
  assert.deepEqual(await calculate("Subject", nine), { insufficient: true });
  assert.deepEqual(await calculate("Subject"), { insufficient: true });

  const ten = recordsFor("Subject", Array(10).fill("TOOT"));
  assert.deepEqual(await calculate("Subject", ten), {
    overall: { agreements: 0, percentage: null, comparisons: 0, ranking: null }, pairs: [],
  });
  assert.deepEqual(await calculate("Subject", ten, recordsFor("Short", ["BOOT"])), {
    overall: {
      agreements: 0, percentage: 0, comparisons: 1,
      ranking: { rank: 1, direction: "most", eligible: 1, tied: false },
    },
    pairs: [],
  });
});

test("overall ranks use exact fractions and handle ties from either direction", async () => {
  const subject = recordsFor("Subject", Array(1000).fill("TOOT"));
  const peer = recordsFor("Peer", [...Array(500).fill("TOOT"), ...Array(500).fill("BOOT")]);
  const close = recordsFor("Short", ["TOOT"]);
  const tied = await calculate("Subject", subject, peer);
  assert.deepEqual(tied.overall.ranking, { rank: 1, direction: "most", eligible: 2, tied: true });

  const extra = recordsFor("Subject", ["TOOT"], 1001);
  close[0].look_uuid = 1001;
  const higher = await calculate("Subject", subject, peer, extra, close);
  const lower = await calculate("Peer", subject, peer, extra, close);
  assert.equal(higher.overall.percentage.toFixed(1), lower.overall.percentage.toFixed(1));
  assert.deepEqual(higher.overall.ranking, { rank: 1, direction: "most", eligible: 2, tied: false });
  assert.deepEqual(lower.overall.ranking, { rank: 1, direction: "least", eligible: 2, tied: false });

  const low = recordsFor("Low", Array(10).fill("BOOT"));
  const middle = recordsFor("Middle", Array(10).fill("TOOT"));
  const high = recordsFor("High", Array(10).fill("TOOT"));
  const secondLow = recordsFor("SecondLow", Array(10).fill("BOOT"));
  const winner = recordsFor("Winner", Array(10).fill("TOOT"));
  const fromBottom = await calculate("Low", low, middle, high, secondLow, winner);
  assert.deepEqual(fromBottom.overall.ranking, { rank: 1, direction: "least", eligible: 5, tied: true });
});

test("individual ranks use exact ties, shared looks, and alphabetical order", () => {
  const peers = [
    ["Zelda", 5, 10], ["West", 10, 20], ["Ada", 5, 10], ["Violet", 501, 1001], ["Yuki", 4, 10],
  ];
  const pairs = peers.map(([userId, agreements, comparisons]) => ({ userId, agreements, comparisons }));
  const names = new Map(peers.map(([name]) => [name, name]));
  const rows = rankAlignmentPairs(pairs, names);
  assert.deepEqual(rows.map(({ username, rank }) => [username, rank]), [
    ["Violet", 1], ["West", 2], ["Ada", 2], ["Zelda", 2], ["Yuki", 5],
  ]);
  assert.equal(rows[0].percentage.toFixed(1), rows[1].percentage.toFixed(1));
});

test("collapsed boundaries include every exact tie and preserve a single descending list", () => {
  const rows = [1, 2, 3, 3, 5, 6, 7, 8, 8, 10, 11].map((rank, index) => ({ rank, userId: index }));
  const { top, middle, bottom } = splitAlignmentRows(rows);
  assert.deepEqual(top, rows.slice(0, 4));
  assert.deepEqual(middle, rows.slice(4, 7));
  assert.deepEqual(bottom, rows.slice(7));
  assert.deepEqual([...top, ...middle, ...bottom], rows);

  for (const ranks of [[], [1], [1, 2, 3, 4, 5, 6], [1, 2, 3, 3, 3, 3, 3, 8]]) {
    const group = ranks.map((rank, index) => ({ rank, userId: index }));
    const { top, middle, bottom } = splitAlignmentRows(group);
    assert.deepEqual(middle, []);
    assert.deepEqual([...top, ...bottom], group);
  }
});
