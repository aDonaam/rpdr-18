import { useState } from "react";
import { useSession } from "../lib/session";
import FeaturedLooks from "./FeaturedLooks";
import FeaturedLooksEditor from "./FeaturedLooksEditor";
import LeaderboardHeaderBand from "./LeaderboardHeaderBand";
import styles from "../styles/FeaturedLooksEditor.module.css";
import { usernamePossessive } from "../lib/username";

export default function PersonalFeaturedLooks({ selection, franchiseSlug, seasonNumber, username, profileUserId, seasonId }) {
  const { user } = useSession();
  const canEdit = Boolean(profileUserId && user?.userId === profileUserId);
  const [saved, setSaved] = useState(null);

  return (
    <>
      <LeaderboardHeaderBand
        title={`${usernamePossessive(username)} Favorite Looks from Season ${seasonNumber}`}
        action={canEdit && (
          <EditFeaturedLooks profileUserId={profileUserId} seasonId={seasonId}
            onSave={(items) => setSaved({ initial: selection, selection: { items } })} />
        )}
      />
      <FeaturedLooks
        selection={saved && saved.initial === selection ? saved.selection : selection}
        franchiseSlug={franchiseSlug}
        seasonNumber={seasonNumber}
        username={username}
      />
    </>
  );
}

function EditFeaturedLooks({ profileUserId, seasonId, onSave }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`${styles.button} ${styles.editButton}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>Edit</button>
      {open && (
        <FeaturedLooksEditor
          profileUserId={profileUserId}
          seasonId={seasonId}
          onClose={() => setOpen(false)}
          onSave={(items) => {
            onSave(items);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
