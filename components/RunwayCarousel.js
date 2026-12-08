import { useEffect, useReducer, useState } from "react";
import Link from "next/link";
import { LookImagePreview } from "./LookCard";
import { seasonQueenRoute, seasonCategoryRoute } from "../lib/routeHelpers";
import styles from "../styles/RunwayCarousel.module.css";

const DISPLAY_MS = 5000;

function updateSlide(state, action) {
  if (action.type === "transitionEnd") {
    return action.transitionId === state.transitionId ? { ...state, previous: null } : state;
  }
  if (action.type === "toggle") {
    return {
      ...state,
      autoplay: action.enabled,
      target: !action.enabled && state.automaticTarget ? state.active : state.target,
      automaticTarget: action.enabled && state.automaticTarget,
    };
  }
  if (action.type === "ready") {
    if (state.ready.has(action.index)) return state;
    state = { ...state, ready: new Set([...state.ready, action.index]) };
  } else {
    const automatic = action.type === "advance";
    if (automatic && (state.autoplay === false || state.target !== state.active)) return state;
    const target = action.index ?? (state.target + action.step + action.count) % action.count;
    state = {
      ...state,
      target,
      autoplay: automatic ? state.autoplay : false,
      automaticTarget: automatic,
    };
  }
  if (state.target === state.active || !state.ready.has(state.target)) return state;
    return { ...state, previous: state.active, active: state.target, automaticTarget: false, transitionId: state.transitionId + 1 };
}

// Items supply id, imageSrc, imageAlt, name, category, and optional label and details.
export default function RunwayCarousel({ items, label, franchiseSlug, seasonNumber, emptyMessage = "No runway looks to display yet." }) {
  if (!items.length) return <p>{emptyMessage}</p>;
  const collectionKey = JSON.stringify(items.map(({ id, imageSrc }) => [id, imageSrc]));
  return <Carousel key={collectionKey} items={items} label={label} franchiseSlug={franchiseSlug} seasonNumber={seasonNumber} />;
}

function Carousel({ items, label, franchiseSlug, seasonNumber }) {
  const [{ active, previous, target, ready, autoplay, transitionId }, dispatch] = useReducer(updateSlide, {
    active: 0, previous: null, target: 0, ready: new Set(), transitionId: 0,
    autoplay: null, automaticTarget: false,
  });
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const count = items.length;
  const autoplayEnabled = autoplay ?? !reducedMotion;
  const next = (active + 1) % count;
  const activeReady = ready.has(active);

  useEffect(() => {
    if (previous == null) return undefined;
    const timer = setTimeout(() => dispatch({ type: "transitionEnd", transitionId }), 600);
    return () => clearTimeout(timer);
  }, [previous, transitionId]);

  useEffect(() => {
    if (count < 2) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReducedMotion(motion.matches);
    const updateVisibility = () => setVisible(!document.hidden);
    updateMotion();
    updateVisibility();
    motion.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      motion.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, [count]);

  useEffect(() => {
    if (count < 2 || !autoplayEnabled || !visible || active !== target || !activeReady) return;
    const timer = setTimeout(() => {
      if (!document.hidden) dispatch({ type: "advance", index: next });
    }, DISPLAY_MS);
    return () => clearTimeout(timer);
  }, [active, activeReady, autoplayEnabled, count, next, target, visible]);

  return (
    <div
      aria-label={label}
      aria-roledescription="carousel"
      role="group"
    >
      <div className={styles.stage}>
        {items.map((item, index) => (
          <figure
            key={item.id}
            className={styles.slide}
            data-active={index === active}
            data-previous={index === previous}
            aria-hidden={index !== active}
            inert={index !== active}
          >
            <figcaption className={styles.caption}>
              <strong className={styles.name}>
                {item.queenSlug ? <Link href={seasonQueenRoute(franchiseSlug, seasonNumber, item.queenSlug)}>{item.name}</Link> : item.name}
              </strong>
              <div className={styles.upperMetadata}>
                {item.categorySlug ? (
                  <Link className={styles.categoryPillLink} href={seasonCategoryRoute(franchiseSlug, seasonNumber, item.categorySlug)}>
                    <span className={`${styles.categoryPill} ${item.note ? styles.categoryPillWithNote : ""}`}>{item.category}</span>
                  </Link>
                ) : (
                  <span className={`${styles.categoryPill} ${item.note ? styles.categoryPillWithNote : ""}`}>{item.category}</span>
                )}
                {item.note && <div className={styles.note}>{item.note}</div>}
              </div>
            </figcaption>
            <div className={styles.imageRow}>
              <div className={styles.preview}>
                {(index === active || index === target || (ready.has(active) && index === next) || ready.has(index)) && (
                  <LookImagePreview
                    src={item.imageSrc}
                    alt={item.imageAlt}
                    layout="carousel"
                    loading="eager"
                    fetchPriority={index !== active && index !== target ? "low" : undefined}
                    onReady={() => dispatch({ type: "ready", index })}
                  />
                )}
              </div>
              {index === active && count > 1 && (
                <>
                  <button type="button" className={styles.previous} aria-label="Previous look" onClick={() => dispatch({ type: "navigate", step: -1, count })} />
                  <button type="button" className={styles.next} aria-label="Next look" onClick={() => dispatch({ type: "navigate", step: 1, count })} />
                </>
              )}
            </div>
            <div className={styles.details}>
              {item.label && <div className={styles.rank}>{item.label}</div>}
              {item.details && <div className={styles.approval}>{item.details}</div>}
              {item.personalNote?.trim() && (
                <>
                  <div className={styles.personalNote}>{item.personalNote}</div>
                  <div className={styles.noteAuthor}>— {item.noteAuthor}</div>
                </>
              )}
            </div>
          </figure>
        ))}
      </div>
      {count > 1 && (
        <>
          <div className={styles.dots} role="group" aria-label="Choose a look">
            {items.map((item, index) => (
              <button key={item.id} type="button" aria-current={index === active ? "true" : undefined}
                aria-label={`Show look ${index + 1}: ${item.name}, ${item.category}`}
                onClick={() => dispatch({ type: "navigate", index })} />
            ))}
          </div>
          <button type="button" role="switch" aria-label="Autoplay" aria-checked={autoplayEnabled}
            className={styles.playback} onClick={() => dispatch({ type: "toggle", enabled: !autoplayEnabled })}>
            <span className={styles.switchTrack} aria-hidden="true" />
            <span className={styles.playbackLabel}>Autoplay:</span>
            <span className={styles.playbackState}>{autoplayEnabled ? "ON" : "OFF"}</span>
          </button>
        </>
      )}
    </div>
  );
}
