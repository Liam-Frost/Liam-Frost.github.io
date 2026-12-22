import LoadingImage from "./LoadingImage";
import { useState } from "react";

function isDarkLineArt(image: HTMLImageElement): boolean {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const context = canvas.getContext("2d");
  if (!context) return false;

  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  let pixels: Uint8ClampedArray;
  try {
    pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch {
    return false;
  }

  let transparent = 0;
  let visible = 0;
  let dark = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3];
    if (alpha < 16) transparent++;
    if (alpha < 192) continue;
    visible++;
    const max = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
    const min = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (max < 48 && max - min < 16) dark++;
  }

  // Limit recolouring to transparent, nearly black artwork, including antialiased image edges.
  return transparent >= canvas.width * canvas.height * 0.15 && visible > 0 && dark / visible > 0.98;
}

export default function HeroAvatar({ src }: { src: string }) {
  const [darkLineArt, setDarkLineArt] = useState(false);

  if (darkLineArt) {
    return (
      <span
        className="avatarPhoto avatarInk"
        aria-hidden="true"
        style={{ maskImage: `url(${JSON.stringify(src)})` }}
      />
    );
  }

  return (
    <LoadingImage
      className="avatarPhoto"
      src={src}
      alt=""
      fetchPriority="high"
      onLoad={(event) => setDarkLineArt(isDarkLineArt(event.currentTarget))}
    />
  );
}
