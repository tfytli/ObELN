import { ObElnSettings, Language } from "../types";
import { DEFAULT_VENDOR_LOCATIONS } from "../core/vendors";

export function getFolderPresets(lang: Language) {
  if (lang === "en") {
    return {
      dashboard: "00-Dashboard",
      projects: "01-Projects",
      experiments: "02-Experiments",
      equipment: "03-Equipment",
      protocols: "04-Protocols",
      reagentsSamples: "05-Reagents-Samples",
      attachments: "99-Attachments",
      manualsSubfolder: "Manuals",
    };
  }
  return {
    dashboard: "00-看板",
    projects: "01-课题",
    experiments: "02-实验记录",
    equipment: "03-设备",
    protocols: "04-步骤",
    reagentsSamples: "05-试剂及样本",
    attachments: "99-附件",
    manualsSubfolder: "说明书",
  };
}

export const DEFAULT_SETTINGS: ObElnSettings = {
  language: "zh",
  folders: {
    ...getFolderPresets("zh"),
    useReagentSampleSubfolders: true,
    organizeExperimentsByMonth: false,
    autoArchiveExperimentAttachments: true,
  },
  prefixes: {
    project: "PRJ",
    experiment: "EXP",
    equipment: "EQP",
    protocol: "PRT",
    reagent: "RGT",
    sample: "SMP",
    includeSampleIdInFilename: true,
  },
  expiryWarningDays: 30,
  enableInlineTrigger: true,
  inlineTriggerChar: "@",
  citation: {
    defaultPreset: "compact",
    compactTemplate: "{vendor}, {city}, CAT. NO. {cat_no}",
    fullTemplate: "{vendor}, {city}, {country}, Cat. No. {cat_no}{rrid_suffix}",
    antibodyTemplate:
      "{name} ({host_clonality}{vendor}, {city}{country_part}, CAT. NO. {cat_no}{rrid_suffix}{dilution_suffix})",
    equipmentTemplate: "{model} ({manufacturer}, {city}, {country})",
  },
  vendorMemory: { ...DEFAULT_VENDOR_LOCATIONS },
  customFields: [],
};
