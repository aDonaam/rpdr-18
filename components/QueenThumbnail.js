import PreviewImage from "./PreviewImage";

export default function QueenThumbnail({ bias = false, ...props }) {
  const size = bias ? 45 : 60;
  return (
    <PreviewImage
      {...props}
      layout={bias ? "biasThumbnail" : "thumbnail"}
      width={size}
      height={size}
      onError={(image) => {
        image.removeAttribute("srcset");
        image.removeAttribute("src");
      }}
    />
  );
}
