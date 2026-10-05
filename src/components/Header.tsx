import React, { useState, useRef, useEffect } from "react";
import {
  User,
  Moon,
  Sun,
  PanelLeft,
  ChevronDown,
  ShieldCheck,
  Key,
  Archive,
  RotateCcw,
  Sparkles,
  ExternalLink,
  Check,
  Award,
  LogOut,
  Sliders,
  TrendingUp,
} from "lucide-react";
import {
  InvestigatorProfileModal,
  AnalystProfile,
} from "./InvestigatorProfileModal";

interface HeaderProps {
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onToggleSidebar?: () => void;
  onOpenHistory?: () => void;
  onOpenTrends?: () => void;
  historyCount?: number;
}

const DEFAULT_PROFILE: AnalystProfile = {
  name: "Sanskar",
  role: "Senior Forensic Investigator",
  email: "analyst@example.com",
  organization: "Truth Weaver Intelligence Group",
  clearanceLevel: "Level 3 OSINT Specialist",
};

export const Header: React.FC<HeaderProps> = ({
  darkMode = false,
  onToggleDarkMode,
  onToggleSidebar,
  onOpenHistory,
  onOpenTrends,
  historyCount = 0,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [profile, setProfile] = useState<AnalystProfile>(() => {
    try {
      const saved = localStorage.getItem("truth_weaver_analyst_profile");
      if (saved) {
        return JSON.parse(saved);
      }
    } catch {
      // fallback
    }
    return DEFAULT_PROFILE;
  });

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleSaveProfile = (updated: AnalystProfile) => {
    setProfile(updated);
    try {
      localStorage.setItem("truth_weaver_analyst_profile", JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  const handleClearLocalSession = () => {
    if (window.confirm("Clear active session verification cache and local storage?")) {
      try {
        localStorage.removeItem("truth_weaver_history");
        localStorage.removeItem("truth_weaver_analyst_profile");
      } catch {
        // ignore
      }
      setProfile(DEFAULT_PROFILE);
      setIsMenuOpen(false);
      window.location.reload();
    }
  };

  return (
    <>
      <header className="w-full border-b border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#1E1B18] sticky top-0 z-30 transition-colors">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          {/* Left: Collapsible Sidebar Hamburger Icon + Plain text title (NO logos, NO shield icons) */}
          <div className="flex items-center gap-2.5">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                className="p-1.5 -ml-1.5 text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-[#EDE8E1] rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] transition-colors cursor-pointer"
                title="Toggle OSINT Navigation Sidebar (Batch, Reputation, Archive)"
                aria-label="Toggle navigation sidebar"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}

            <h1 className="text-sm sm:text-base font-normal tracking-tight text-[#2D2A26] dark:text-[#EDE8E1] font-sans">
              Truth Weaver: Digital Verification
            </h1>
          </div>

          {/* Right: Functional Theme Switcher & Minimalist profile badge with avatar and name */}
          <div className="flex items-center gap-2 sm:gap-3">
            {onOpenTrends && (
              <button
                type="button"
                id="header-trends-button"
                onClick={onOpenTrends}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg text-[#3E664C] dark:text-emerald-400 bg-[#3E664C]/10 dark:bg-emerald-500/10 hover:bg-[#3E664C]/15 dark:hover:bg-emerald-500/20 border border-[#3E664C]/20 dark:border-emerald-500/30 transition-all cursor-pointer shadow-2xs"
                title="Open Disinformation Trend & Propagation Intelligence Radar"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Trend Radar</span>
              </button>
            )}

            {onToggleDarkMode && (
              <button
                type="button"
                id="theme-toggle-button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleDarkMode();
                }}
                className="w-8 h-8 flex items-center justify-center text-[#7D756D] hover:text-[#2D2A26] dark:text-[#9E9589] dark:hover:text-[#EDE8E1] transition-all rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] active:scale-95 border border-transparent hover:border-[#E6E1DA] dark:hover:border-[#38332E] cursor-pointer"
                title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                aria-label={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-400 pointer-events-none transition-transform duration-150" />
                ) : (
                  <Moon className="w-4 h-4 text-[#7D756D] dark:text-[#9E9589] pointer-events-none transition-transform duration-150" />
                )}
              </button>
            )}

            {/* Profile Button Container (div:nth-of-type(1) inside right section div:nth-of-type(2)) */}
            <div
              id="profile-button"
              ref={dropdownRef}
              role="button"
              tabIndex={0}
              onClick={() => setIsMenuOpen((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setIsMenuOpen((prev) => !prev);
                }
              }}
              className="relative flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg cursor-pointer select-none group hover:bg-[#F4F1EC] dark:hover:bg-[#282420] border border-transparent hover:border-[#E6E1DA] dark:hover:border-[#38332E] transition-all active:scale-98 focus:outline-none focus:ring-1 focus:ring-[#3E664C] dark:focus:ring-emerald-500"
              title={`Logged in as ${profile.name} (Click to open profile menu)`}
              aria-label={`User Profile: ${profile.name}`}
              aria-expanded={isMenuOpen}
              aria-haspopup="true"
            >
              {/* The Target Avatar Circle Element: div:nth-of-type(1) > div:nth-of-type(1) */}
              <div className="relative w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#E6E1DA] dark:bg-[#2C2824] border border-[#D9D2C7] dark:border-[#38332E] flex items-center justify-center overflow-hidden text-[#5C554E] dark:text-[#D6CEC3] transition-all duration-200 group-hover:scale-105 group-hover:border-[#3E664C] dark:group-hover:border-emerald-500 shadow-xs ring-1 ring-transparent group-hover:ring-[#3E664C]/30">
                <User className="w-3.5 h-3.5 text-[#4A443F] dark:text-[#D6CEC3] transition-colors" />
                <span className="absolute bottom-0 right-0 w-1.5 h-1.5 rounded-full bg-emerald-500 ring-1 ring-white dark:ring-[#1E1B18]" />
              </div>

              <span className="text-xs sm:text-sm font-medium text-[#2D2A26] dark:text-[#EDE8E1] group-hover:text-black dark:group-hover:text-white transition-colors">
                {profile.name}
              </span>

              <ChevronDown
                className={`w-3.5 h-3.5 text-[#7D756D] dark:text-[#9E9589] transition-transform duration-200 ${
                  isMenuOpen ? "rotate-180 text-[#2D2A26] dark:text-[#EDE8E1]" : ""
                }`}
              />

              {/* Profile Dropdown Menu */}
              {isMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-2 w-72 rounded-xl bg-white dark:bg-[#1A1816] border border-[#E6E1DA] dark:border-[#2C2824] shadow-xl overflow-hidden z-50 text-left animate-in fade-in slide-in-from-top-2 duration-150"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Dropdown Header Summary */}
                  <div className="p-3.5 border-b border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#151311]">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#3E664C] text-white font-bold flex items-center justify-center text-sm shadow-xs shrink-0">
                        {profile.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-xs text-[#2D2A26] dark:text-[#EDE8E1] truncate">
                            {profile.name}
                          </span>
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                        </div>
                        <p className="text-[10px] text-[#7D756D] dark:text-neutral-400 truncate">
                          {profile.role}
                        </p>
                        <p className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-500 truncate">
                          {profile.email}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-between text-[10px]">
                      <span className="text-[#7D756D] dark:text-neutral-400">Clearance:</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/60">
                        {profile.clearanceLevel}
                      </span>
                    </div>
                  </div>

                  {/* Dropdown Action Links */}
                  <div className="p-1.5 space-y-0.5 text-xs text-[#2D2A26] dark:text-[#EDE8E1]">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setIsModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] text-left transition-colors cursor-pointer"
                    >
                      <Sliders className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400 shrink-0" />
                      <div className="flex-1">
                        <div className="font-medium">Investigator Profile</div>
                        <div className="text-[10px] text-[#7D756D] dark:text-neutral-400">
                          Edit credentials & personas
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        if (onOpenTrends) {
                          onOpenTrends();
                        } else if (onToggleSidebar) {
                          onToggleSidebar();
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] text-left transition-colors cursor-pointer"
                    >
                      <TrendingUp className="w-3.5 h-3.5 text-[#3E664C] dark:text-emerald-400 shrink-0" />
                      <div className="flex-1">
                        <div className="font-medium">Trend Radar &amp; Analytics</div>
                        <div className="text-[10px] text-[#7D756D] dark:text-neutral-400">
                          Disinformation surges &amp; vectors
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        if (onOpenHistory) {
                          onOpenHistory();
                        } else if (onToggleSidebar) {
                          onToggleSidebar();
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] text-left transition-colors cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5 text-[#7D756D] dark:text-neutral-400 shrink-0" />
                      <div className="flex-1">
                        <div className="font-medium">Audit History &amp; Archives</div>
                        <div className="text-[10px] text-[#7D756D] dark:text-neutral-400">
                          {historyCount} verified dossier{historyCount === 1 ? "" : "s"} logged
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setIsModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] text-left transition-colors cursor-pointer"
                    >
                      <Key className="w-3.5 h-3.5 text-[#7D756D] dark:text-neutral-400 shrink-0" />
                      <div className="flex-1">
                        <div className="font-medium">Cryptographic Signing</div>
                        <div className="text-[10px] text-[#7D756D] dark:text-neutral-400 font-mono">
                          Ed25519 Verified Key
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Dropdown Footer Actions */}
                  <div className="p-1.5 border-t border-[#E6E1DA] dark:border-[#2C2824] bg-[#FDFBF7] dark:bg-[#151311]">
                    <button
                      type="button"
                      onClick={handleClearLocalSession}
                      className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Session Cache &amp; History
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Investigator Profile Credentials Modal */}
      <InvestigatorProfileModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        profile={profile}
        onSaveProfile={handleSaveProfile}
        historyCount={historyCount}
      />
    </>
  );
};
