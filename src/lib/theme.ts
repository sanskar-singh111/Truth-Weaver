import { useEffect, useState } from "react";

const THEME_KEY = "truth_weaver_theme";

// Light or dark, kept in local storage and applied as the "dark" class on <html>
export function useDarkMode(): [boolean, () => void] {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    let dark = false;
    try {
      dark = (localStorage.getItem(THEME_KEY) || localStorage.getItem("osint_theme")) === "dark";
    } catch {
      // storage unavailable: light
    }
    // Applied before the first paint, so a dark page does not flash light and fade over
    document.documentElement.classList.toggle("dark", dark);
    return dark;
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    try {
      localStorage.setItem(THEME_KEY, darkMode ? "dark" : "light");
    } catch {
      // storage unavailable: the theme lasts for this page only
    }
  }, [darkMode]);

  return [darkMode, () => setDarkMode((prev) => !prev)];
}
