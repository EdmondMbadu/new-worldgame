import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useState } from "react";
import App from "./App";
import "./style.css";
import "./journey.css";
// Racing is its own chunk: nothing on the deliveries page waits for it.
const RaceApp = lazy(() => import("./race/RaceApp"));
const raceCode = () => { const q = new URLSearchParams(location.search); return q.has("race") ? q.get("race") || "" : null; };
function Root() {
  const [race, setRace] = useState(raceCode);
  useEffect(() => {
    const open = () => { history.pushState(null, "", `${location.pathname}?race`); scrollTo(0, 0); setRace(""); };
    const back = () => setRace(raceCode());
    window.addEventListener("last-light:race", open);
    window.addEventListener("popstate", back);
    return () => { window.removeEventListener("last-light:race", open); window.removeEventListener("popstate", back); };
  }, []);
  if (race === null) return <App />;
  return <Suspense fallback={<div style={{ background: "#0c1620", minHeight: "100dvh" }} />}><RaceApp code={race} onExit={() => { history.pushState(null, "", location.pathname); scrollTo(0, 0); setRace(null); }} /></Suspense>;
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
