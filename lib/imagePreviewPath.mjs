export function imagePreviewPath(version, width) {
  return `${version.slice(0, 2)}/${version}-${width}.webp`;
}
