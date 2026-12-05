export function usernamePossessive(username) {
  const value = username || "";
  return value + (/[sS]$/.test(value) ? "'" : "'s");
}
