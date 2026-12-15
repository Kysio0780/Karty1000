import { useEffect, useRef } from "react";

/**
 * Ekran ładowania (wideo) przy pierwszym uruchomieniu aplikacji.
 * Pełny ekran, bez skipu i kontrolek; koniec po onEnded, błędzie odtwarzania
 * albo 4 s fallback (wideo 2,5 s, wolne ładowanie 1,1 MB nie jest ucinane).
 * prefers-reduced-motion: reduce -> finish natychmiast, bez martwego overlaya.
 */
export function SplashVideo({ onDone }: { onDone: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const doneRef = useRef(false);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    videoRef.current?.pause();
    onDone();
  };

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    v.preload = "auto";
    const onCanPlay = () => {
      v.play().catch(() => finish());
    };
    const onError = () => finish();
    v.addEventListener("canplay", onCanPlay, { once: true });
    v.addEventListener("error", onError, { once: true });
    timerRef.current = window.setTimeout(finish, 4000);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      v.removeEventListener("canplay", onCanPlay);
      v.removeEventListener("error", onError);
    };
    // finish jest idempotentny (doneRef); efekt ma działać raz na mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="splash-video" role="presentation" aria-hidden="true">
      <video
        ref={videoRef}
        src={`${import.meta.env.BASE_URL}ekran-ladowania-fade-black.mp4`}
        playsInline
        muted
        autoPlay
        preload="auto"
        onEnded={finish}
        onError={finish}
      />
    </div>
  );
}
