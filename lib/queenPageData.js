import { getLookDetailData, getSeasonRankData } from "./lookDetailData";

export async function getQueenPageData(context, queenSlug) {
  if (!await context.destination) return null;

  const [appearances, categories] = await Promise.all([
    context.getAppearances(),
    context.getCategories(),
  ]);

  // Step 3: Find the queen's appearance in this season
  const queenAppearance = appearances.find(
    (app) => app.queens && app.queens.slug === queenSlug
  );

  if (!queenAppearance) {
    // Queen does not appear in this season (or queen doesn't exist)
    return null;
  }

  // Step 4: Get the queen's display name for this season (may differ from canonical name)
  const queenName = queenAppearance.display_name || (queenAppearance.queens && queenAppearance.queens.display_name) || "";

  const categoryIds = categories.map((c) => c.category_id);

  // Build category sequence map for chronological ordering (authoritative season chronology)
  const categorySequenceMap = {};
  // Canonical category slug per category_id, so LookCard can link to the
  // canonical /categories/ route instead of re-deriving a slug from the
  // legacy display name.
  const categorySlugMap = {};
  const categoryNameMap = {};
  categories.forEach((cat) => {
    categorySequenceMap[cat.category_id] = cat.sequence;
    categorySlugMap[cat.category_id] = cat.slug;
    categoryNameMap[cat.category_id] = cat.display_name;
  });

  if (categoryIds.length === 0) {
    // Season exists but has no categories - return empty looks but valid queen
    return {
      initialLooks: [],
      queenName,
      queenSlug,
      queenImagePath: queenAppearance.image_path || null,
      initialPublicRank: null,
      initialTotalQueens: appearances.length,
      allLooksData: [],
      allVotesData: [],
      categorySequenceMap: {},
    };
  }

  const [{ looks: looksRaw, votes: allVotesData }, ranking] = await Promise.all([
    getLookDetailData((query) => query
      .eq("appearance_id", queenAppearance.appearance_id)
      .in("category_id", categoryIds)
      .order("sequence", { ascending: true })),
    getSeasonRankData(categoryIds, "appearance_id"),
  ]);

  if (!looksRaw) {
    // Query error - return no looks for this queen (they may not have any looks in this season)
    return {
      initialLooks: [],
      queenName,
      queenSlug,
      queenImagePath: queenAppearance.image_path || null,
      initialPublicRank: null,
      initialTotalQueens: appearances.length,
      allLooksData: [],
      allVotesData: [],
      categorySequenceMap,
    };
  }

  // Step 8: Aggregate votes per look row (latest per user per look)
  const latestByUserLook = {};
  (allVotesData || []).forEach((row) => {
    const lookId = String(row.look_uuid || "").trim();
    const userId = String(row.user_id || "").trim();
    const vote = String(row.vote || "").toUpperCase().trim();
    if (!lookId || !userId) return;
    if (vote !== "TOOT" && vote !== "BOOT") return;
    const key = `${lookId}::${userId}`;
    if (!latestByUserLook[key] || new Date(row.updated_at) > new Date(latestByUserLook[key].updated_at)) {
      latestByUserLook[key] = { lookId, vote, updated_at: row.updated_at };
    }
  });

  // Step 9: Calculate approval per look row
  const grouped = {};
  Object.values(latestByUserLook).forEach(({ lookId, vote }) => {
    if (!grouped[lookId]) grouped[lookId] = { toot: 0, total: 0 };
    grouped[lookId].total += 1;
    if (vote === "TOOT") grouped[lookId].toot += 1;
  });

  const looks = (looksRaw || []).map((look) => {
    const g = grouped[look.id];
    const categoryDisplayName = categoryNameMap[look.category_id] || "";
    const categorySlug = categorySlugMap[look.category_id] || null;
    if (!g || g.total === 0) {
      return {
        ...look,
        appearanceDisplayName: queenName,
        queenSlug,
        categoryDisplayName,
        categorySlug,
        overallApproval: null,
        overallVoteCount: 0,
        tootCount: 0,
      };
    }
    const pct = Math.round((g.toot / g.total) * 100);
    return {
      ...look,
      appearanceDisplayName: queenName,
      queenSlug,
      categoryDisplayName,
      categorySlug,
      overallApproval: pct,
      overallVoteCount: g.total,
      tootCount: g.toot,
    };
  });

  // Chronological order: category sequence (authoritative) first, then explicit
  // within-category look sequence, then a deterministic fallback.
  looks.sort((a, b) => {
    const catSeqA = categorySequenceMap[a.category_id] ?? 999;
    const catSeqB = categorySequenceMap[b.category_id] ?? 999;
    if (catSeqA !== catSeqB) return catSeqA - catSeqB;

    const lookSeqA = a.sequence !== null && a.sequence !== undefined ? a.sequence : 999;
    const lookSeqB = b.sequence !== null && b.sequence !== undefined ? b.sequence : 999;
    if (lookSeqA !== lookSeqB) return lookSeqA - lookSeqB;

    return String(a.id).localeCompare(String(b.id));
  });

  const allLooksData = ranking.looks;
  const allSeasonVotesData = ranking.votes ?? [];

  // Step 11: Calculate public rank of this queen within this season
  let initialPublicRank = null;
  let initialTotalQueens = appearances.length;
  if (allLooksData && allSeasonVotesData) {
    const appearanceNameById = {};
    appearances.forEach((app) => {
      appearanceNameById[app.appearance_id] = app.display_name || app.queens?.display_name || "";
    });

    // Group looks by normalized season appearance (within this season)
    const queenLooks = {};
    allLooksData.forEach((look) => {
      if (!appearanceNameById[look.appearance_id]) return;
      if (!queenLooks[look.appearance_id]) {
        queenLooks[look.appearance_id] = [];
      }
      queenLooks[look.appearance_id].push(look.id);
    });

    // Calculate public approval per queen (within this season)
    const queenPublicApprovals = {};
    Object.entries(queenLooks).forEach(([qName, lookIds]) => {
      let toots = 0, total = 0;
      (allSeasonVotesData || []).forEach((vote) => {
        if (lookIds.includes(vote.look_uuid)) {
          if (vote.vote === "TOOT") toots += 1;
          total += 1;
        }
      });
      queenPublicApprovals[qName] = total > 0 ? (toots / total) * 100 : 0;
    });

    // Build array of queens (season appearances) with approval percentages
    const queenRows = Object.entries(queenPublicApprovals).map(([appearanceId, approval]) => ({
      appearanceId,
      approval,
    }));

    // Sort by approval descending
    queenRows.sort((a, b) => b.approval - a.approval);

    // Assign ranks with tie handling (dense rank)
    let lastApproval = null;
    let currentRank = 0;
    queenRows.forEach((row, index) => {
      const approvalKey = row.approval.toFixed(6);
      if (index === 0 || approvalKey !== lastApproval) {
        currentRank = index + 1;
        lastApproval = approvalKey;
      }
      row.rank = currentRank;
    });

    // Find rank of current queen by appearance_id (not display name, which
    // may not be unique across appearances)
    const currentQueenRow = queenRows.find((row) => row.appearanceId === queenAppearance.appearance_id);
    initialPublicRank = currentQueenRow ? currentQueenRow.rank : null;
    initialTotalQueens = queenRows.length;
  }

  return {
    initialLooks: looks,
    queenName,
    queenSlug,
    queenImagePath: queenAppearance.image_path || null,
    initialPublicRank,
    initialTotalQueens,
    allLooksData: allLooksData || [],
    allVotesData: allSeasonVotesData || [],
    categorySequenceMap,
  };
}
