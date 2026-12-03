import { Children, useEffect, useRef, useState } from "react";
import styles from "../styles/LeaderboardLayout.module.css";

export default function LeaderboardLayout({ children }) {
  const layoutRef = useRef(null);
  const [capacity, setCapacity] = useState(1);

  useEffect(() => {
    const layout = layoutRef.current;
    // CSS owns the breakpoints. Read its capacity to group modules in DOM order.
    function syncCapacity() {
      setCapacity(Number(getComputedStyle(layout).getPropertyValue("--column-capacity")) || 1);
    }

    const observer = new ResizeObserver(syncCapacity);
    observer.observe(layout);
    syncCapacity();
    return () => observer.disconnect();
  }, []);

  const modules = Children.toArray(children);
  const columnCount = Math.max(1, Math.min(capacity, modules.length));
  const columns = Array.from({ length: columnCount }, () => []);
  modules.forEach((module, index) => columns[index % columnCount].push(module));

  return (
    <div className={styles.container}>
      <div ref={layoutRef} className={styles.layout} style={{ "--column-count": columnCount }}>
        {columns.map((column, index) => (
          <div key={index} className={styles.column}>{column}</div>
        ))}
      </div>
    </div>
  );
}
