import { createRoot } from "react-dom/client";
import "./globals.css";
import Page from "./page";
import { firstPaint } from "./ui/appearance";

firstPaint();
createRoot(document.getElementById("root")!).render(<Page />);
