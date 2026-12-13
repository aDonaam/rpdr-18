// All callers select a unique, immutable UUID key and request an exact count.
// Count is for the remaining key range, even when PostgREST caps the response.
export async function* readPages(makeQuery, key) {
  let cursor, remaining;
  do {
    let query = makeQuery().order(key).limit(1000);
    if (cursor !== undefined) query = query.gt(key, cursor);
    const { data, count, error } = await query;
    if (error) throw error;
    if (!Array.isArray(data) || !Number.isSafeInteger(count) || count < data.length
      || (remaining !== undefined && remaining !== count) || (count && !data.length)) {
      throw Error("Incomplete or changing statistical result");
    }
    for (const row of data) {
      if (!row[key] || (cursor !== undefined && cursor >= row[key])) throw Error("Invalid page order");
      cursor = row[key];
      yield row;
    }
    remaining = count - data.length;
  } while (remaining);
}

export async function readRows(makeQuery, key) {
  const rows = [];
  for await (const row of readPages(makeQuery, key)) rows.push(row);
  return rows;
}
