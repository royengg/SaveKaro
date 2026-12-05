import { useState } from "react";

export function useDealImage(deal?: { imageUrl: string | null; originalImageUrl?: string | null }) {
  const [failed, setFailed] = useState<string[]>([]);
  const imageUrl = [deal?.imageUrl, deal?.originalImageUrl].find(
    (url) => url && !failed.includes(url),
  );
  return {
    imageUrl,
    onImageError: () => {
      if (imageUrl) setFailed((previous) => previous.includes(imageUrl) ? previous : [...previous, imageUrl]);
    },
  };
}
