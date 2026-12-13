import { displayPercent } from "../lib/exactStats.mjs";
import { useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import LeaderboardHeaderBand from "./LeaderboardHeaderBand";
import LeaderboardPanels from "./LeaderboardPanels";
import { OverallStats } from "./OverallApproval";
import { MIN_ALIGNMENT_VOTES, splitAlignmentRows } from "../lib/communityAlignment.mjs";
import { seasonUserRoute } from "../lib/routeHelpers";
import { usernamePossessive } from "../lib/username";
import featuredStyles from "../styles/FeaturedLooks.module.css";
import countStyles from "../styles/LeaderboardCountBadge.module.css";
import styles from "../styles/CommunityAlignment.module.css";

const ordinalRules = new Intl.PluralRules("en", { type: "ordinal" });
const ordinalSuffix = { one: "st", two: "nd", few: "rd", other: "th" };

function rankingText(username, ranking) {
  if (!ranking) return null;
  const { rank, direction, eligible, tied } = ranking;
  if (eligible === 1) return `${username} is the only ranked user.`;
  const ordinal = `${rank}${ordinalSuffix[ordinalRules.select(rank)]}`;
  const position = direction === "least" ? "most independent" : "most aligned";
  return tied
    ? `${username} is tied for ${ordinal} ${position} out of ${eligible} users.`
    : `${username} is the ${ordinal} ${position} user of ${eligible}.`;
}

function AlignmentRow({ row, franchiseSlug, seasonNumber }) {
  const rankDigits = String(row.rank).length;
  return (
    <tr className={styles.row}>
      <td>
        <span className={styles.rank}>
          {rankDigits > 2
            ? <span className={styles.longRank} style={{ "--rank-digits": rankDigits }}>{row.rank}</span>
            : row.rank}
        </span>
      </td>
      <td><span className={styles.percentage}>{displayPercent(row.agreements, row.sharedLooks)}%</span></td>
      <th scope="row">
        <Link href={seasonUserRoute(franchiseSlug, seasonNumber, row.username)} className={styles.username}>{row.username}</Link>
      </th>
      <td aria-hidden="true">
        <span className={styles.track}><span style={{ width: `${row.percentage}%` }} /></span>
      </td>
      <td>
        <span className={countStyles.badge}>
          <span>{row.sharedLooks.toLocaleString("en-US")}</span>
          <span>looks</span>
        </span>
      </td>
    </tr>
  );
}

function AlignmentControlRow({ position, buttonRef, expanded, middleId, onToggle }) {
  return (
    <tr>
      <td colSpan={5} className={styles.toggleCell} data-position={position}>
        <div className={styles.divider}>
          <button ref={buttonRef} type="button" className={styles.toggle} aria-controls={middleId}
            aria-expanded={expanded} onClick={onToggle}>
            {expanded ? "Collapse list" : "Expand list"}
          </button>
        </div>
      </td>
    </tr>
  );
}

function AlignmentLeaderboard({ rows, franchiseSlug, seasonNumber }) {
  const [expanded, setExpanded] = useState(false);
  const expandButtonRef = useRef(null);
  const upperCollapseButtonRef = useRef(null);
  const restoreFocus = useRef(false);
  const middleId = useId();
  const { top, middle, bottom } = splitAlignmentRows(rows);
  const renderRow = (row) => <AlignmentRow key={row.username} row={row} franchiseSlug={franchiseSlug} seasonNumber={seasonNumber} />;
  useLayoutEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    const button = expanded ? upperCollapseButtonRef.current : expandButtonRef.current;
    if (!button?.isConnected) return;
    button.focus({ preventScroll: true });
    const { top, bottom } = button.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight) {
      button.scrollIntoView({ block: "center", behavior: "instant" });
    }
  }, [expanded]);
  const canExpand = middle.length > 0;
  function toggleList() {
    restoreFocus.current = true;
    setExpanded(!expanded);
  }

  return (
    <table className={styles.table} aria-label="Individual user alignment">
      <colgroup>
        <col className={styles.rankColumn} />
        <col className={styles.percentageColumn} />
        <col />
        <col className={styles.barColumn} />
        <col className={styles.looksColumn} />
      </colgroup>
      <thead>
        <tr className={styles.header}>
          <th scope="col">Rank</th>
          <th scope="col">Alignment</th>
          <th scope="col">Username</th>
          <td aria-hidden="true" />
          <th scope="col" className={styles.sampleHeader}>Sample</th>
        </tr>
      </thead>
      <tbody>
        {canExpand && expanded && (
          <AlignmentControlRow position="top" buttonRef={upperCollapseButtonRef} expanded middleId={middleId} onToggle={toggleList} />
        )}
        <tr key="most"><td colSpan={5} className={styles.groupLabel}>Most aligned users</td></tr>
        {top.map(renderRow)}
        {canExpand && !expanded && (
          <AlignmentControlRow position="collapsed" buttonRef={expandButtonRef} expanded={false} middleId={middleId} onToggle={toggleList} />
        )}
      </tbody>
      {canExpand && <tbody id={middleId} hidden={!expanded}>{expanded && middle.map(renderRow)}</tbody>}
      <tbody>
        {bottom.map(renderRow)}
        <tr><td colSpan={5} className={styles.groupLabel}>Least aligned users</td></tr>
        {canExpand && expanded && (
          <AlignmentControlRow position="bottom" expanded middleId={middleId} onToggle={toggleList} />
        )}
      </tbody>
    </table>
  );
}

export default function CommunityAlignment({ alignment, username, isMobile, franchiseSlug, seasonNumber, profileKey }) {
  const possessive = usernamePossessive(username);
  return (
    <LeaderboardPanels title="Community Alignment" subtitle={`${possessive} voting alignment with other users this season.`} isMobile={isMobile}>
      {alignment.error && <p className={featuredStyles.featured}>Community alignment could not be loaded.</p>}
      {alignment.insufficient && <p className={featuredStyles.featured}>Community alignment requires at least {MIN_ALIGNMENT_VOTES} valid votes this season.</p>}
      {alignment.overall && (
        <>
          <LeaderboardHeaderBand title={`${possessive} Overall Alignment`} />
          <OverallStats numerator={alignment.overall.agreements} count={alignment.overall.comparisons}
            countLabel={alignment.overall.comparisons === 1 ? "total comparison" : "total comparisons"}
            ranking={rankingText(username, alignment.overall.ranking)} />
        </>
      )}
      {alignment.rows && (alignment.rows.length ? (
        <AlignmentLeaderboard key={profileKey} rows={alignment.rows} franchiseSlug={franchiseSlug} seasonNumber={seasonNumber} />
      ) : (
        <p className={featuredStyles.featured}>No other users have voted on at least {MIN_ALIGNMENT_VOTES} of the same looks this season.</p>
      ))}
    </LeaderboardPanels>
  );
}
