import { displayPercent } from "../lib/exactStats.mjs";
import RunwayCarousel from "./RunwayCarousel";
import LeaderboardHeaderBand from "./LeaderboardHeaderBand";
import { usernamePossessive } from "../lib/username";
import styles from "../styles/FeaturedLooks.module.css";

export default function FeaturedLooks({ selection, franchiseSlug, seasonNumber, username, action }) {
  const personal = Boolean(username);
  const title = personal
    ? `${usernamePossessive(username)} Favorite Looks from Season ${seasonNumber}`
    : `Highest Rated Looks from Season ${seasonNumber}`;
  const rankCounts = new Map();
  if (!personal) {
    for (const { rank } of selection.items ?? []) {
      rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1);
    }
  }
  const items = (selection.items ?? []).map((look) => {
    const name = look.display_name || look.queen;
    return {
      id: look.id,
      imageSrc: look.imageSrc,
      imageAlt: `${name} — ${look.category}`,
      name,
      category: look.category,
      note: look.lookNote,
      queenSlug: look.queenSlug,
      categorySlug: look.categorySlug,
      franchiseSlug,
      seasonNumber,
      ...(personal ? { personalNote: look.personalNote, noteAuthor: username } : {
        label: `Public rank: #${look.rank}${look.tied ? ` (${rankCounts.get(look.rank)}-way tie)` : ""}`,
        details: `Public approval: ${displayPercent(look.toots, look.total)}% (${look.total.toLocaleString("en-US")} votes)`,
      }),
    };
  });
  return (
    <>
      <LeaderboardHeaderBand title={title} action={action} />
      <section className={styles.featured} aria-label="Featured runway looks">
        {selection.error ? <p>Featured runway looks could not be loaded.</p> :
          <RunwayCarousel
            items={items}
            label={personal ? `Featured Looks of Season ${seasonNumber}` : "Highest rated looks from"}
            franchiseSlug={franchiseSlug}
            seasonNumber={seasonNumber}
            emptyMessage={personal ? "No featured looks selected yet." : "No runway looks have enough votes yet."}
          />}
      </section>
    </>
  );
}
