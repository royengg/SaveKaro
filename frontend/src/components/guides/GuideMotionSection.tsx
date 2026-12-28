import { lazy, Suspense, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  GUIDE_MOTION_CONFIG,
  type GuideMotionId,
} from "@savekaro/motion/guide-data";
import { useViewportActivity } from "@/hooks/useViewportActivity";

const GuideMotionPlayer = lazy(
  () => import("@/components/guides/GuideMotionPlayer"),
);

export default function GuideMotionSection({
  guideId,
}: {
  guideId: GuideMotionId;
}) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const config = GUIDE_MOTION_CONFIG[guideId];
  const { ref, isNearViewport, isActive } =
    useViewportActivity<HTMLElement>("500px 0px");

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => setPrefersReducedMotion(mediaQuery.matches);

    syncPreference();

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", syncPreference);
      return () => mediaQuery.removeEventListener("change", syncPreference);
    }

    mediaQuery.addListener(syncPreference);
    return () => mediaQuery.removeListener(syncPreference);
  }, []);

  return (
    <section
      ref={ref}
      className="content-wide"
    >
      <h2 className="sr-only">Video summary</h2>

      {isNearViewport ? (
        <Suspense
          fallback={
            <div className="grid aspect-video w-full place-items-center rounded-[20px] bg-[linear-gradient(135deg,#f8f3ec_0%,#f3eee7_100%)] text-center dark:bg-background dark:bg-none">
              <div className="grid justify-items-center gap-3 text-foreground/68">
                <Loader2 className="h-7 w-7 animate-spin" />
                <span className="text-sm font-medium">
                  Loading {config.eyebrow.toLowerCase()} summary
                </span>
              </div>
            </div>
          }
        >
          <GuideMotionPlayer
            guideId={guideId}
            autoPlay={isActive && !prefersReducedMotion}
            loop={!prefersReducedMotion}
          />
        </Suspense>
      ) : (
        <div className="aspect-video w-full rounded-[20px] bg-[linear-gradient(135deg,#f8f3ec_0%,#f3eee7_100%)] dark:bg-background dark:bg-none" />
      )}
    </section>
  );
}
