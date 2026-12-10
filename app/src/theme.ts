/**
 * Light or dark, for all of Labs and the editor inside it (never a mix). Saved in this browser;
 * index.html applies it before the first paint, and Montage passes it on to the editor frame.
 */
export type Theme = "light" | "dark";
const KEY = "labs.theme";
export const savedTheme = (): Theme => (localStorage.getItem(KEY) === "dark" ? "dark" : "light");
export const applyTheme = (theme: Theme) => {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(KEY, theme);
};
