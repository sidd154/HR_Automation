/* eslint-disable @next/next/no-img-element */
export function PixelLogo({ className = "h-[48px]" }: { className?: string }) {
  return (
    <img
      src="/pixel-studios-logo.png"
      alt="Pixel Studios"
      className={`${className} w-auto object-contain select-none`}
    />
  );
}
