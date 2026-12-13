export function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error("Invalid statistical count");
  return value;
}

export function percentage(toots, total) {
  return total ? toots / total * 100 : null;
}

// Round a rational percentage half up, including decimal midpoints that binary
// floating point would print just below the boundary. UI uses 0 or 1 places.
export function displayPercent(numerator, denominator, places = 1) {
  if (!denominator) return null;
  const d = BigInt(count(denominator));
  const scale = places === 1 ? 10n : 1n;
  const units = (BigInt(count(numerator)) * 200n * scale + d) / (2n * d);
  return places === 1 ? `${units / 10n}.${units % 10n}` : String(units);
}

const ordinalRules = new Intl.PluralRules("en", { type: "ordinal" });
export function ordinal(rank) {
  return rank + ({ one: "st", two: "nd", few: "rd", other: "th" }[ordinalRules.select(rank)]);
}

// Ascending fraction order. An undefined rate sorts below every measured rate.
export function compareRates(a, totalA, b, totalB) {
  [a, totalA, b, totalB].forEach(count);
  if (!totalA || !totalB) return Math.sign(totalA - totalB);
  const delta = BigInt(a) * BigInt(totalB) - BigInt(b) * BigInt(totalA);
  return delta > 0n ? 1 : delta < 0n ? -1 : 0;
}

export function compareLookApproval(a, b) {
  return compareRates(b.tootCount, b.overallVoteCount, a.tootCount, a.overallVoteCount)
    || b.overallVoteCount - a.overallVoteCount;
}

export function tally(rows, key, numerator, denominator) {
  const groups = new Map();
  for (const row of rows) {
    const id = row[key];
    const group = groups.get(id) ?? { toots: 0, totalVotes: 0 };
    group.toots = count(group.toots + count(row[numerator]));
    group.totalVotes = count(group.totalVotes + count(row[denominator]));
    groups.set(id, group);
  }
  return groups;
}

export function rankGroups(rows, nameField) {
  const order = (a, b) => compareRates(b.toots, b.totalVotes, a.toots, a.totalVotes);
  rows.sort((a, b) => order(a, b) || b.totalVotes - a.totalVotes
    || a[nameField].localeCompare(b[nameField]));
  let rank;
  return rows.map((row, index) => {
    if (!index || order(row, rows[index - 1])) rank = index + 1;
    return { ...row, approvalPct: percentage(row.toots, row.totalVotes), rank };
  });
}

export function rankOf(groups, id) {
  const current = groups.get(id);
  if (!current?.totalVotes) return null;
  let rank = 1;
  for (const other of groups.values()) {
    if (compareRates(other.toots, other.totalVotes, current.toots, current.totalVotes) > 0) rank++;
  }
  return rank;
}

export function validVote(raw) {
  const vote = raw?.trim().toUpperCase();
  return vote === "TOOT" || vote === "BOOT" ? vote : null;
}
