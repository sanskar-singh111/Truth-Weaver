import React, { useState } from "react";
import {
  X,
  User,
  Shield,
  ShieldCheck,
  Award,
  Key,
  Check,
  Save,
  RotateCcw,
  Sparkles,
  ExternalLink,
  Cpu,
} from "lucide-react";

export interface AnalystProfile {
  name: string;
  role: string;
  email: string;
  organization: string;
  clearanceLevel: string;
}

interface InvestigatorProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: AnalystProfile;
  onSaveProfile: (profile: AnalystProfile) => void;
  historyCount?: number;
}

const PRESET_PERSONAS: AnalystProfile[] = [
  {
    name: "Sanskar",
    role: "Senior Forensic Investigator",
    email: "analyst@example.com",
    organization: "Truth Weaver Intelligence Group",
    clearanceLevel: "Level 3 OSINT Specialist",
  },
  {
    name: "Dr. Elena Rostova",
    role: "Acoustic & Deepfake Specialist",
    email: "elena.rostova@truthweaver.org",
    organization: "Digital Forensics & Provenance Lab",
    clearanceLevel: "Level 4 Senior Auditor",
  },
  {
    name: "Marcus Vance",
    role: "Geopolitical OSINT Analyst",
    email: "marcus.vance@osint-nexus.eu",
    organization: "Global Verification Network",
    clearanceLevel: "Level 3 Field Investigator",
  },
];

export const InvestigatorProfileModal: React.FC<InvestigatorProfileModalProps> = ({
  isOpen,
  onClose,
  profile,
  onSaveProfile,
  historyCount = 0,
}) => {
  const [formData, setFormData] = useState<AnalystProfile>(profile);
  const [savedSuccess, setSavedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(formData);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 800);
  };

  const handleSelectPreset = (preset: AnalystProfile) => {
    setFormData(preset);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#1A1816] border border-[#E6E1DA] dark:border-[#2C2824] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E6E1DA] dark:border-[#2C2824] flex items-center justify-between bg-[#FDFBF7] dark:bg-[#121110]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#3E664C]/10 dark:bg-emerald-500/20 text-[#3E664C] dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#2D2A26] dark:text-[#EDE8E1]">
                Investigator Credentials & Profile
              </h3>
              <p className="text-[11px] text-[#7D756D] dark:text-neutral-400">
                Cryptographic attribution & analyst identity
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#7D756D] hover:text-[#2D2A26] dark:text-neutral-400 dark:hover:text-[#EDE8E1] rounded-lg hover:bg-[#F4F1EC] dark:hover:bg-[#282420] transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs text-[#2D2A26] dark:text-[#EDE8E1]">
          {/* Active Persona Banner */}
          <div className="p-4 rounded-xl bg-[#F8F6F1] dark:bg-[#201D19] border border-[#E6E1DA] dark:border-[#2C2824] flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-[#3E664C] text-white flex items-center justify-center font-bold text-base shadow-sm shrink-0">
              {formData.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm truncate">{formData.name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  {formData.clearanceLevel}
                </span>
              </div>
              <p className="text-[11px] text-[#7D756D] dark:text-neutral-400 truncate mt-0.5">
                {formData.role} • {formData.organization}
              </p>
              <p className="text-[10px] font-mono text-[#7D756D] dark:text-neutral-500 truncate mt-0.5">
                {formData.email}
              </p>
            </div>
          </div>

          {/* Quick Preset Selector */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#7D756D] dark:text-neutral-400 mb-2">
              Quick Select Investigator Persona:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PRESET_PERSONAS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    formData.name === preset.name
                      ? "border-[#3E664C] dark:border-emerald-500 bg-[#3E664C]/5 dark:bg-emerald-500/10"
                      : "border-[#E6E1DA] dark:border-[#2C2824] hover:bg-[#FDFBF7] dark:hover:bg-[#201D19]"
                  }`}
                >
                  <div className="font-semibold text-xs truncate">{preset.name}</div>
                  <div className="text-[10px] text-[#7D756D] dark:text-neutral-400 truncate mt-0.5">
                    {preset.role.split(" ")[0]} Specialist
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Edit Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#5C554E] dark:text-neutral-300 mb-1">
                  Analyst Full Name
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D9D2C7] dark:border-[#38332E] bg-white dark:bg-[#151311] text-xs focus:ring-1 focus:ring-[#3E664C] dark:focus:ring-emerald-500 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#5C554E] dark:text-neutral-300 mb-1">
                  Contact / Audit Email
                </label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D9D2C7] dark:border-[#38332E] bg-white dark:bg-[#151311] text-xs focus:ring-1 focus:ring-[#3E664C] dark:focus:ring-emerald-500 focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#5C554E] dark:text-neutral-300 mb-1">
                  Investigative Role
                </label>
                <input
                  type="text"
                  required
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D9D2C7] dark:border-[#38332E] bg-white dark:bg-[#151311] text-xs focus:ring-1 focus:ring-[#3E664C] dark:focus:ring-emerald-500 focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#5C554E] dark:text-neutral-300 mb-1">
                  Organization / Unit
                </label>
                <input
                  type="text"
                  required
                  value={formData.organization}
                  onChange={(e) => setFormData({ ...formData, organization: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D9D2C7] dark:border-[#38332E] bg-white dark:bg-[#151311] text-xs focus:ring-1 focus:ring-[#3E664C] dark:focus:ring-emerald-500 focus:outline-none transition-colors"
                />
              </div>
            </div>

            {/* Cryptographic Key Details Readout */}
            <div className="p-3 rounded-lg bg-[#F8F6F1] dark:bg-[#201D19] border border-[#E6E1DA] dark:border-[#2C2824] space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-[#7D756D] dark:text-neutral-400 flex items-center gap-1.5 font-medium">
                  <Key className="w-3 h-3 text-[#3E664C] dark:text-emerald-400" />
                  Assigned Public Signing Key
                </span>
                <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                  ed25519_pk_{formData.name.toLowerCase().replace(/[^a-z0-9]/g, "")}_9a8f
                </span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[#7D756D] dark:text-neutral-400">Total Audited Dossiers:</span>
                <span className="font-semibold">{historyCount + 4} verified cases</span>
              </div>
            </div>

            {/* Form Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E6E1DA] dark:border-[#2C2824]">
              <button
                type="button"
                onClick={() => setFormData(PRESET_PERSONAS[0])}
                className="px-3 py-2 rounded-lg border border-[#D9D2C7] dark:border-[#38332E] hover:bg-[#F4F1EC] dark:hover:bg-[#282420] text-xs text-[#5C554E] dark:text-neutral-300 font-medium transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>

              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#3E664C] hover:bg-[#32533E] text-white font-medium text-xs transition-colors shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                {savedSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Saved!
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Save Investigator Profile
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
