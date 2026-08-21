import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import ThumbnailStudio from "../app/ThumbnailStudio";
import "../app/globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThumbnailStudio />
  </StrictMode>,
);
