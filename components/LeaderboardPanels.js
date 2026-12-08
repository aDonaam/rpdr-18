import { Children } from "react";
import { sectionTitle, sectionSubtitle, tableWrapper } from "../styles/seasonLeaderboardStyles";

const panelStyle = { ...tableWrapper, margin: 0, width: "100%" };

export default function LeaderboardPanels({ title, subtitle, isMobile, children }) {
  return (
    <section>
      <h2 style={sectionTitle}>{title}</h2>
      <p style={sectionSubtitle}>{subtitle}</p>
      <div style={{ display: "grid", gap: "16px", margin: "16px auto", textAlign: "center", width: isMobile ? "98%" : "100%" }}>
        {Children.map(children, (panel) => panel && <div style={panelStyle}>{panel}</div>)}
      </div>
    </section>
  );
}
