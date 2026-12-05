import LeaderboardHeaderBand from "./LeaderboardHeaderBand";
import OverallApproval from "./OverallApproval";
import { sectionTitle, sectionSubtitle, tableWrapper } from "../styles/seasonLeaderboardStyles";
import { usernamePossessive } from "../lib/username";

const panelStyle = { ...tableWrapper, margin: 0, width: "100%" };

export default function SeasonOverview({ seasonNumber, isMobile, approval, personal = false, username, children }) {
  return (
    <section>
      <h2 style={sectionTitle}>Season {seasonNumber} Overview</h2>
      <p style={sectionSubtitle}>{personal && username
        ? `${usernamePossessive(username)} personal season reception and favorite runway looks.`
        : `${personal ? "Personal" : "Overall"} season reception and featured runway looks.`}</p>
      <div style={{ display: "grid", gap: "16px", margin: "16px auto", textAlign: "center", width: isMobile ? "98%" : "100%" }}>
        <div style={panelStyle}>
          <LeaderboardHeaderBand title={personal && username
            ? `${usernamePossessive(username)} Overall Approval`
            : personal ? "Overall Personal Approval" : "Overall Public Approval"} />
          <OverallApproval {...approval} />
        </div>
        {children && <div style={panelStyle}>{children}</div>}
      </div>
    </section>
  );
}
