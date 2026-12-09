/** next/image needs the basePath on string sources (see Next.js basePath docs). */
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function productImageSrc(file: string) {
  return `${base}/products/${encodeURIComponent(file)}`;
}
