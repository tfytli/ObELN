import {
  EquipmentStatus,
  ExperimentOutcome,
  ExperimentStatus,
  Language,
  ProjectStatus,
  ReagentSubtype,
  StockStatus,
} from "../types";
import { t } from "../i18n";
import { normalizeRrid } from "./vendors";
import { toWikiLink } from "./parser";

function yamlStr(val: string): string {
  const s = (val ?? "").trim();
  if (!s) return '""';
  if (/[:#\[\]{}&*!|>'"%@`]|^[-?,]|^\s|\s$/.test(s)) {
    return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return s;
}

function yamlList(items: string[]): string {
  if (!items || items.length === 0) return " []";
  return "\n" + items.map((item) => `  - ${yamlStr(item)}`).join("\n");
}

export function buildDashboardMarkdown(lang: Language): string {
  const title = lang === "en" ? "ObELN Laboratory Dashboard" : "ObELN 实验室总览看板";
  const tip =
    lang === "en"
      ? "> [!tip] Interactive Overview\n> Click the **ObELN flask icon** in the left ribbon to open the full-screen Dashboard & Drag-and-Drop Kanban, or view the embedded live dashboard below."
      : "> [!tip] 实验室全局控制中心\n> 可点击左侧功能栏的 **ObELN 烧瓶图标** 打开全屏总览工作台与拖拽看板，也可直接在下方实时交互。";

  return [
    "---",
    "eln_type: dashboard",
    `title: ${yamlStr(title)}`,
    "tags:",
    "  - eln/dashboard",
    "---",
    "",
    `# ${title}`,
    "",
    tip,
    "",
    "```obeln-dashboard",
    "```",
    "",
  ].join("\n");
}

export interface CreateProjectParams {
  id: string;
  title: string;
  status?: ProjectStatus;
  lead?: string;
  startDate: string;
  stages?: string[];
  description?: string;
  lang: Language;
}

export function buildProjectMarkdown(p: CreateProjectParams): string {
  const defaultStages =
    p.lang === "en"
      ? ["Pilot Exploration", "Optimization", "Formal Validation"]
      : ["预实验摸索", "条件优化", "正式重复验证"];
  const stages = p.stages && p.stages.length > 0 ? p.stages : defaultStages;
  const headingGoal = p.lang === "en" ? "## Background & Objectives" : "## 课题背景与研究目标";
  const headingProgress = `## ${t(p.lang, "projectProgressHeading")}`;
  const headingNotes = p.lang === "en" ? "## Key Milestones & Notes" : "## 阶段里程碑与小结";

  return [
    "---",
    "eln_type: project",
    `id: ${yamlStr(p.id)}`,
    `title: ${yamlStr(p.title)}`,
    `status: ${p.status ?? "active"}`,
    `lead: ${yamlStr(p.lead ?? "")}`,
    `start_date: ${p.startDate}`,
    `stages:${yamlList(stages)}`,
    `description: ${yamlStr(p.description ?? "")}`,
    "tags:",
    "  - eln/project",
    "---",
    "",
    `# ${p.title}`,
    "",
    headingGoal,
    "",
    p.description?.trim() ||
      (p.lang === "en"
        ? "- State scientific hypothesis and key deliverables here."
        : "- 在此记录课题科学假说、核心研究内容与预期指标。"),
    "",
    headingProgress,
    "",
    p.lang === "en"
      ? "<!-- Record dated project progress updates here or directly on the ObELN Project Board -->"
      : "<!-- 在此记录课题阶段性进展，也可在 ObELN 看板的「课题看板」文字区直接编辑同步 -->",
    "",
    headingNotes,
    "",
    p.lang === "en" ? "- [ ] Milestone 1" : "- [ ] 里程碑 1",
    "",
  ].join("\n");
}

export interface CreateExperimentParams {
  id: string;
  title: string;
  date: string;
  projectBasename: string;
  stage?: string;
  status?: ExperimentStatus;
  outcome?: ExperimentOutcome;
  parentExperimentBasename?: string;
  equipments?: string[];
  protocols?: string[];
  reagents?: string[];
  samples?: string[];
  objective?: string;
  initialMaterialsSection?: string;
  lang: Language;
}

export function buildExperimentMarkdown(p: CreateExperimentParams): string {
  const projectLink = p.projectBasename ? toWikiLink(p.projectBasename) : "";
  const parentLink = p.parentExperimentBasename ? toWikiLink(p.parentExperimentBasename) : "";
  const eqLinks = (p.equipments ?? []).map((x) => toWikiLink(x));
  const prtLinks = (p.protocols ?? []).map((x) => toWikiLink(x));
  const rgLinks = (p.reagents ?? []).map((x) => toWikiLink(x));
  const smpLinks = (p.samples ?? []).map((x) => toWikiLink(x));

  const hPurpose = p.lang === "en" ? "## Objective & Hypothesis" : "## 实验目的与假设";
  const hMat = `## ${t(p.lang, "materialsSectionHeading")}`;
  const hSteps = `## ${t(p.lang, "stepsSectionHeading")}`;
  const hResults = `## ${t(p.lang, "resultsSectionHeading")}`;
  const hRaw = `## ${t(p.lang, "rawDataSectionHeading")}`;
  const hOut = `## ${t(p.lang, "outputSamplesSectionHeading")}`;
  const hConclusion = `## ${t(p.lang, "conclusionSectionHeading")}`;

  const defaultTable =
    p.lang === "en"
      ? [
          "| Type | Item | Lot / Model Snapshot | Dosage / Params | Notes |",
          "| :--- | :--- | :--- | :--- | :--- |",
          "| — | — | — | — | — |",
        ].join("\n")
      : [
          "| 类型 | 名称 | 批号 / 型号快照 | 本次用量 / 参数 | 备注 |",
          "| :--- | :--- | :--- | :--- | :--- |",
          "| — | — | — | — | — |",
        ].join("\n");

  return [
    "---",
    "eln_type: experiment",
    `id: ${yamlStr(p.id)}`,
    `title: ${yamlStr(p.title)}`,
    `date: ${p.date}`,
    `project: ${yamlStr(projectLink)}`,
    `stage: ${yamlStr(p.stage ?? "")}`,
    `status: ${p.status ?? "in_progress"}`,
    `outcome: ${p.outcome ?? "pending"}`,
    "locked: false",
    'completed_at: ""',
    'revised_at: ""',
    `parent_experiment: ${yamlStr(parentLink)}`,
    `equipments:${yamlList(eqLinks)}`,
    `protocols:${yamlList(prtLinks)}`,
    `reagents:${yamlList(rgLinks)}`,
    `samples:${yamlList(smpLinks)}`,
    "output_samples: []",
    "tags:",
    "  - eln/experiment",
    "---",
    "",
    `# ${p.id} · ${p.title}`,
    "",
    hPurpose,
    "",
    p.objective?.trim() ||
      (p.lang === "en"
        ? "- Record experimental purpose, variables, and grouping design."
        : "- 记录本次实验的核心目的、变量设置与分组设计。"),
    "",
    hMat,
    "",
    p.initialMaterialsSection?.trim() || defaultTable,
    "",
    hSteps,
    "",
    p.lang === "en"
      ? "<!-- Use [+ Protocol] in the top bar to expand a standard SOP snapshot, or write steps directly -->"
      : "<!-- 可点击顶部操作栏 [+ 步骤] 一键展开标准 SOP 快照，或直接记录实验操作过程 -->",
    "",
    hResults,
    "",
    p.lang === "en"
      ? "<!-- Paste processed result images or summary tables directly here -->"
      : "<!-- 分析处理后的结果图片（电泳图、柱状图、显微图等）或汇总表格可直接粘贴在此处 -->",
    "",
    hRaw,
    "",
    p.lang === "en"
      ? "<!-- Use [+ Raw Data] in the top bar to insert external file:// links or vault-archived raw data links -->"
      : "<!-- 点击顶部 [+ 原始数据] 以非嵌入链接形式关联本地/共享盘大文件 (file://) 或库内归档原始数据 -->",
    "",
    hOut,
    "",
    "",
    hConclusion,
    "",
    "- ",
    "",
  ].join("\n");
}

export interface CreateEquipmentParams {
  id: string;
  name: string;
  category?: string;
  manufacturer?: string;
  city?: string;
  country?: string;
  model?: string;
  serialNo?: string;
  productUrl?: string;
  datasheetFile?: string;
  location?: string;
  status?: EquipmentStatus;
  notes?: string;
  customFields?: Record<string, string>;
  lang: Language;
}

export function buildEquipmentMarkdown(p: CreateEquipmentParams): string {
  const dsLink = p.datasheetFile ? `[[${p.datasheetFile.replace(/^\[\[|\]\]$/g, "")}]]` : "";
  const extraLines = Object.entries(p.customFields ?? {}).map(
    ([k, v]) => `${k}: ${yamlStr(v)}`
  );

  return [
    "---",
    "eln_type: equipment",
    `id: ${yamlStr(p.id)}`,
    `name: ${yamlStr(p.name)}`,
    `category: ${yamlStr(p.category ?? "")}`,
    `manufacturer: ${yamlStr(p.manufacturer ?? "")}`,
    `city: ${yamlStr(p.city ?? "")}`,
    `country: ${yamlStr(p.country ?? "")}`,
    `model: ${yamlStr(p.model ?? "")}`,
    `serial_no: ${yamlStr(p.serialNo ?? "")}`,
    `product_url: ${yamlStr(p.productUrl ?? "")}`,
    `datasheet_file: ${yamlStr(dsLink)}`,
    `location: ${yamlStr(p.location ?? "")}`,
    `status: ${p.status ?? "normal"}`,
    ...extraLines,
    "tags:",
    "  - eln/equipment",
    "---",
    "",
    `# ${p.name}`,
    "",
    p.lang === "en" ? "## Operating Notes & Maintenance Log" : "## 操作要点与维护校准备注",
    "",
    p.notes?.trim() || (p.lang === "en" ? "- Standard operating parameters & precautions." : "- 记录日常操作注意事项、预设程序或维护记录。"),
    "",
  ].join("\n");
}

export interface CreateProtocolParams {
  id: string;
  name: string;
  category?: string;
  duration?: string;
  updatedAt: string;
  stepsBody?: string;
  lang: Language;
}

export function buildProtocolMarkdown(p: CreateProtocolParams): string {
  const defaultBody =
    p.lang === "en"
      ? [
          "1. [ ] Prepare samples and pre-chill/pre-warm buffers as required.",
          "2. [ ] Execute core reaction / incubation step (record exact time & temperature).",
          "3. [ ] Collect readout and save raw data.",
        ].join("\n")
      : [
          "1. [ ] 实验前准备：核对样本编号，预冷/预热相关缓冲液体系。",
          "2. [ ] 核心反应与孵育：按设定条件执行（在当次实验记录中注明微调参数与现象）。",
          "3. [ ] 结果采集与停止反应：保存原始下机数据并清理台面。",
        ].join("\n");

  return [
    "---",
    "eln_type: protocol",
    `id: ${yamlStr(p.id)}`,
    `name: ${yamlStr(p.name)}`,
    `category: ${yamlStr(p.category ?? "")}`,
    `duration: ${yamlStr(p.duration ?? "")}`,
    `updated_at: ${p.updatedAt}`,
    "tags:",
    "  - eln/protocol",
    "---",
    "",
    p.stepsBody?.trim() || defaultBody,
    "",
  ].join("\n");
}

export interface CreateReagentParams {
  id: string;
  name: string;
  subtype: ReagentSubtype;
  category?: string;
  vendor?: string;
  city?: string;
  country?: string;
  catNo?: string;
  lotNo?: string;
  casNo?: string;
  rrid?: string;
  productUrl?: string;
  datasheetFile?: string;
  hostSpecies?: string;
  clonality?: string;
  cloneId?: string;
  reactivity?: string[];
  applications?: string[];
  recommendedDilution?: string;
  spec?: string;
  storageTemp?: string;
  location?: string;
  expiryDate?: string;
  stockStatus?: StockStatus;
  notes?: string;
  customFields?: Record<string, string>;
  lang: Language;
}

export function buildReagentMarkdown(p: CreateReagentParams): string {
  const dsLink = p.datasheetFile ? `[[${p.datasheetFile.replace(/^\[\[|\]\]$/g, "")}]]` : "";
  const rridNorm = normalizeRrid(p.rrid ?? "");
  const tags = p.subtype === "antibody" ? ["eln/reagent", "eln/antibody"] : ["eln/reagent"];
  const extraLines = Object.entries(p.customFields ?? {}).map(
    ([k, v]) => `${k}: ${yamlStr(v)}`
  );

  const antibodyFields =
    p.subtype === "antibody"
      ? [
          `host_species: ${yamlStr(p.hostSpecies ?? "")}`,
          `clonality: ${yamlStr(p.clonality ?? "")}`,
          `clone_id: ${yamlStr(p.cloneId ?? "")}`,
          `reactivity:${yamlList(p.reactivity ?? [])}`,
          `applications:${yamlList(p.applications ?? [])}`,
          `recommended_dilution: ${yamlStr(p.recommendedDilution ?? "")}`,
        ]
      : [];

  return [
    "---",
    "eln_type: reagent",
    `subtype: ${p.subtype}`,
    `id: ${yamlStr(p.id)}`,
    `name: ${yamlStr(p.name)}`,
    `category: ${yamlStr(p.category ?? (p.subtype === "antibody" ? (p.lang === "en" ? "Primary Antibody" : "一抗") : ""))}`,
    `vendor: ${yamlStr(p.vendor ?? "")}`,
    `city: ${yamlStr(p.city ?? "")}`,
    `country: ${yamlStr(p.country ?? "")}`,
    `cat_no: ${yamlStr(p.catNo ?? "")}`,
    `lot_no: ${yamlStr(p.lotNo ?? "")}`,
    `cas_no: ${yamlStr(p.casNo ?? "")}`,
    `rrid: ${yamlStr(rridNorm)}`,
    `product_url: ${yamlStr(p.productUrl ?? "")}`,
    `datasheet_file: ${yamlStr(dsLink)}`,
    ...antibodyFields,
    `spec: ${yamlStr(p.spec ?? "")}`,
    `storage_temp: ${yamlStr(p.storageTemp ?? "-20℃")}`,
    `location: ${yamlStr(p.location ?? "")}`,
    `expiry_date: ${yamlStr(p.expiryDate ?? "")}`,
    `stock_status: ${p.stockStatus ?? "sufficient"}`,
    ...extraLines,
    `tags:${yamlList(tags)}`,
    "---",
    "",
    `# ${p.name}`,
    "",
    p.lang === "en" ? "## Preparation, Aliquots & Batch Notes" : "## 配制分装与批次备注",
    "",
    p.notes?.trim() ||
      (p.lang === "en"
        ? "- Record reconstitution solvent, aliquot notes, or validation observations."
        : "- 记录母液溶解配制方法、分装防冻融说明或本实验室实测条件。"),
    "",
  ].join("\n");
}

export interface CreateSampleParams {
  id: string;
  name: string;
  sampleType?: string;
  sourceExperimentBasename?: string;
  parentSampleBasenames?: string[];
  createdDate: string;
  spec?: string;
  storageTemp?: string;
  location?: string;
  expiryDate?: string;
  stockStatus?: StockStatus;
  notes?: string;
  customFields?: Record<string, string>;
  lang: Language;
}

export function buildSampleMarkdown(p: CreateSampleParams): string {
  const srcExp = p.sourceExperimentBasename ? toWikiLink(p.sourceExperimentBasename) : "";
  const parents = (p.parentSampleBasenames ?? []).map((s) => toWikiLink(s));
  const extraLines = Object.entries(p.customFields ?? {}).map(
    ([k, v]) => `${k}: ${yamlStr(v)}`
  );

  return [
    "---",
    "eln_type: sample",
    `id: ${yamlStr(p.id)}`,
    `name: ${yamlStr(p.name)}`,
    `sample_type: ${yamlStr(p.sampleType ?? "")}`,
    `source_experiment: ${yamlStr(srcExp)}`,
    `parent_samples:${yamlList(parents)}`,
    `created_date: ${p.createdDate}`,
    `spec: ${yamlStr(p.spec ?? "")}`,
    `storage_temp: ${yamlStr(p.storageTemp ?? "-80℃")}`,
    `location: ${yamlStr(p.location ?? "")}`,
    `expiry_date: ${yamlStr(p.expiryDate ?? "")}`,
    `stock_status: ${p.stockStatus ?? "sufficient"}`,
    ...extraLines,
    "tags:",
    "  - eln/sample",
    "---",
    "",
    `# ${p.name}`,
    "",
    p.lang === "en" ? "## Sample Description & Quality Control" : "## 样本性状与质控备注",
    "",
    p.notes?.trim() ||
      (p.lang === "en"
        ? "- Record passage number, concentration QC, or collection details."
        : "- 记录样本来源详情、代次、纯度/浓度质控（如 NanoDrop / BCA）结果。"),
    "",
  ].join("\n");
}
