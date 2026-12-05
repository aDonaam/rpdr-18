import { useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

export function useSlotDrag(move, listReady) {
  const list = useRef(null);
  const pointer = useRef(null);
  const suppressClick = useRef(false);
  const [preview, setPreview] = useState(null);

  function start(event, index, select) {
    if (!event.isPrimary || event.button !== 0 || pointer.current) return;
    suppressClick.current = false;
    if (event.target.closest("[data-remove-slot]")) return;
    const rows = Array.from(list.current.querySelectorAll("[data-occupied]"));
    const top = list.current.getBoundingClientRect().top;
    const bounds = rows.map((row) => {
      const rect = row.getBoundingClientRect();
      return { top: rect.top - top, bottom: rect.bottom - top, height: rect.height };
    });
    const gap = parseFloat(getComputedStyle(list.current).rowGap) || 0;
    const drag = {
      id: event.pointerId, index, start: event.clientY - top, x: event.clientX,
      bounds, rows, gap, select,
    };
    pointer.current = drag;
    // Touch pointers already capture their original target, which also receives taps.
    if (event.pointerType !== "touch") event.currentTarget.setPointerCapture(event.pointerId);
  }

  function position(event, drag) {
    const y = event.clientY - list.current.getBoundingClientRect().top;
    const offset = y - drag.start;
    const source = drag.bounds[drag.index];
    const center = (source.top + source.bottom) / 2 + offset;
    let target = drag.index;
    for (const [index, row] of drag.bounds.entries()) {
      const midpoint = (row.top + row.bottom) / 2;
      if ((index < drag.index && center <= midpoint + 1) ||
          (index > drag.index && center >= midpoint - 1)) {
        if (index < drag.index) { target = index; break; }
        target = index;
      }
    }
    return { offset, target, displacement: source.height + drag.gap, index: drag.index };
  }

  function track(event) {
    const drag = pointer.current;
    if (drag?.id !== event.pointerId) return;
    const next = position(event, drag);
    if (drag.moved || Math.hypot(next.offset, event.clientX - drag.x) >= 6) {
      drag.moved = true;
      setPreview(next);
    }
  }

  function finish(event, canceled = false) {
    const drag = pointer.current;
    if (drag?.id !== event.pointerId) return;
    pointer.current = null;
    if (!drag.moved) {
      // A touch tap can end on the extended drag target without dispatching a click.
      if (!canceled && event.pointerType === "touch") drag.select();
      return;
    }
    suppressClick.current = true;
    const target = canceled ? drag.index : position(event, drag).target;
    const tops = drag.rows.map((row) => row.getBoundingClientRect().top);
    flushSync(() => {
      setPreview(null);
      move(drag.index, target);
    });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    drag.rows.forEach((row, index) => {
      const offset = tops[index] - row.getBoundingClientRect().top;
      if (offset) row.animate([{ translate: `0 ${offset}px` }, { translate: "0 0" }], {
        duration: 180, easing: "ease-out",
      });
    });
  }

  function rowProps(index) {
    if (!preview) return {};
    const { index: from, target, offset, displacement } = preview;
    let shift = 0;
    if (index === from) shift = offset;
    else if (index > from && index <= target) shift = -displacement;
    else if (index < from && index >= target) shift = displacement;
    return {
      "data-shifting": true,
      "data-dragging": index === from,
      style: { "--slot-shift": `${shift}px` },
    };
  }

  function allowSelect(event) {
    if (!event.detail || !suppressClick.current) return true;
    suppressClick.current = false;
    return false;
  }

  const trackPointer = useEffectEvent(track);
  const releasePointer = useEffectEvent((event) => finish(event, event.type === "pointercancel"));

  useEffect(() => {
    if (!listReady) return;
    const onPointerMove = (event) => trackPointer(event);
    const onPointerEnd = (event) => releasePointer(event);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      pointer.current = null;
    };
  }, [listReady]);

  return { list, rowProps, start, allowSelect };
}
