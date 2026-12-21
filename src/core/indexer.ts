import { App, normalizePath, TFile, TFolder } from "obsidian";
import {
  AnyElnItem,
  ElnModuleType,
  EquipmentItem,
  ExperimentItem,
  ObElnSettings,
  ProjectItem,
  ProtocolItem,
  ReagentItem,
  SampleItem,
} from "../types";
import {
  extractBodyWithoutFrontmatter,
  extractWikiTarget,
  generateNextId,
  getExpiryAlertState,
  parseFrontmatterItem,
  toWikiLink,
} from "./parser";
import { matchesExperimentQuery } from "./search";
import {
  buildDashboardMarkdown,
  buildEquipmentMarkdown,
  buildExperimentMarkdown,
  buildProjectMarkdown,
  buildProtocolMarkdown,
  buildReagentMarkdown,
  buildSampleMarkdown,
} from "./templates";
import { appendRowsToMaterialsTable, insertProtocolIntoExperiment } from "./markdownSync";

export interface LabAlert {
  kind: "expired" | "expiring" | "stock_empty" | "stock_low" | "equipment_issue";
  severity: "high" | "medium";
  item: ReagentItem | SampleItem | EquipmentItem;
  detail: string;
}

export interface ExperimentSearchHit {
  exp: ExperimentItem;
  snippet: string;
}

export class ObElnIndexer {
  private app: App;
  private getSettings: () => ObElnSettings;
  private expBodyCache = new Map<string, { mtime: number; body: string }>();

  constructor(app: App, getSettings: () => ObElnSettings) {
    this.app = app;
    this.getSettings = getSettings;
  }

  async getExperimentBody(exp: ExperimentItem): Promise<string> {
    const file = this.app.vault.getAbstractFileByPath(exp.filePath);
    if (!(file instanceof TFile)) {
      this.expBodyCache.delete(exp.filePath);
      return "";
    }
    const cached = this.expBodyCache.get(file.path);
    if (cached && cached.mtime === file.stat.mtime) {
      return cached.body;
    }
    try {
      const raw = await this.app.vault.cachedRead(file);
      const body = extractBodyWithoutFrontmatter(raw);
      this.expBodyCache.set(file.path, { mtime: file.stat.mtime, body });
      return body;
    } catch {
      return "";
    }
  }

  async searchExperiments(
    exps: ExperimentItem[],
    query: string
  ): Promise<ExperimentSearchHit[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      return exps.map((exp) => ({ exp, snippet: "" }));
    }

    const evaluated = await Promise.all(
      exps.map(async (exp) => {
        const body = await this.getExperimentBody(exp);
        const res = matchesExperimentQuery(exp, body, trimmed);
        return res.matched ? { exp, snippet: res.snippet } : null;
      })
    );

    return evaluated.filter((item): item is ExperimentSearchHit => item !== null);
  }

  getAllItems(): AnyElnItem[] {
    const files = this.app.vault.getMarkdownFiles();
    const items: AnyElnItem[] = [];
    for (const file of files) {
      const item = this.getItemForFile(file);
      if (item) items.push(item);
    }
    return items;
  }

  getItemForFile(file: TFile): AnyElnItem | null {
    const cache = this.app.metadataCache.getFileCache(file);
    return parseFrontmatterItem(file.path, file.name, file.basename, cache?.frontmatter);
  }

  getProjects(): ProjectItem[] {
    return this.getAllItems()
      .filter((i): i is ProjectItem => i.elnType === "project")
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  getExperiments(): ExperimentItem[] {
    const extractNum = (id: string): number => {
      const m = id.match(/(\d+)$/);
      return m ? parseInt(m[1], 10) : -1;
    };
    return this.getAllItems()
      .filter((i): i is ExperimentItem => i.elnType === "experiment")
      .sort((a, b) => {
        const dateCmp = (b.date || "").localeCompare(a.date || "");
        if (dateCmp !== 0) return dateCmp;
        const numCmp = extractNum(b.id) - extractNum(a.id);
        if (numCmp !== 0) return numCmp;
        return (b.id || b.basename).localeCompare(a.id || a.basename);
      });
  }

  getEquipment(): EquipmentItem[] {
    return this.getAllItems()
      .filter((i): i is EquipmentItem => i.elnType === "equipment")
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  getProtocols(): ProtocolItem[] {
    return this.getAllItems()
      .filter((i): i is ProtocolItem => i.elnType === "protocol")
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  getReagents(): ReagentItem[] {
    return this.getAllItems()
      .filter((i): i is ReagentItem => i.elnType === "reagent")
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  getSamples(): SampleItem[] {
    return this.getAllItems()
      .filter((i): i is SampleItem => i.elnType === "sample")
      .sort((a, b) => b.createdDate.localeCompare(a.createdDate));
  }

  findItemByTarget(target: string): AnyElnItem | null {
    const clean = extractWikiTarget(target);
    if (!clean) return null;
    const all = this.getAllItems();
    return (
      all.find(
        (i) =>
          i.basename === clean ||
          i.title === clean ||
          i.id === clean
      ) ?? null
    );
  }

  nextIdFor(type: Exclude<ElnModuleType, "dashboard">): string {
    const settings = this.getSettings();
    const prefixMap: Record<Exclude<ElnModuleType, "dashboard">, string> = {
      project: settings.prefixes.project,
      experiment: settings.prefixes.experiment,
      equipment: settings.prefixes.equipment,
      protocol: settings.prefixes.protocol,
      reagent: settings.prefixes.reagent,
      sample: settings.prefixes.sample,
    };
    const existing = this.getAllItems()
      .filter((i) => i.elnType === type)
      .map((i) => i.id);
    return generateNextId(existing, prefixMap[type]);
  }

  getExperimentsForProject(project: ProjectItem): ExperimentItem[] {
    return this.getExperiments().filter(
      (exp) =>
        exp.project === project.basename ||
        exp.project === project.title ||
        exp.project === project.id
    );
  }

  getOutputSamplesForProject(project: ProjectItem): SampleItem[] {
    const projectExps = new Set(
      this.getExperimentsForProject(project).flatMap((e) => [e.basename, e.title, e.id])
    );
    return this.getSamples().filter((s) => projectExps.has(s.sourceExperiment));
  }

  getExperimentsUsingItem(item: EquipmentItem | ProtocolItem | ReagentItem | SampleItem): ExperimentItem[] {
    const keys = new Set([item.basename, item.title, item.id].filter(Boolean));
    return this.getExperiments().filter((exp) => {
      switch (item.elnType) {
        case "equipment":
          return exp.equipments.some((x) => keys.has(x));
        case "protocol":
          return exp.protocols.some((x) => keys.has(x));
        case "reagent":
          return exp.reagents.some((x) => keys.has(x));
        case "sample":
          return (
            exp.samples.some((x) => keys.has(x)) ||
            exp.outputSamples.some((x) => keys.has(x))
          );
      }
    });
  }

  getSampleLineage(sample: SampleItem): {
    sourceExp: ExperimentItem | null;
    parents: SampleItem[];
    children: SampleItem[];
  } {
    const allSamples = this.getSamples();
    const allExps = this.getExperiments();
    const sourceExp =
      allExps.find(
        (e) =>
          e.basename === sample.sourceExperiment ||
          e.title === sample.sourceExperiment ||
          e.id === sample.sourceExperiment
      ) ?? null;

    const parentKeys = new Set(sample.parentSamples);
    const parents = allSamples.filter(
      (s) => parentKeys.has(s.basename) || parentKeys.has(s.title) || parentKeys.has(s.id)
    );

    const selfKeys = new Set([sample.basename, sample.title, sample.id].filter(Boolean));
    const children = allSamples.filter((s) =>
      s.parentSamples.some((p) => selfKeys.has(p))
    );

    return { sourceExp, parents, children };
  }

  getAlerts(): LabAlert[] {
    const settings = this.getSettings();
    const lang = settings.language;
    const alerts: LabAlert[] = [];

    for (const r of [...this.getReagents(), ...this.getSamples()]) {
      if (r.stockStatus === "empty") {
        alerts.push({
          kind: "stock_empty",
          severity: "high",
          item: r,
          detail: lang === "en" ? "Out of stock" : "已耗尽",
        });
      } else if (r.stockStatus === "low") {
        alerts.push({
          kind: "stock_low",
          severity: "medium",
          item: r,
          detail: lang === "en" ? "Low stock" : "库存偏低",
        });
      }

      const expCheck = getExpiryAlertState(r.expiryDate, settings.expiryWarningDays);
      if (expCheck.state === "expired") {
        alerts.push({
          kind: "expired",
          severity: "high",
          item: r,
          detail:
            lang === "en"
              ? `Expired (${r.expiryDate})`
              : `已过期 (${r.expiryDate})`,
        });
      } else if (expCheck.state === "expiring") {
        alerts.push({
          kind: "expiring",
          severity: "medium",
          item: r,
          detail:
            lang === "en"
              ? `Expires in ${expCheck.daysLeft}d (${r.expiryDate})`
              : `剩 ${expCheck.daysLeft} 天到期 (${r.expiryDate})`,
        });
      }
    }

    for (const eq of this.getEquipment()) {
      if (eq.status !== "normal") {
        alerts.push({
          kind: "equipment_issue",
          severity: eq.status === "offline" ? "high" : "medium",
          item: eq,
          detail:
            eq.status === "maintenance"
              ? lang === "en"
                ? "Under maintenance"
                : "维护校准中"
              : lang === "en"
              ? "Offline / Fault"
              : "故障/停用",
        });
      }
    }

    return alerts;
  }

  async ensureFolder(folderPath: string): Promise<void> {
    const clean = normalizePath(folderPath);
    if (!clean) return;
    const parts = clean.split("/");
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (!existing) {
        await this.app.vault.createFolder(current);
      }
    }
  }

  getReagentFolderPath(): string {
    const s = this.getSettings();
    if (!s.folders.useReagentSampleSubfolders) return normalizePath(s.folders.reagentsSamples);
    const sub = s.language === "en" ? "Reagents" : "试剂";
    return normalizePath(`${s.folders.reagentsSamples}/${sub}`);
  }

  getSampleFolderPath(): string {
    const s = this.getSettings();
    if (!s.folders.useReagentSampleSubfolders) return normalizePath(s.folders.reagentsSamples);
    const sub = s.language === "en" ? "Samples" : "样本";
    return normalizePath(`${s.folders.reagentsSamples}/${sub}`);
  }

  getExperimentFolderPath(dateStr: string): string {
    const s = this.getSettings();
    if (s.folders.organizeExperimentsByMonth && /^\d{4}-\d{2}/.test(dateStr)) {
      return normalizePath(`${s.folders.experiments}/${dateStr.slice(0, 7)}`);
    }
    return normalizePath(s.folders.experiments);
  }

  getManualsFolderPath(): string {
    const s = this.getSettings();
    return normalizePath(`${s.folders.attachments}/${s.folders.manualsSubfolder}`);
  }

  async syncExperimentFrontmatterArray(
    file: TFile,
    field: "equipments" | "protocols" | "reagents" | "samples" | "output_samples",
    targetsToAdd: string[]
  ): Promise<void> {
    if (targetsToAdd.length === 0) return;
    await this.app.fileManager.processFrontMatter(file, (fm) => {
      const current: string[] = Array.isArray(fm[field]) ? [...fm[field]] : [];
      const existingTargets = new Set(current.map((x) => extractWikiTarget(x)));
      for (const target of targetsToAdd) {
        const clean = extractWikiTarget(target);
        if (clean && !existingTargets.has(clean)) {
          current.push(toWikiLink(clean));
          existingTargets.add(clean);
        }
      }
      fm[field] = current;
    });
  }

  async createFileIfNotExists(filePath: string, content: string): Promise<TFile> {
    const norm = normalizePath(filePath);
    const parentIdx = norm.lastIndexOf("/");
    if (parentIdx > 0) {
      await this.ensureFolder(norm.slice(0, parentIdx));
    }
    const existing = this.app.vault.getAbstractFileByPath(norm);
    if (existing instanceof TFile) {
      return existing;
    }
    if (existing instanceof TFolder) {
      throw new Error(`Path ${norm} is a folder`);
    }
    return await this.app.vault.create(norm, content);
  }

  async initializeVaultStructure(includeDemoData: boolean): Promise<TFile> {
    const s = this.getSettings();
    const lang = s.language;

    await this.ensureFolder(s.folders.dashboard);
    await this.ensureFolder(s.folders.projects);
    await this.ensureFolder(s.folders.experiments);
    await this.ensureFolder(s.folders.equipment);
    await this.ensureFolder(s.folders.protocols);
    await this.ensureFolder(this.getReagentFolderPath());
    await this.ensureFolder(this.getSampleFolderPath());
    await this.ensureFolder(s.folders.attachments);
    await this.ensureFolder(this.getManualsFolderPath());

    const dashFileName = lang === "en" ? "Dashboard.md" : "看板.md";
    const dashFile = await this.createFileIfNotExists(
      `${s.folders.dashboard}/${dashFileName}`,
      buildDashboardMarkdown(lang)
    );

    if (includeDemoData) {
      await this.seedDemoData();
    }

    return dashFile;
  }

  private async seedDemoData(): Promise<void> {
    const s = this.getSettings();
    const lang = s.language;

    // 1. Manuals sample placeholder
    const manualPath = `${this.getManualsFolderPath()}/ABclonal_A23108_Datasheet.md`;
    await this.createFileIfNotExists(
      manualPath,
      [
        "# ABclonal Cat. No. A23108 Datasheet Summary",
        "",
        "- **Product**: Anti-GAPDH Rabbit mAb",
        "- **RRID**: RRID:AB_2769509",
        "- **Host / Clonality**: Rabbit Monoclonal (Clone ARC5118-01)",
        "- **Verified Reactivity**: Human, Mouse, Rat",
        "- **Recommended Dilutions**: WB 1:2000–1:10000; IHC 1:100–1:500; IF 1:100–1:400; FC 1:100",
        "- **Storage**: Store at -20℃. Avoid freeze / thaw cycles.",
      ].join("\n")
    );

    // 2. Equipment
    await this.createFileIfNotExists(
      `${s.folders.equipment}/Bio-Rad ChemiDoc MP 化学发光成像系统.md`,
      buildEquipmentMarkdown({
        id: "EQP-001",
        name: "Bio-Rad ChemiDoc MP 化学发光成像系统",
        category: "成像分析仪器",
        manufacturer: "Bio-Rad",
        city: "Hercules, CA",
        country: "USA",
        model: "ChemiDoc MP",
        serialNo: "BR-731BR04219",
        productUrl: "https://www.bio-rad.com/en-us/product/chemidoc-mp-imaging-system",
        location: "B305 分子生物学公共暗室",
        status: "normal",
        lang,
      })
    );
    await this.createFileIfNotExists(
      `${s.folders.equipment}/BD FACSCelesta 流式细胞仪.md`,
      buildEquipmentMarkdown({
        id: "EQP-002",
        name: "BD FACSCelesta 流式细胞仪",
        category: "细胞分析仪器",
        manufacturer: "BD Biosciences",
        city: "San Jose, CA",
        country: "USA",
        model: "FACSCelesta",
        serialNo: "BD-2024-9910",
        location: "B308 流式细胞平台",
        status: "maintenance",
        notes: "- 本周更换激光器校准微球，预计周五恢复正常预约。",
        lang,
      })
    );

    // 3. Protocols
    const wbSopBody = [
      "1. [ ] **蛋白定量与上样准备**：BCA 法测定裂解液蛋白浓度，加入 5× SDS Loading Buffer，95℃ 金属浴变性 10 min。",
      "2. [ ] **SDS-PAGE 电泳**：每孔上样 20 μg 总蛋白，浓缩胶 80 V 30 min，分离胶 120 V 60 min。",
      "3. [ ] **湿法转膜**：0.45 μm PVDF 膜甲醇活化 1 min，300 mA 恒流冰浴转膜 90 min。",
      "4. [ ] **封闭与一抗孵育**：5% 脱脂奶粉室温封闭 1 h；按推荐稀释比配制一抗，4℃ 摇床过夜。",
      "5. [ ] **二抗孵育与显影**：TBST 洗膜 3 × 10 min；HRP 标记二抗（1:5000）室温孵育 1 h，ECL 化学发光成像。",
    ].join("\n");

    await this.createFileIfNotExists(
      `${s.folders.protocols}/Western Blot 标准免疫印迹步骤.md`,
      buildProtocolMarkdown({
        id: "PRT-001",
        name: "Western Blot 标准免疫印迹步骤",
        category: "蛋白检测",
        duration: "1.5 天（含过夜孵育）",
        updatedAt: "2026-12-15",
        stepsBody: wbSopBody,
        lang,
      })
    );

    // 4. Reagents & Antibodies
    await this.createFileIfNotExists(
      `${this.getReagentFolderPath()}/Anti-GAPDH Rabbit mAb.md`,
      buildReagentMarkdown({
        id: "RGT-001",
        name: "Anti-GAPDH Rabbit mAb",
        subtype: "antibody",
        category: "内参一抗",
        vendor: "ABclonal",
        city: "MA",
        country: "USA",
        catNo: "A23108",
        lotNo: "3560912001",
        rrid: "RRID:AB_2769509",
        productUrl: "https://abclonal.com/catalog-antibodies/GAPDH",
        datasheetFile: manualPath,
        hostSpecies: "Rabbit",
        clonality: "Monoclonal",
        cloneId: "ARC5118-01",
        reactivity: ["Human", "Mouse", "Rat"],
        applications: ["WB", "IHC", "IF", "FC"],
        recommendedDilution: "WB 1:5000; IHC 1:200; FC 1:100",
        spec: "100 μL",
        storageTemp: "-20℃",
        location: "B302 -20℃抗体冰箱 A1盒",
        expiryDate: "2028-06-01",
        stockStatus: "sufficient",
        lang,
      })
    );

    await this.createFileIfNotExists(
      `${this.getReagentFolderPath()}/Anti-PD-L1 Rabbit mAb.md`,
      buildReagentMarkdown({
        id: "RGT-002",
        name: "Anti-PD-L1 Rabbit mAb",
        subtype: "antibody",
        category: "目的蛋白一抗",
        vendor: "Cell Signaling Technology",
        city: "Danvers, MA",
        country: "USA",
        catNo: "13684",
        lotNo: "18",
        rrid: "RRID:AB_2687655",
        productUrl: "https://www.cellsignal.com/products/primary-antibodies/pd-l1-e1l3n-xp-rabbit-mab/13684",
        hostSpecies: "Rabbit",
        clonality: "Monoclonal",
        cloneId: "E1L3N",
        reactivity: ["Human"],
        applications: ["WB", "IHC", "IF", "IP", "FC"],
        recommendedDilution: "WB 1:1000; IHC 1:200; FC 1:200",
        spec: "100 μL",
        storageTemp: "-20℃",
        location: "B302 -20℃抗体冰箱 A1盒",
        expiryDate: "2027-01-10",
        stockStatus: "low",
        lang,
      })
    );

    await this.createFileIfNotExists(
      `${this.getReagentFolderPath()}/RIPA 强裂解液.md`,
      buildReagentMarkdown({
        id: "RGT-003",
        name: "RIPA 强裂解液",
        subtype: "general",
        category: "蛋白提取试剂",
        vendor: "Beyotime",
        city: "Shanghai",
        country: "China",
        catNo: "P0013B",
        lotNo: "0918262610",
        spec: "100 mL",
        storageTemp: "4℃",
        location: "B302 4℃常用试剂柜 2层",
        expiryDate: "2027-09-01",
        stockStatus: "sufficient",
        lang,
      })
    );

    // 5. Project
    const projectTitle = "肿瘤免疫检查点 PD-L1 调控机制研究";
    await this.createFileIfNotExists(
      `${s.folders.projects}/${projectTitle}.md`,
      buildProjectMarkdown({
        id: "PRJ-001",
        title: projectTitle,
        status: "active",
        lead: "Liang",
        startDate: "2026-12-01",
        stages: ["预实验摸索", "条件优化", "正式重复验证"],
        description: "探究候选小分子化合物对肿瘤细胞表面与总蛋白 PD-L1 表达水平的调控机制，完成 WB、流式与体内样本验证。",
        lang,
      })
    );

    // 6. Parent & Derived Samples + Experiment Record
    const parentSampleName = "SMP-001-A549细胞系P8冻存管";
    await this.createFileIfNotExists(
      `${this.getSampleFolderPath()}/${parentSampleName}.md`,
      buildSampleMarkdown({
        id: "SMP-001",
        name: "A549细胞系P8冻存管",
        sampleType: "细胞株 (Cell Line)",
        createdDate: "2026-12-10",
        spec: "1×10^6 cells/mL",
        storageTemp: "-80℃",
        location: "液氮罐 2号冻存架 B3盒",
        stockStatus: "sufficient",
        lang,
      })
    );

    const expBasename = "EXP-001-IFN-γ诱导A549细胞PD-L1表达WB验证";
    let expMd = buildExperimentMarkdown({
      id: "EXP-001",
      title: "IFN-γ诱导A549细胞PD-L1表达WB验证",
      date: "2026-12-20",
      projectBasename: projectTitle,
      stage: "正式重复验证",
      status: "completed",
      outcome: "expected",
      equipments: ["Bio-Rad ChemiDoc MP 化学发光成像系统"],
      protocols: ["Western Blot 标准免疫印迹步骤"],
      reagents: ["Anti-PD-L1 Rabbit mAb", "Anti-GAPDH Rabbit mAb", "RIPA 强裂解液"],
      samples: [parentSampleName],
      objective: "验证 20 ng/mL IFN-γ 刺激 24 h 后 A549 细胞中 PD-L1 蛋白的上调幅度，留存全蛋白裂解液样本并沉淀论文 WB 图数据。",
      lang,
    });

    expMd = expMd.replace('output_samples: []', `output_samples:\n  - "[[SMP-002-A549-IFNg刺激总蛋白裂解液]]"`);
    expMd = appendRowsToMaterialsTable(
      expMd,
      [
        {
          categoryLabel: "设备",
          itemKind: "equipment",
          wikiTarget: "Bio-Rad ChemiDoc MP 化学发光成像系统",
          displayName: "Bio-Rad ChemiDoc MP 化学发光成像系统",
          snapshotInfo: "ChemiDoc MP (BR-731BR04219)",
          amountOrParam: "ECL 自动曝光 1.5 s",
          note: "图像清晰无过曝",
        },
        {
          categoryLabel: "抗体",
          itemKind: "reagent",
          wikiTarget: "Anti-PD-L1 Rabbit mAb",
          displayName: "Anti-PD-L1 Rabbit mAb",
          snapshotInfo: "CST #13684 · Lot#18 · RRID:AB_2687655",
          amountOrParam: "WB 1:1000",
          note: "4℃ 过夜孵育",
        },
        {
          categoryLabel: "抗体",
          itemKind: "reagent",
          wikiTarget: "Anti-GAPDH Rabbit mAb",
          displayName: "Anti-GAPDH Rabbit mAb",
          snapshotInfo: "ABclonal #A23108 · Lot#3560912001",
          amountOrParam: "WB 1:5000",
          note: "内参均一",
        },
        {
          categoryLabel: "试剂",
          itemKind: "reagent",
          wikiTarget: "RIPA 强裂解液",
          displayName: "RIPA 强裂解液",
          snapshotInfo: "Beyotime #P0013B · Lot#0918262610",
          amountOrParam: "200 μL / 孔 (含 1× PMSF)",
          note: "冰上裂解 20 min",
        },
        {
          categoryLabel: "输入样本",
          itemKind: "sample",
          wikiTarget: parentSampleName,
          displayName: parentSampleName,
          snapshotInfo: "细胞株 P8",
          amountOrParam: "6 孔板每孔 3×10^5 cells",
          note: "贴壁状态良好",
        },
      ],
      lang
    );
    expMd = insertProtocolIntoExperiment(
      expMd,
      "Western Blot 标准免疫印迹步骤",
      "PRT-001",
      wbSopBody.replace(/\[ \]/g, "[x]"),
      "snapshot",
      lang,
      "2026-12-20"
    );

    await this.createFileIfNotExists(
      `${this.getExperimentFolderPath("2026-12-20")}/${expBasename}.md`,
      expMd
    );

    await this.createFileIfNotExists(
      `${this.getSampleFolderPath()}/SMP-002-A549-IFNg刺激总蛋白裂解液.md`,
      buildSampleMarkdown({
        id: "SMP-002",
        name: "A549-IFNg刺激总蛋白裂解液",
        sampleType: "蛋白裂解液 (Protein Lysate)",
        sourceExperimentBasename: expBasename,
        parentSampleBasenames: [parentSampleName],
        createdDate: "2026-12-20",
        spec: "2.4 mg/mL (剩余 120 μL)",
        storageTemp: "-80℃",
        location: "B302 -80℃超低温冰箱 3层蛋白盒1",
        stockStatus: "sufficient",
        notes: "BCA 定量浓度 2.4 mg/mL，分装 3 管避免反复冻融。",
        lang,
      })
    );

    // Add a second in-progress experiment so the Kanban board looks dynamic!
    const exp2Basename = "EXP-002-候选化合物抑制PD-L1剂量梯度实验";
    await this.createFileIfNotExists(
      `${this.getExperimentFolderPath("2026-12-21")}/${exp2Basename}.md`,
      buildExperimentMarkdown({
        id: "EXP-002",
        title: "候选化合物抑制PD-L1剂量梯度实验",
        date: "2026-12-21",
        projectBasename: projectTitle,
        stage: "条件优化",
        status: "in_progress",
        outcome: "pending",
        parentExperimentBasename: expBasename,
        equipments: ["Bio-Rad ChemiDoc MP 化学发光成像系统"],
        reagents: ["Anti-PD-L1 Rabbit mAb", "Anti-GAPDH Rabbit mAb"],
        samples: [parentSampleName],
        objective: "设置 0, 0.5, 1, 5, 10 μM 五个浓度梯度，检测化合物处理 24 h 后对 IFN-γ 诱导 PD-L1 的下调效果。",
        lang,
      })
    );
  }
}
