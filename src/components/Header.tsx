import React from "react";
import { Moon, Sun, PanelLeft, Clock } from "lucide-react";

interface HeaderProps {
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onToggleSidebar?: () => void;
  onOpenHistory?: () => void;
  historyCount?: number;
}

// The app has no accounts: the header holds the sidebar toggle, the title, the saved results
// in this browser and the theme switch
export const Header: React.FC<HeaderProps> = ({
  darkMode = false,
  onToggleDarkMode,
  onToggleSidebar,
  onOpenHistory,
  historyCount = 0,
}) => {
  return (
    <header className="w-full border-b border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#1E1B18] sticky top-0 z-30 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="p-1.5 -ml-1.5 text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-[#EDE8E1] rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] transition-colors cursor-pointer"
              title="Toggle sidebar (Batch, Outlets, Archive, Engine)"
              aria-label="Toggle navigation sidebar"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <a
            href="/"
            className="text-sm sm:text-base font-normal tracking-tight text-[#2D2A26] dark:text-[#EDE8E1] font-sans"
          >
            <h1>Truth Weaver: Digital Verification</h1>
          </a>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="flex items-center gap-1.5 px-2 h-8 text-xs text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-[#EDE8E1] rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] border border-transparent hover:border-[#E6E1DA] dark:hover:border-[#38332E] transition-colors cursor-pointer"
              title="Results saved in this browser"
            >
              <Clock className="w-4 h-4" />
              <span className="hidden sm:inline">Saved results</span>
              <span className="font-mono">{historyCount}</span>
            </button>
          )}

          {onToggleDarkMode && (
            <button
              type="button"
              id="theme-toggle-button"
              onClick={onToggleDarkMode}
              className="w-8 h-8 flex items-center justify-center text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-[#EDE8E1] transition-all rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] active:scale-95 border border-transparent hover:border-[#E6E1DA] dark:hover:border-[#38332E] cursor-pointer"
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400 pointer-events-none" />
              ) : (
                <Moon className="w-4 h-4 text-[#7D756D] dark:text-[#9E9589] pointer-events-none" />
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
