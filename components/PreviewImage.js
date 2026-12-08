import { useEffect, useRef, useState } from "react";
import previews from "../lib/imagePreviews.generated.json";
import { imagePreviewPath } from "../lib/imagePreviewPath.mjs";

const lookRatio = 764 / 1079;
const mobileLook = "min(290px, calc(100vw - 52px))";
const layouts = {
  card: { ratio: lookRatio, auto: true, sizes: [[mobileLook, "(max-width: 530px)"], ["260px"]] },
  carousel: { ratio: lookRatio, sizes: [[mobileLook, "(max-width: 600px)"], ["min(362px, calc(54.75vw - 42px))"]] },
  slot: { ratio: lookRatio, sizes: [["40px"]] },
  catalog: { ratio: lookRatio, auto: true, sizes: [["120px"]] },
  portrait: { ratio: 1, sizes: [["96px", "(max-width: 600px)"], ["120px"]] },
  thumbnail: { ratio: 1, sizes: [["32px", "(max-width: 600px)"], ["60px"]] },
  biasThumbnail: { ratio: 1, sizes: [["32px", "(max-width: 600px)"], ["45px"]] },
  logo: { sizes: [["90px", "(max-width: 1164px)"], ["120px"]] },
};

function getPreview(src) {
  if (!src?.startsWith("/drag-race/")) return undefined;
  const path = src.split(/[?#]/, 1)[0];
  if (previews[path]) return previews[path];
  try {
    return previews[decodeURIComponent(path)];
  } catch {
    return undefined;
  }
}

export default function PreviewImage({ src, ...props }) {
  return <ResponsiveImage key={src} src={src} {...props} />;
}

function ResponsiveImage({
  src, alt, layout, loading = "lazy", onLoad, onError, width, height, style, ...props
}) {
  const [originalOnly, setOriginalOnly] = useState(false);
  const ref = useRef(null);
  const notified = useRef(null);
  const asset = getPreview(src);
  let srcSet;
  let sizes;
  if (asset && !originalOnly) {
    const [version, sourceWidth, sourceHeight, widths] = asset;
    if (widths.some((candidate) => candidate > 0)) {
      srcSet = widths.map((candidate) => candidate > 0
        ? `/image-previews/${imagePreviewPath(version, candidate)} ${candidate}w`
        : `${src.replace(/[\s,]/g, encodeURIComponent)} ${-candidate}w`).join(", ");
      const { ratio, auto, sizes: sourceSizes } = layouts[layout];
      // A wide source fills a cover box by its height. Allow for the extra
      // source width outside the crop when choosing a responsive candidate.
      const cover = ratio ? sourceWidth / sourceHeight / ratio : 1;
      sizes = sourceSizes.map(([length, media]) => {
        const size = cover > 1.05 ? `calc(${length} * ${cover.toFixed(3)})` : length;
        return media ? `${media} ${size}` : size;
      }).join(", ");
      if (auto && loading === "lazy" && cover <= 1.05) sizes = `auto, ${sizes}`;
    }
  }
  if (layout === "logo" && asset) {
    [, width, height] = asset;
    style = { ...style, aspectRatio: `${width} / ${height}` };
  }

  function settle(image) {
    if (!image?.complete || !image.currentSrc) return;
    if (notified.current?.image === image && notified.current.src === image.currentSrc) return;
    notified.current = { image, src: image.currentSrc };
    if (image.naturalWidth) onLoad?.(image);
    else if (srcSet && new URL(image.currentSrc).pathname.startsWith("/image-previews/")) setOriginalOnly(true);
    else onError?.(image);
  }

  // Handle images that completed before React attached the event handlers.
  useEffect(() => {
    settle(ref.current);
  });

  return (
    // All variants are prepared ahead of time and served as static assets.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={originalOnly ? "original" : "responsive"}
      {...props}
      ref={ref}
      alt={alt}
      width={width}
      height={height}
      style={style}
      loading={loading}
      decoding="async"
      sizes={sizes}
      srcSet={srcSet}
      src={src || undefined}
      onLoad={(event) => settle(event.currentTarget)}
      onError={(event) => settle(event.currentTarget)}
    />
  );
}
