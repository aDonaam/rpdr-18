import LeaderboardHeaderBand from "./LeaderboardHeaderBand";
import OverallApproval from "./OverallApproval";
import LeaderboardPanels from "./LeaderboardPanels";
import { usernamePossessive } from "../lib/username";

export default function SeasonOverview({ seasonNumber, isMobile, approval, personal = false, username, children }) {
  return (
    <LeaderboardPanels
      title={`Season ${seasonNumber} Overview`}
      subtitle={personal && username
        ? `${usernamePossessive(username)} personal season reception and favorite runway looks.`
        : `${personal ? "Personal" : "Overall"} season reception and featured runway looks.`}
      isMobile={isMobile}
    >
      <>
        <LeaderboardHeaderBand title={personal && username
          ? `${usernamePossessive(username)} Overall Approval`
          : personal ? "Overall Personal Approval" : "Overall Public Approval"} />
        <OverallApproval {...approval} />
      </>
      {children}
    </LeaderboardPanels>
  );
}
