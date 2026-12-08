/**
 * components/CategoryPage.js
 *
 * Shared presentation component for category-page views.
 * Used by both temporary (/category/[category]) and canonical
 * (/drag-race/[franchise]/[season]/categories/[category]) routes.
 *
 * All UI, state management, styling, and interactivity is defined here.
 * Routes inject season-aware data via props.
 */

import { useEffect, useMemo, useState, useRef } from "react";
import { useVotes } from "../lib/useVotes";
import LookCard from "./LookCard";
import { useLookApprovals } from "../lib/useLookApprovals";
import { getLookApprovalStats, getLookGroupRanks } from "../lib/lookApprovalStats";

export default function CategoryPage({
  initialLooks,
  categoryName,
  initialPublicRank,
  totalCategories: initialTotalCategories,
  allLooksData,
  allVotesData,
  franchiseSlug,
  seasonNumber,
}) {
  const { user, votes, submitVote } = useVotes();
  const { looks, handleVote } = useLookApprovals(initialLooks, submitVote);
  const [isMobile, setIsMobile] = useState(false);
  const [sortOption, setSortOption] = useState("chronological");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortBtnRef = useRef(null);
  const sortMenuRef = useRef(null);

  const { publicApproval, publicVoteCount, userApproval, userVoteCount } = getLookApprovalStats(looks, votes);
  const groupId = initialLooks[0]?.category_id;
  const userId = user?.userId;
  const { publicRank, userRank, totalGroups: totalCategories } = useMemo(() => {
    if (!groupId || !allLooksData || !allVotesData) {
      return { publicRank: groupId ? initialPublicRank : null, userRank: null, totalGroups: initialTotalCategories };
    }
    return getLookGroupRanks(allLooksData, allVotesData, "category_id", groupId, userId);
  }, [allLooksData, allVotesData, groupId, userId, initialPublicRank, initialTotalCategories]);

  useEffect(() => {
    function handleResize() {
      setIsMobile(window.innerWidth <= 600);
    }
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!sortMenuOpen) return;

    function handleClick(e) {
      if (sortBtnRef.current?.contains(e.target) || sortMenuRef.current?.contains(e.target)) {
        return;
      }
      setSortMenuOpen(false);
    }

    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [sortMenuOpen]);

  function mergeStyles(base, mobile) {
    if (!isMobile) return base;
    return { ...base, ...mobile };
  }

  const mobileApprovalHeaderStyle = { gap: "16px", flexDirection: "column" };

  function getSortedLooks() {
    const looksCopy = [...looks];

    // Every look here belongs to the same category, so looks.sequence (nullable,
    // within-category only) is the primary ordering key; the season-appearance
    // display name is the alphabetical fallback when sequence is absent.
    function lookSeq(look) {
      return look.sequence !== null && look.sequence !== undefined ? look.sequence : 999;
    }
    function appearanceName(look) {
      return look.appearanceDisplayName || look.display_name || "";
    }
    function deterministicFallback(a, b) {
      return String(a.id).localeCompare(String(b.id));
    }

    if (sortOption === "approval") {
      looksCopy.sort((a, b) => {
        const approvalDiff = (b.overallApproval || 0) - (a.overallApproval || 0);
        if (approvalDiff !== 0) return approvalDiff;
        const voteCountDiff = (b.overallVoteCount || 0) - (a.overallVoteCount || 0);
        if (voteCountDiff !== 0) return voteCountDiff;
        const seqDiff = lookSeq(a) - lookSeq(b);
        if (seqDiff !== 0) return seqDiff;
        const nameCmp = appearanceName(a).localeCompare(appearanceName(b));
        if (nameCmp !== 0) return nameCmp;
        return deterministicFallback(a, b);
      });
    } else {
      looksCopy.sort((a, b) => {
        const seqDiff = lookSeq(a) - lookSeq(b);
        if (seqDiff !== 0) return seqDiff;
        const nameCmp = appearanceName(a).localeCompare(appearanceName(b));
        if (nameCmp !== 0) return nameCmp;
        return deterministicFallback(a, b);
      });
    }

    return looksCopy;
  }

  const mobileContentStyle = { paddingTop: "0px", paddingLeft: "10px", paddingRight: "10px", paddingBottom: "32px" };
  const mobileHeaderStyle = { paddingTop: "0px", marginBottom: "2px" };

  return (
    <div style={styles.page}>
      <div style={mergeStyles(styles.content, mobileContentStyle)}>
        <header style={mergeStyles(styles.header, mobileHeaderStyle)}>
          <h1 style={styles.title}>{categoryName}</h1>
        </header>
        <div style={mergeStyles(styles.approvalHeaderContainer, isMobile ? mobileApprovalHeaderStyle : {})}>
          <div style={mergeStyles(styles.queenStatCol, isMobile ? styles.queenStatColMobile : {})}>
            <div style={styles.statLabel}>Public Approval</div>
            <div style={styles.statValue}>{publicApproval !== null ? `${publicApproval.toFixed(1)}%` : "—"}</div>
            {publicRank && totalCategories > 0 && <div style={styles.statRank}>{publicRank}{publicRank === 1 ? "st" : publicRank === 2 ? "nd" : publicRank === 3 ? "rd" : "th"} of {totalCategories} categories ({publicVoteCount} {publicVoteCount === 1 ? "vote" : "votes"})</div>}
          </div>
          <div style={mergeStyles(styles.queenStatCol, isMobile ? styles.queenStatColMobile : {})}>
            <div style={styles.statLabel}>{user ? `${user.username}'s Approval` : "Your Approval"}</div>
            <div style={styles.statValue}>{userApproval !== null ? `${userApproval.toFixed(1)}%` : "—"}</div>
            {userRank !== null && userVoteCount > 0 && totalCategories > 0 && <div style={styles.statRank}>{userRank}{userRank === 1 ? "st" : userRank === 2 ? "nd" : userRank === 3 ? "rd" : "th"} of {totalCategories} categories ({userVoteCount} {userVoteCount === 1 ? "vote" : "votes"})</div>}
          </div>
        </div>
        <p style={styles.subtitle}>
          All looks in the <b>{categoryName}</b> category.
        </p>
        <div style={styles.sorterContainer}>
          <button
            type="button"
            ref={sortBtnRef}
            onClick={() => setSortMenuOpen(!sortMenuOpen)}
            style={styles.sorterButton}
          >
            {sortOption === "chronological" ? "Chronological" : "Highest Public Approval"}
            <span style={styles.sorterArrow}>▼</span>
          </button>
          {sortMenuOpen && (
            <div style={styles.sorterMenu} ref={sortMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setSortOption("chronological");
                  setSortMenuOpen(false);
                }}
                style={styles.sorterMenuItem}
              >
                Chronological
              </button>
              <button
                type="button"
                onClick={() => {
                  setSortOption("approval");
                  setSortMenuOpen(false);
                }}
                style={styles.sorterMenuItem}
              >
                Highest Public Approval
              </button>
            </div>
          )}
        </div>
        <div style={styles.cardGrid}>
            {getSortedLooks().map((look, index) => (
              <LookCard
                key={look.id}
                look={look}
                userVote={votes[look.id] || null}
                onVote={handleVote}
                headerMode="category"
                priority={index === 0}
                franchiseSlug={franchiseSlug}
                seasonNumber={seasonNumber}
              />
            ))}
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "var(--theme-page-background)",
    color: "var(--theme-ground-text-primary)",
  },

  content: {
    padding: "0 24px 32px 24px", // left/right + bottom padding
  },

  header: {
    margin: "0",
    padding: "12px 0 0 0",
    textAlign: "center",
  },
  title: {
    fontSize: "32px",
    fontWeight: 500,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: "var(--theme-ground-text-primary)",
    margin: "0 0 20px 0",
    padding: 0,
    textAlign: "center",
    lineHeight: "1.2",
  },
  userBox: {
    fontSize: "14px",
    opacity: 0.9,
  },
  link: {
    color: "var(--theme-element-text-primary)",
    textDecoration: "underline",
    cursor: "pointer",
  },

  subtitle: {
    fontSize: "16px",
    fontWeight: 300,
    letterSpacing: "0.04em",
    fontStyle: "italic",
    opacity: 0.9,
    maxWidth: "640px",
    margin: "0 auto 20px auto",
    padding: "0",
    textAlign: "center",
    color: "var(--theme-ground-text-secondary)",
  },
  cardGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
    gridAutoRows: "1fr",
    gap: "16px",
  },
  approvalHeaderContainer: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "24px",
    marginBottom: "24px",
    padding: "0 12px",
  },
  queenStatCol: {
    flex: "0 1 auto",
    textAlign: "center",
    padding: "12px 16px",
    borderRadius: "12px",
    border: "2px solid var(--theme-element-border)",
    background: "var(--theme-element-fill)",
    minWidth: "188px",
  },
  queenStatColMobile: {
    maxWidth: "280px",
  },
  statLabel: {
    fontSize: "14px",
    fontWeight: 400,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: "var(--theme-element-text-secondary)",
    marginBottom: "6px",
    fontFamily: "Oswald, sans-serif",
  },
  statValue: {
    fontSize: "28px",
    fontWeight: 600,
    color: "var(--theme-element-text-primary)",
    fontFamily: "Oswald, sans-serif",
    marginBottom: "6px",
  },
  statRank: {
    fontSize: "14px",
    fontWeight: 400,
    letterSpacing: "0.04em",
    color: "var(--theme-element-text-secondary)",
    fontFamily: "Oswald, sans-serif",
    marginTop: "6px",
    whiteSpace: "nowrap",
  },
  sorterContainer: {
    display: "flex",
    justifyContent: "center",
    marginBottom: "36px",
    position: "relative",
  },
  sorterButton: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "8px 14px",
    fontSize: "16px",
    fontWeight: 400,
    letterSpacing: "0.04em",
    borderRadius: "16px",
    border: "2px solid var(--theme-element-border)",
    background: "var(--theme-element-fill)",
    color: "var(--theme-element-text-primary)",
    cursor: "pointer",
    fontFamily: "Oswald, sans-serif",
    outline: "none",
    textAlign: "center",
    transition: "all 0.15s ease",
    minWidth: "240px",
    justifyContent: "center",
  },
  sorterArrow: {
    fontSize: "11px",
    transition: "transform 0.2s ease",
    display: "inline-block",
  },
  sorterMenu: {
    position: "absolute",
    top: "calc(100% + 4px)",
    left: "50%",
    transform: "translateX(-50%)",
    width: "240px",
    background: "var(--theme-page-background)",
    border: "2px solid var(--theme-element-border)",
    borderRadius: "16px",
    boxShadow: "0 8px 24px rgba(0, 0, 0, 0.5)",
    zIndex: 1100,
    overflow: "hidden",
  },
  sorterMenuItem: {
    display: "block",
    width: "100%",
    padding: "8px 14px",
    color: "var(--theme-ground-text-primary)",
    background: "transparent",
    border: "none",
    fontSize: "14px",
    fontWeight: 300,
    letterSpacing: "0.06em",
    cursor: "pointer",
    transition: "background-color 0.15s ease",
    whiteSpace: "nowrap",
    fontFamily: "Oswald, sans-serif",
    textAlign: "left",
    outline: "none",
  },
};
