import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { getFeaturedLookCatalog } from "../lib/featuredLooks";
import { sessionRequest, useSession } from "../lib/session";
import { useSlotDrag } from "../lib/useSlotDrag";
import PreviewImage from "./PreviewImage";
import styles from "../styles/FeaturedLooksEditor.module.css";

const SLOT_COUNT = 5;
const NOTE_LIMIT = 120;
const api = "/api/season-featured-looks";

function selectionItems(selections, catalog) {
  const byId = new Map(catalog.map((look) => [look.id, look]));
  return selections.slice().sort((a, b) => a.position - b.position).flatMap(({ look_id, note }) => {
    const look = byId.get(look_id);
    return look ? [{ ...look, personalNote: note ?? "" }] : [];
  });
}

function toPayload(items) {
  return items.map(({ id, personalNote }) => ({ look_id: id, note: personalNote || null }));
}

function LookLabel({ look, layout = "catalog" }) {
  return (
    <>
      <span className={styles.image}>
        {look.imageSrc ? (
          <PreviewImage src={look.imageSrc} layout={layout} alt="" draggable={false} width={764} height={1079} />
        ) : <span>No image yet</span>}
      </span>
      <span className={styles.lookLabel}>
        <strong>{look.display_name || look.queen}</strong>
        <span>{look.category}</span>
      </span>
    </>
  );
}

export default function FeaturedLooksEditor({ profileUserId, seasonId, onClose, onSave }) {
  const { ownershipChanged, isCurrent } = useSession();
  const dialog = useRef(null);
  const saving = useRef(false);
  const [catalog, setCatalog] = useState([]);
  const [initial, setInitial] = useState(null);
  const [draft, setDraft] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [reorderStatus, setReorderStatus] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const active = draft.find(({ id }) => id === activeId);
  const dirty = initial !== null && JSON.stringify(toPayload(draft)) !== initial;
  const full = draft.length >= SLOT_COUNT;
  const categories = new Map(catalog.map((look) => [look.categorySlug, look.category]));
  const query = search.trim().toLowerCase();
  const filtered = catalog.filter((look) => (!category || look.categorySlug === category) &&
    [look.display_name, look.queen, look.category].some((label) => label?.toLowerCase().includes(query)));

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const params = new URLSearchParams({ user_id: profileUserId, season_id: seasonId });
        const [looks, response] = await Promise.all([
          getFeaturedLookCatalog(seasonId),
          fetch(`${api}?${params}`, { cache: "no-store", signal: controller.signal }),
        ]);
        if (!response.ok) throw new Error("Selections unavailable");
        const { selections } = await response.json();
        if (controller.signal.aborted) return;
        const items = selectionItems(selections, looks);
        setCatalog(looks);
        setDraft(items);
        setInitial(JSON.stringify(toPayload(items)));
        setActiveId(items[0]?.id ?? null);
      } catch {
        if (!controller.signal.aborted) setLoadError("Could not load the season catalog or saved selections. Please try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, profileUserId, seasonId]);

  function dismiss() {
    if (saving.current) return;
    if (!dirty || window.confirm("Discard your unsaved changes?")) onClose();
  }

  function add(look) {
    if (full || draft.some(({ id }) => id === look.id)) return;
    setDraft([...draft, { ...look, personalNote: "" }]);
    setActiveId(look.id);
  }

  function remove(lookId) {
    const index = draft.findIndex(({ id }) => id === lookId);
    const remaining = draft.filter(({ id }) => id !== lookId);
    setDraft(remaining);
    if (activeId === lookId) setActiveId(remaining[Math.min(index, remaining.length - 1)]?.id ?? null);
  }

  function move(from, to) {
    if (from < 0 || to < 0 || to >= draft.length || from === to) return;
    const ordered = [...draft];
    const [look] = ordered.splice(from, 1);
    ordered.splice(to, 0, look);
    setDraft(ordered);
    setReorderStatus(`${look.display_name || look.queen} moved to slot ${to + 1}.`);
  }
  const drag = useSlotDrag(move, initial !== null);
  const searchInput = useRef(null);

  function updateNote(value) {
    const personalNote = Array.from(value).slice(0, NOTE_LIMIT).join("");
    setDraft(draft.map((look) => look.id === activeId ? { ...look, personalNote } : look));
  }

  async function save(event) {
    event.preventDefault();
    if (!isCurrent() || !dirty || saving.current) return;
    saving.current = true;
    setIsSaving(true);
    setSaveError("");
    try {
      const response = await sessionRequest(api, { season_id: seasonId, selections: toPayload(draft) }, profileUserId);
      if (!isCurrent() || !dialog.current) return;
      if ([401, 409].includes(response.status)) {
        ownershipChanged();
        return;
      }
      const result = await response.json();
      if (!isCurrent() || !dialog.current) return;
      if (!response.ok || !result.success) {
        setSaveError(result.error || "Could not save your featured looks. Please try again.");
        return;
      }
      onSave(selectionItems(result.selections, draft));
    } catch {
      setSaveError("Could not save your featured looks. Please try again.");
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="featured-editor-title"
      onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
    >
      <form className={styles.form} onSubmit={save}>
        <header className={styles.header}>
          <div>
            <h2 id="featured-editor-title">Edit featured looks</h2>
            <p>Your featured looks and personal notes are publicly visible.</p>
          </div>
          <button type="button" className={styles.button} aria-label="Close editor" disabled={isSaving} onClick={dismiss}>
            <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M1.7 1.7l6.6 6.6m0-6.6-6.6 6.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className={styles.scroll}>
          {loadError ? (
            <div className={styles.loadStatus}>
              <p role="alert">{loadError}</p>
              <button type="button" className={styles.button} onClick={() => { setLoadError(""); setAttempt(attempt + 1); }}>
                Try again
              </button>
            </div>
          ) : initial === null ? <p className={styles.loadStatus} role="status">Loading featured looks…</p> : (
            <fieldset className={styles.columns} disabled={isSaving}>
              <section className={styles.arrangement} aria-labelledby="featured-slots-title">
                <h3 id="featured-slots-title">Carousel order</h3>
                <p className={styles.reorderHint}>Drag and drop looks to rearrange their order.</p>
                <span id="featured-keyboard-reorder" className={styles.screenReaderOnly}>Press Up or Down to move this look.</span>
                <span role="status" className={styles.screenReaderOnly}>{reorderStatus}</span>
                <ol ref={drag.list} className={styles.slots}>
                  {Array.from({ length: SLOT_COUNT }, (_, index) => {
                    const look = draft[index];
                    return look ? (
                      <li
                        key={look.id}
                        className={styles.slot}
                        data-active={look.id === activeId}
                        data-occupied
                        onPointerDown={(event) => drag.start(event, index, () => setActiveId(look.id))}
                        onClick={(event) => { if (drag.allowSelect(event)) setActiveId(look.id); }}
                        {...drag.rowProps(index)}
                      >
                        <button
                          type="button"
                          className={styles.slotLook}
                          aria-pressed={look.id === activeId}
                          aria-label={`Edit note for slot ${index + 1}: ${look.display_name || look.queen}, ${look.category}`}
                          aria-describedby="featured-keyboard-reorder"
                          aria-keyshortcuts="ArrowUp ArrowDown"
                          onKeyDown={(event) => {
                            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                            event.preventDefault();
                            const handle = event.currentTarget;
                            flushSync(() => move(index, index + (event.key === "ArrowUp" ? -1 : 1)));
                            handle.focus({ preventScroll: true });
                            handle.scrollIntoView({ block: "nearest" });
                          }}
                        >
                          <span className={styles.rank} aria-hidden="true">{index + 1}</span>
                          <LookLabel look={look} layout="slot" />
                        </button>
                        <div className={styles.slotActions}>
                          <button type="button" className={styles.button} data-remove-slot aria-label={`Remove look from slot ${index + 1}`}
                            onClick={(event) => { event.stopPropagation(); remove(look.id); }}>×</button>
                        </div>
                      </li>
                    ) : (
                      <li key={`empty-${index}`} className={`${styles.slot} ${styles.empty}`}>
                        <span className={styles.rank}><span>{index + 1}</span></span><span>Empty slot</span>
                      </li>
                    );
                  })}
                </ol>
                {active && (
                  <div className={styles.note}>
                    <label htmlFor="featured-note">Personal note for slot {draft.indexOf(active) + 1}</label>
                    <textarea id="featured-note" rows={3} value={active.personalNote} onChange={(event) => updateNote(event.target.value)} aria-describedby="featured-note-count" />
                    <span id="featured-note-count">{Array.from(active.personalNote).length} / {NOTE_LIMIT} characters</span>
                  </div>
                )}
              </section>
              <section className={styles.browse} aria-labelledby="featured-catalog-title">
                <h3 id="featured-catalog-title">Season looks</h3>
                <div className={styles.filters}>
                  <div>
                    <label htmlFor="featured-search">Search looks</label>
                    <div className={styles.filterControl}>
                      <input id="featured-search" ref={searchInput} type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
                      {search && <button type="button" className={styles.clearSearch} aria-label="Clear search"
                        onClick={() => { setSearch(""); searchInput.current.focus(); }}>×</button>}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="featured-category">Category</label>
                    <div className={styles.filterControl}>
                      <select id="featured-category" value={category} onChange={(event) => setCategory(event.target.value)}>
                        <option value="">All categories</option>
                        {Array.from(categories, ([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
                      </select>
                      <span className={styles.selectArrow} aria-hidden="true">▼</span>
                    </div>
                  </div>
                </div>
                <p role="status" className={styles.count}>{draft.length} of {SLOT_COUNT} selected{full ? ". Remove a look to add another." : ""}</p>
                <div className={styles.catalogScroll} role="region" aria-label="Season look results" tabIndex={0}>
                {filtered.length ? (
                  <ul className={styles.catalog}>
                    {filtered.map((look) => {
                      const selected = draft.some(({ id }) => id === look.id);
                      return (
                        <li key={look.id}>
                          <button type="button" className={styles.card} disabled={selected || full} data-selected={selected} onClick={() => add(look)}>
                            <LookLabel look={look} />
                            {selected && <span className={styles.selected}>Selected</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p>{catalog.length ? "No looks match these filters." : "No looks are available for this season yet."}</p>}
                </div>
              </section>
            </fieldset>
          )}
        </div>
        <footer className={styles.footer}>
          {saveError && <p role="alert">{saveError}</p>}
          <div>
            <button type="button" className={styles.button} disabled={isSaving} onClick={onClose}>Cancel</button>
            <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={!dirty || isSaving}>
              {isSaving ? "Saving…" : "Save"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
