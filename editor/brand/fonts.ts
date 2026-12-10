import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMarck } from "@remotion/google-fonts/MarckScript";
import { loadFont as loadRubik } from "@remotion/google-fonts/Rubik";

const subsets: ("latin" | "cyrillic")[] = ["latin", "cyrillic"];

// Loaded once at import time; Remotion waits for them before rendering.
loadInter("normal", { weights: ["500", "700", "800", "900"], subsets });
loadRubik("normal", { weights: ["700", "800", "900"], subsets });
loadMarck("normal", { weights: ["400"], subsets });
