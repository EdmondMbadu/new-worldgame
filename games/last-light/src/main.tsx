import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useState } from "react";
import App from "./App";
import { menuPath } from "./menu-path";
import { t } from "./locale";
import "./style.css";
import "./journey.css";
// Racing is its own chunk: nothing on the deliveries page waits for it.
const RaceApp = lazy(() => import("./race/RaceApp"));
const raceCode = () => new URLSearchParams(location.search).get("race");
function Root() {
  const [race, setRace] = useState(raceCode);
  useEffect(() => {
    const back = () => setRace(raceCode());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function navigate(code: string | null, joinByCode = false) {
    history.pushState({ joinByCode }, "", menuPath(code));
    scrollTo(0, 0);
    setRace(code);
  }
  if (race === null) return <App onRace={join => navigate("", join)} />;
  return (
    <Suspense fallback={<div role="status" className="race-opening">{t("Opening race mode…")}</div>}>
      <RaceApp code={race} joinByCode={history.state?.joinByCode} onExit={() => navigate(null)} />
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(<Root />);
window.addEventListener("vite:preloadError", () => location.reload());
// After the first visit the game plays from the device, even on a weak connection.
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch(() => {});
  });
