export type ElnModuleType =
  | "dashboard"
  | "project"
  | "experiment"
  | "equipment"
  | "protocol"
  | "reagent"
  | "sample";

export type Language = "zh" | "en";

export type ProjectStatus = "active" | "paused" | "completed" | "archived";
export type ExperimentStatus = "planned" | "in_progress" | "analyzing" | "completed";
export type ExperimentOutcome = "pending" | "expected" | "unexpected";
export type EquipmentStatus = "normal" | "maintenance" | "offline";
export type StockStatus = "sufficient" | "low" | "empty";
export type ReagentSubtype = "general" | "antibody";

export interface VendorLocation {
  city: string;
  country: string;
}

export interface CustomFieldDef {
  key: string;
  labelZh: string;
  labelEn: string;
  modules: Array<"equipment" | "reagent" | "sample" | "experiment">;
}

export interface FolderSettings {
  dashboard: string;
  projects: string;
  experiments: string;
  equipment: string;
  protocols: string;
  reagentsSamples: string;
  attachments: string;
  manualsSubfolder: string;
  useReagentSampleSubfolders: boolean;
  organizeExperimentsByMonth: boolean;
  autoArchiveExperimentAttachments: boolean;
}

export interface PrefixSettings {
  project: string;
  experiment: string;
  equipment: string;
  protocol: string;
  reagent: string;
  sample: string;
  includeSampleIdInFilename: boolean;
}

export interface CitationTemplateSettings {
  defaultPreset: "compact" | "full" | "antibody_detail";
  compactTemplate: string;
  fullTemplate: string;
  antibodyTemplate: string;
  equipmentTemplate: string;
}

export interface ObElnSettings {
  language: Language;
  folders: FolderSettings;
  prefixes: PrefixSettings;
  expiryWarningDays: number;
  enableInlineTrigger: boolean;
  inlineTriggerChar: string;
  citation: CitationTemplateSettings;
  vendorMemory: Record<string, VendorLocation>;
  customFields: CustomFieldDef[];
}

export interface ElnBaseItem {
  filePath: string;
  fileName: string;
  basename: string;
  elnType: ElnModuleType;
  id: string;
  title: string;
  tags: string[];
  rawFrontmatter: Record<string, unknown>;
}

export interface ProjectItem extends ElnBaseItem {
  elnType: "project";
  status: ProjectStatus;
  lead: string;
  startDate: string;
  stages: string[];
  description: string;
}

export interface ExperimentItem extends ElnBaseItem {
  elnType: "experiment";
  date: string;
  project: string; // wiki target basename or empty
  stage: string;
  status: ExperimentStatus;
  outcome: ExperimentOutcome;
  locked: boolean;
  completedAt: string;
  revisedAt: string;
  parentExperiment: string;
  equipments: string[];
  protocols: string[];
  reagents: string[];
  samples: string[];
  outputSamples: string[];
}

export interface EquipmentItem extends ElnBaseItem {
  elnType: "equipment";
  category: string;
  manufacturer: string;
  city: string;
  country: string;
  model: string;
  serialNo: string;
  productUrl: string;
  datasheetFile: string;
  location: string;
  status: EquipmentStatus;
}

export interface ProtocolItem extends ElnBaseItem {
  elnType: "protocol";
  category: string;
  duration: string;
  updatedAt: string;
}

export interface ReagentItem extends ElnBaseItem {
  elnType: "reagent";
  subtype: ReagentSubtype;
  category: string;
  vendor: string;
  city: string;
  country: string;
  catNo: string;
  lotNo: string;
  casNo: string;
  rrid: string;
  productUrl: string;
  datasheetFile: string;
  hostSpecies: string;
  clonality: string;
  cloneId: string;
  reactivity: string[];
  applications: string[];
  recommendedDilution: string;
  spec: string;
  storageTemp: string;
  location: string;
  expiryDate: string;
  stockStatus: StockStatus;
}

export interface SampleItem extends ElnBaseItem {
  elnType: "sample";
  sampleType: string;
  sourceExperiment: string;
  parentSamples: string[];
  createdDate: string;
  spec: string;
  storageTemp: string;
  location: string;
  expiryDate: string;
  stockStatus: StockStatus;
}

export type AnyElnItem =
  | ProjectItem
  | ExperimentItem
  | EquipmentItem
  | ProtocolItem
  | ReagentItem
  | SampleItem;

export interface MaterialTableEntry {
  categoryLabel: string;
  itemKind: "equipment" | "reagent" | "sample";
  wikiTarget: string;
  displayName: string;
  snapshotInfo: string; // e.g., Lot# / Cat# / Model
  amountOrParam: string; // e.g., 1:2000 (WB) / 0.5 μL / 58℃ 35 cycles
  note: string;
}
