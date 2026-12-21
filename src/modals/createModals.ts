import { App, Modal, Notice, normalizePath, Setting, TFile } from "obsidian";
import type ObElnPlugin from "../main";
import {
  EquipmentStatus,
  ExperimentItem,
  ExperimentStatus,
  ProjectStatus,
  ReagentSubtype,
  StockStatus,
} from "../types";
import { lookupVendorLocation, normalizeRrid } from "../core/vendors";
import { sanitizeFileName } from "../core/parser";
import {
  buildEquipmentMarkdown,
  buildExperimentMarkdown,
  buildProjectMarkdown,
  buildProtocolMarkdown,
  buildReagentMarkdown,
  buildSampleMarkdown,
} from "../core/templates";
import { appendBulletToSection } from "../core/markdownSync";
import { t } from "../i18n";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function importPdfManualToVault(
  plugin: ObElnPlugin,
  onImported: (vaultRelativePath: string) => void
): Promise<void> {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".pdf,.doc,.docx,.md,.png,.jpg,.jpeg";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const folder = plugin.indexer.getManualsFolderPath();
      await plugin.indexer.ensureFolder(folder);
      const safeName = sanitizeFileName(file.name);
      let targetPath = normalizePath(`${folder}/${safeName}`);
      const existing = plugin.app.vault.getAbstractFileByPath(targetPath);
      if (existing instanceof TFile) {
        const stamp = Date.now().toString().slice(-5);
        const dot = safeName.lastIndexOf(".");
        const renamed =
          dot > 0
            ? `${safeName.slice(0, dot)}-${stamp}${safeName.slice(dot)}`
            : `${safeName}-${stamp}`;
        targetPath = normalizePath(`${folder}/${renamed}`);
      }
      const buf = await file.arrayBuffer();
      await plugin.app.vault.createBinary(targetPath, buf);
      onImported(targetPath);
      new Notice(
        plugin.settings.language === "en"
          ? `Archived manual to ${targetPath}`
          : `说明书已归档入库：${targetPath}`
      );
    } catch (err) {
      new Notice(`Failed to archive datasheet: ${String(err)}`);
    }
  };
  input.click();
}

export class InitVaultModal extends Modal {
  private plugin: ObElnPlugin;
  private includeDemo = true;

  constructor(app: App, plugin: ObElnPlugin) {
    super(app);
    this.plugin = plugin;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal");

    contentEl.createEl("h2", {
      text: lang === "en" ? "Initialize ObELN Workspace" : "初始化 ObELN 实验室目录体系",
    });
    contentEl.createEl("p", {
      cls: "obeln-modal-desc",
      text:
        lang === "en"
          ? "Creates modular folders for Dashboard, Projects, Experiments, Equipment, Protocols, Reagents & Samples, and Attachments."
          : "一键创建看板、课题、实验记录、设备、步骤、试剂及样本、附件与说明书目录结构（已存在的文件不会被覆盖）。",
    });

    new Setting(contentEl)
      .setName(
        lang === "en"
          ? "Include interconnected wet-lab demo data"
          : "同时生成全链路湿实验演示数据（推荐首次体验勾选）"
      )
      .setDesc(
        lang === "en"
          ? "Seeds a sample project, WB experiments, antibodies (with RRID & datasheet), equipment, SOP, and parent-child samples."
          : "内置演示课题、WB 实验记录、抗体（含 Abclonal/CST 产地、RRID 与说明书）、设备、标准步骤与样本衍生谱系。"
      )
      .addToggle((tg) =>
        tg.setValue(this.includeDemo).onChange((v) => {
          this.includeDemo = v;
        })
      );

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    const cancelBtn = footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" });
    cancelBtn.onclick = () => this.close();

    const okBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Initialize Now" : "立即初始化",
    });
    okBtn.onclick = async () => {
      okBtn.disabled = true;
      const dashFile = await this.plugin.indexer.initializeVaultStructure(this.includeDemo);
      new Notice(
        lang === "en"
          ? "ObELN initialized successfully!"
          : "ObELN 目录与演示体系初始化完成！"
      );
      this.close();
      await this.plugin.activateDashboardView();
      await this.app.workspace.getLeaf("tab").openFile(dashFile);
    };
  }
}

export class CreateProjectModal extends Modal {
  private plugin: ObElnPlugin;
  private targetFolder?: string;
  private onCreated?: (file: TFile) => void;

  constructor(
    app: App,
    plugin: ObElnPlugin,
    opts?: ((file: TFile) => void) | { targetFolder?: string; onCreated?: (file: TFile) => void }
  ) {
    super(app);
    this.plugin = plugin;
    if (typeof opts === "function") {
      this.onCreated = opts;
    } else {
      this.targetFolder = opts?.targetFolder;
      this.onCreated = opts?.onCreated;
    }
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal");

    const nextId = this.plugin.indexer.nextIdFor("project");
    let title = "";
    let lead = "";
    let status: ProjectStatus = "active";
    let startDate = todayIso();
    let stagesStr =
      lang === "en"
        ? "Pilot Exploration, Optimization, Formal Validation"
        : "预实验摸索, 条件优化, 正式重复验证";
    let description = "";

    contentEl.createEl("h2", { text: `${t(lang, "newProject")} (${nextId})` });

    new Setting(contentEl)
      .setName(lang === "en" ? "Project Title *" : "课题名称 *")
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "e.g., LNP Delivery Optimization" : "例如：脂质纳米粒递送体系优化")
          .onChange((v) => (title = v))
      );

    new Setting(contentEl)
      .setName(lang === "en" ? "Project Lead" : "负责人")
      .addText((txt) => txt.onChange((v) => (lead = v)));

    new Setting(contentEl)
      .setName(lang === "en" ? "Status" : "课题状态")
      .addDropdown((dd) =>
        dd
          .addOption("active", t(lang, "projectActive"))
          .addOption("paused", t(lang, "projectPaused"))
          .addOption("completed", t(lang, "projectCompleted"))
          .setValue(status)
          .onChange((v) => (status = v as ProjectStatus))
      );

    new Setting(contentEl)
      .setName(lang === "en" ? "Start Date" : "立项日期")
      .addText((txt) => {
        txt.inputEl.type = "date";
        txt.setValue(startDate).onChange((v) => (startDate = v));
      });

    new Setting(contentEl)
      .setName(lang === "en" ? "Research Stages (comma-separated)" : "预设研究阶段（逗号分隔）")
      .setDesc(
        lang === "en"
          ? "Used to group experiments within this project"
          : "新建归属该课题的实验记录时可直接下拉选择阶段"
      )
      .addText((txt) => txt.setValue(stagesStr).onChange((v) => (stagesStr = v)));

    new Setting(contentEl)
      .setName(lang === "en" ? "Summary / Hypothesis" : "课题简介与目标")
      .addTextArea((ta) => {
        ta.inputEl.rows = 3;
        ta.onChange((v) => (description = v));
      });

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
      this.close();
    const createBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Create Project" : "创建课题",
    });
    createBtn.onclick = async () => {
      if (!title.trim()) {
        new Notice(lang === "en" ? "Please enter a project title." : "请输入课题名称");
        return;
      }
      const safeTitle = sanitizeFileName(title);
      const stages = stagesStr
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const md = buildProjectMarkdown({
        id: nextId,
        title: safeTitle,
        status,
        lead,
        startDate,
        stages,
        description,
        lang,
      });
      const folder = this.targetFolder || this.plugin.settings.folders.projects;
      const file = await this.plugin.indexer.createFileIfNotExists(
        `${folder}/${safeTitle}.md`,
        md
      );
      this.close();
      if (this.onCreated) {
        this.onCreated(file);
      } else {
        await this.app.workspace.getLeaf(false).openFile(file);
      }
    };
  }
}

export class CreateExperimentModal extends Modal {
  private plugin: ObElnPlugin;
  private defaultProjectBasename?: string;
  private cloneSource?: ExperimentItem;
  private targetFolder?: string;
  private onCreated?: (file: TFile) => void;

  constructor(
    app: App,
    plugin: ObElnPlugin,
    opts?: {
      defaultProjectBasename?: string;
      cloneSource?: ExperimentItem;
      targetFolder?: string;
      onCreated?: (file: TFile) => void;
    }
  ) {
    super(app);
    this.plugin = plugin;
    this.defaultProjectBasename = opts?.defaultProjectBasename;
    this.cloneSource = opts?.cloneSource;
    this.targetFolder = opts?.targetFolder;
    this.onCreated = opts?.onCreated;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal");

    const nextId = this.plugin.indexer.nextIdFor("experiment");
    const projects = this.plugin.indexer.getProjects();

    let title = this.cloneSource
      ? `${this.cloneSource.title} (${lang === "en" ? "Repeat" : "重复/派生"})`
      : "";
    let date = todayIso();
    let projectBasename =
      this.cloneSource?.project ||
      this.defaultProjectBasename ||
      projects[0]?.basename ||
      "";
    let stage = this.cloneSource?.stage || "";
    let status: ExperimentStatus = "in_progress";
    let objective = "";

    contentEl.createEl("h2", {
      text: this.cloneSource
        ? lang === "en"
          ? `Clone / Follow-up Experiment (${nextId})`
          : `克隆派生实验 (${nextId})`
        : `${t(lang, "newExperiment")} (${nextId})`,
    });

    if (this.cloneSource) {
      contentEl.createDiv({
        cls: "obeln-callout-hint",
        text:
          lang === "en"
            ? `Inherits project, equipment, reagents, input samples & materials table from [[${this.cloneSource.basename}]].`
            : `将自动继承前序实验 [[${this.cloneSource.basename}]] 的课题、设备、试剂与样本清单并记录溯源双链。`,
      });
    }

    new Setting(contentEl)
      .setName(lang === "en" ? "Experiment Title *" : "实验标题 *")
      .addText((txt) =>
        txt
          .setValue(title)
          .setPlaceholder(
            lang === "en"
              ? "e.g., WB Validation of PD-L1 Expression"
              : "例如：WB 检测候选化合物对 PD-L1 蛋白表达的影响"
          )
          .onChange((v) => (title = v))
      );

    let stageInputEl: HTMLInputElement | null = null;
    const stageDatalistId = "obeln-stage-datalist";
    const stageDatalist = contentEl.createEl("datalist", { attr: { id: stageDatalistId } });

    const refreshStageSuggestions = (projName: string) => {
      stageDatalist.empty();
      const proj = projects.find((p) => p.basename === projName || p.title === projName);
      const stages =
        proj && proj.stages.length > 0
          ? proj.stages
          : lang === "en"
          ? ["Pilot Exploration", "Optimization", "Formal Validation"]
          : ["预实验摸索", "条件优化", "正式重复验证"];
      for (const s of stages) {
        stageDatalist.createEl("option", { value: s });
      }
      if (!stage && stages.length > 0 && stageInputEl) {
        stage = stages[0];
        stageInputEl.value = stage;
      }
    };

    new Setting(contentEl)
      .setName(lang === "en" ? "Belongs to Project" : "归属课题")
      .addDropdown((dd) => {
        dd.addOption("", lang === "en" ? "— Unassigned —" : "— 暂不归属课题 —");
        for (const p of projects) {
          dd.addOption(p.basename, `${p.id ? p.id + " · " : ""}${p.title}`);
        }
        dd.setValue(projectBasename);
        dd.onChange((v) => {
          projectBasename = v;
          refreshStageSuggestions(v);
        });
      });

    new Setting(contentEl)
      .setName(lang === "en" ? "Research Stage / Sub-direction" : "课题阶段 / 子方向")
      .addText((txt) => {
        stageInputEl = txt.inputEl;
        txt.inputEl.setAttribute("list", stageDatalistId);
        txt.setValue(stage).onChange((v) => (stage = v));
        refreshStageSuggestions(projectBasename);
      });

    new Setting(contentEl)
      .setName(lang === "en" ? "Date & Initial Status" : "实验日期与初始状态")
      .addText((txt) => {
        txt.inputEl.type = "date";
        txt.setValue(date).onChange((v) => (date = v));
      })
      .addDropdown((dd) =>
        dd
          .addOption("planned", t(lang, "statusPlanned"))
          .addOption("in_progress", t(lang, "statusInProgress"))
          .addOption("analyzing", t(lang, "statusAnalyzing"))
          .setValue(status)
          .onChange((v) => (status = v as ExperimentStatus))
      );

    new Setting(contentEl)
      .setName(lang === "en" ? "Objective / Variables" : "实验目的与变量设计")
      .addTextArea((ta) => {
        ta.inputEl.rows = 3;
        ta.onChange((v) => (objective = v));
      });

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
      this.close();
    const createBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Create Experiment" : "创建实验记录",
    });
    createBtn.onclick = async () => {
      if (!title.trim()) {
        new Notice(lang === "en" ? "Please enter an experiment title." : "请输入实验标题");
        return;
      }
      const safeTitle = sanitizeFileName(title);
      const fileName = `${nextId}-${safeTitle}.md`;
      const folder = this.targetFolder || this.plugin.indexer.getExperimentFolderPath(date);

      let inheritedTableSection = "";
      if (this.cloneSource) {
        const srcAbstract = this.app.vault.getAbstractFileByPath(this.cloneSource.filePath);
        if (srcAbstract instanceof TFile) {
          const srcContent = await this.app.vault.read(srcAbstract);
          const tableLines = srcContent
            .split(/\r?\n/)
            .filter((line) => line.trim().startsWith("|") && line.trim().endsWith("|"));
          if (tableLines.length >= 2) {
            inheritedTableSection = tableLines.join("\n");
          }
        }
      }

      const md = buildExperimentMarkdown({
        id: nextId,
        title: safeTitle,
        date,
        projectBasename,
        stage,
        status,
        parentExperimentBasename: this.cloneSource?.basename,
        equipments: this.cloneSource?.equipments,
        protocols: this.cloneSource?.protocols,
        reagents: this.cloneSource?.reagents,
        samples: this.cloneSource?.samples,
        objective,
        initialMaterialsSection: inheritedTableSection || undefined,
        lang,
      });

      const file = await this.plugin.indexer.createFileIfNotExists(`${folder}/${fileName}`, md);
      this.close();
      if (this.onCreated) {
        this.onCreated(file);
      } else {
        await this.app.workspace.getLeaf(false).openFile(file);
      }
    };
  }
}

export class CreateEquipmentModal extends Modal {
  private plugin: ObElnPlugin;
  private initialName: string;
  private targetFolder?: string;
  private onCreated?: (file: TFile) => void;

  constructor(
    app: App,
    plugin: ObElnPlugin,
    opts?: { initialName?: string; targetFolder?: string; onCreated?: (file: TFile) => void }
  ) {
    super(app);
    this.plugin = plugin;
    this.initialName = opts?.initialName ?? "";
    this.targetFolder = opts?.targetFolder;
    this.onCreated = opts?.onCreated;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal");

    const nextId = this.plugin.indexer.nextIdFor("equipment");
    let name = this.initialName;
    let category = "";
    let manufacturer = "";
    let city = "";
    let country = "";
    let model = "";
    let serialNo = "";
    let productUrl = "";
    let datasheetFile = "";
    let location = "";
    let status: EquipmentStatus = "normal";
    const customValues: Record<string, string> = {};

    contentEl.createEl("h2", { text: `${t(lang, "newEquipment")} (${nextId})` });

    new Setting(contentEl)
      .setName(lang === "en" ? "Equipment Name *" : "设备名称 *")
      .addText((txt) =>
        txt
          .setValue(name)
          .setPlaceholder(lang === "en" ? "e.g., Bio-Rad T100 Thermal Cycler" : "例如：Bio-Rad T100 PCR仪")
          .onChange((v) => (name = v))
      );

    new Setting(contentEl)
      .setName(lang === "en" ? "Category & Model" : "仪器类别与型号")
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "Category (e.g., Imaging)" : "类别（如：成像仪器）")
          .onChange((v) => (category = v))
      )
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "Model (e.g., ChemiDoc MP)" : "型号（如：T100）")
          .onChange((v) => (model = v))
      );

    const vendorListId = "obeln-eqp-vendor-list";
    const datalist = contentEl.createEl("datalist", { attr: { id: vendorListId } });
    for (const vKey of Object.keys(this.plugin.settings.vendorMemory)) {
      datalist.createEl("option", { value: vKey });
    }

    let cityInput: HTMLInputElement | null = null;
    let countryInput: HTMLInputElement | null = null;

    new Setting(contentEl)
      .setName(lang === "en" ? "Manufacturer (for Paper Citation)" : "品牌 / 制造商（支持自动带出产地）")
      .addText((txt) => {
        txt.inputEl.setAttribute("list", vendorListId);
        txt.setPlaceholder("e.g., Bio-Rad / BD Biosciences").onChange((v) => {
          manufacturer = v;
          const found = lookupVendorLocation(v, this.plugin.settings.vendorMemory);
          if (found) {
            if (!city && cityInput) {
              city = found.city;
              cityInput.value = found.city;
            }
            if (!country && countryInput) {
              country = found.country;
              countryInput.value = found.country;
            }
          }
        });
      });

    new Setting(contentEl)
      .setName(lang === "en" ? "City/State & Country" : "厂商城市/州 与 国家（写论文引用）")
      .addText((txt) => {
        cityInput = txt.inputEl;
        txt.setPlaceholder("e.g., Hercules, CA").onChange((v) => (city = v));
      })
      .addText((txt) => {
        countryInput = txt.inputEl;
        txt.setPlaceholder("e.g., USA").onChange((v) => (country = v));
      });

    new Setting(contentEl)
      .setName(lang === "en" ? "Location & Status" : "存放房间位置与当前状态")
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "e.g., Room B302" : "例如：B302 分子实验室")
          .onChange((v) => (location = v))
      )
      .addDropdown((dd) =>
        dd
          .addOption("normal", t(lang, "eqpNormal"))
          .addOption("maintenance", t(lang, "eqpMaintenance"))
          .addOption("offline", t(lang, "eqpOffline"))
          .setValue(status)
          .onChange((v) => (status = v as EquipmentStatus))
      );

    new Setting(contentEl)
      .setName(lang === "en" ? "Online Manual URL" : "官网产品页 / 在线说明书 URL")
      .addText((txt) => txt.setPlaceholder("https://...").onChange((v) => (productUrl = v)));

    let dsInput: HTMLInputElement | null = null;
    new Setting(contentEl)
      .setName(lang === "en" ? "Local PDF Manual (Vault)" : "本地 PDF 操作手册（归档入库防失效）")
      .addText((txt) => {
        dsInput = txt.inputEl;
        txt
          .setPlaceholder(lang === "en" ? "Vault path or click Import PDF" : "库内路径，或点击右侧导入本地 PDF")
          .onChange((v) => (datasheetFile = v));
      })
      .addButton((btn) =>
        btn
          .setButtonText(lang === "en" ? "Import PDF" : "选本地 PDF 归档")
          .onClick(() => {
            void importPdfManualToVault(this.plugin, (savedPath) => {
              datasheetFile = savedPath;
              if (dsInput) dsInput.value = savedPath;
            });
          })
      );

    for (const cf of this.plugin.settings.customFields.filter((f) =>
      f.modules.includes("equipment")
    )) {
      new Setting(contentEl)
        .setName(lang === "en" ? cf.labelEn || cf.key : cf.labelZh || cf.key)
        .addText((txt) => txt.onChange((v) => (customValues[cf.key] = v)));
    }

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
      this.close();
    const saveBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Save Equipment" : "保存设备",
    });
    saveBtn.onclick = async () => {
      if (!name.trim()) {
        new Notice(lang === "en" ? "Equipment name is required." : "请输入设备名称");
        return;
      }
      if (manufacturer.trim() && (city.trim() || country.trim())) {
        this.plugin.settings.vendorMemory[manufacturer.trim()] = {
          city: city.trim(),
          country: country.trim(),
        };
        await this.plugin.saveSettings();
      }
      const safeName = sanitizeFileName(name);
      const md = buildEquipmentMarkdown({
        id: nextId,
        name: safeName,
        category,
        manufacturer,
        city,
        country,
        model,
        serialNo,
        productUrl,
        datasheetFile,
        location,
        status,
        customFields: customValues,
        lang,
      });
      const folder = this.targetFolder || this.plugin.settings.folders.equipment;
      const file = await this.plugin.indexer.createFileIfNotExists(
        `${folder}/${safeName}.md`,
        md
      );
      this.close();
      if (this.onCreated) {
        this.onCreated(file);
      } else {
        await this.app.workspace.getLeaf(false).openFile(file);
      }
    };
  }
}

export class CreateProtocolModal extends Modal {
  private plugin: ObElnPlugin;
  private initialName: string;
  private targetFolder?: string;
  private onCreated?: (file: TFile) => void;

  constructor(
    app: App,
    plugin: ObElnPlugin,
    opts?: { initialName?: string; targetFolder?: string; onCreated?: (file: TFile) => void }
  ) {
    super(app);
    this.plugin = plugin;
    this.initialName = opts?.initialName ?? "";
    this.targetFolder = opts?.targetFolder;
    this.onCreated = opts?.onCreated;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal");

    const nextId = this.plugin.indexer.nextIdFor("protocol");
    let name = this.initialName;
    let category = "";
    let duration = "";
    let stepsBody =
      lang === "en"
        ? "1. [ ] Step 1: \n2. [ ] Step 2: \n3. [ ] Step 3: "
        : "1. [ ] 步骤一：\n2. [ ] 步骤二：\n3. [ ] 步骤三：";

    contentEl.createEl("h2", { text: `${t(lang, "newProtocol")} (${nextId})` });

    new Setting(contentEl)
      .setName(lang === "en" ? "Protocol Name *" : "标准步骤名称 *")
      .addText((txt) =>
        txt
          .setValue(name)
          .setPlaceholder(lang === "en" ? "e.g., Standard Western Blot SOP" : "例如：Western Blot 标准免疫印迹步骤")
          .onChange((v) => (name = v))
      );

    new Setting(contentEl)
      .setName(lang === "en" ? "Category & Duration" : "步骤分类与预计耗时")
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "Category (e.g., Protein Assay)" : "分类（如：蛋白检测）")
          .onChange((v) => (category = v))
      )
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "Duration (e.g., 3 hours)" : "预计耗时（如：3 小时）")
          .onChange((v) => (duration = v))
      );

    contentEl.createEl("div", {
      cls: "obeln-field-label",
      text: lang === "en" ? "Standard Step Checklist (Markdown)" : "标准操作流程正文（插入实验时将快照展开供勾选和微调）",
    });
    const ta = contentEl.createEl("textarea", { cls: "obeln-textarea-large" });
    ta.rows = 8;
    ta.value = stepsBody;
    ta.oninput = () => {
      stepsBody = ta.value;
    };

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
      this.close();
    const saveBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Save Protocol" : "保存步骤",
    });
    saveBtn.onclick = async () => {
      if (!name.trim()) {
        new Notice(lang === "en" ? "Protocol name is required." : "请输入步骤名称");
        return;
      }
      const safeName = sanitizeFileName(name);
      const md = buildProtocolMarkdown({
        id: nextId,
        name: safeName,
        category,
        duration,
        updatedAt: todayIso(),
        stepsBody,
        lang,
      });
      const folder = this.targetFolder || this.plugin.settings.folders.protocols;
      const file = await this.plugin.indexer.createFileIfNotExists(
        `${folder}/${safeName}.md`,
        md
      );
      this.close();
      if (this.onCreated) {
        this.onCreated(file);
      } else {
        await this.app.workspace.getLeaf(false).openFile(file);
      }
    };
  }
}

export class CreateReagentModal extends Modal {
  private plugin: ObElnPlugin;
  private initialName: string;
  private initialSubtype: ReagentSubtype;
  private targetFolder?: string;
  private onCreated?: (file: TFile) => void;

  constructor(
    app: App,
    plugin: ObElnPlugin,
    opts?: {
      initialName?: string;
      initialSubtype?: ReagentSubtype;
      targetFolder?: string;
      onCreated?: (file: TFile) => void;
    }
  ) {
    super(app);
    this.plugin = plugin;
    this.initialName = opts?.initialName ?? "";
    this.initialSubtype = opts?.initialSubtype ?? "antibody";
    this.targetFolder = opts?.targetFolder;
    this.onCreated = opts?.onCreated;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal", "obeln-modal-wide");

    const nextId = this.plugin.indexer.nextIdFor("reagent");
    let subtype: ReagentSubtype = this.initialSubtype;
    let name = this.initialName;
    let category = subtype === "antibody" ? (lang === "en" ? "Primary Antibody" : "一抗") : "";
    let vendor = "";
    let city = "";
    let country = "";
    let catNo = "";
    let lotNo = "";
    let casNo = "";
    let rrid = "";
    let productUrl = "";
    let datasheetFile = "";
    let hostSpecies = "Rabbit";
    let clonality = "Monoclonal";
    let cloneId = "";
    const reactivitySet = new Set<string>(["Human", "Mouse"]);
    const appsSet = new Set<string>(["WB"]);
    let customReactivity = "";
    let recommendedDilution = "";
    let spec = subtype === "antibody" ? "100 μL" : "";
    let storageTemp = "-20℃";
    let location = "";
    let expiryDate = "";
    let stockStatus: StockStatus = "sufficient";
    const customValues: Record<string, string> = {};

    const renderForm = () => {
      contentEl.empty();
      contentEl.createEl("h2", { text: `${t(lang, "newReagent")} (${nextId})` });

      // Subtype pill switch
      const switchBar = contentEl.createDiv({ cls: "obeln-pill-switch" });
      const abBtn = switchBar.createEl("button", {
        cls: `obeln-pill-btn ${subtype === "antibody" ? "is-active" : ""}`,
        text: `🧬 ${t(lang, "subtypeAntibody")}`,
      });
      const genBtn = switchBar.createEl("button", {
        cls: `obeln-pill-btn ${subtype === "general" ? "is-active" : ""}`,
        text: `🧪 ${t(lang, "subtypeGeneral")}`,
      });
      abBtn.onclick = () => {
        subtype = "antibody";
        if (!category) category = lang === "en" ? "Primary Antibody" : "一抗";
        renderForm();
      };
      genBtn.onclick = () => {
        subtype = "general";
        if (category === "一抗" || category === "Primary Antibody") category = "";
        renderForm();
      };

      new Setting(contentEl)
        .setName(lang === "en" ? "Reagent / Antibody Name *" : "试剂 / 抗体名称 *")
        .addText((txt) =>
          txt
            .setValue(name)
            .setPlaceholder(
              subtype === "antibody"
                ? "e.g., Anti-GAPDH Rabbit mAb"
                : "e.g., RIPA Lysis Buffer / Lipofectamine 3000"
            )
            .onChange((v) => (name = v))
        )
        .addText((txt) =>
          txt
            .setValue(category)
            .setPlaceholder(lang === "en" ? "Category (e.g., Primary Ab / Kit)" : "分类（如：一抗 / 二抗 / 试剂盒）")
            .onChange((v) => (category = v))
        );

      // Vendor + City/State + Country with auto-memory
      const vendorListId = "obeln-rgt-vendor-list";
      const datalist = contentEl.createEl("datalist", { attr: { id: vendorListId } });
      for (const vKey of Object.keys(this.plugin.settings.vendorMemory)) {
        datalist.createEl("option", { value: vKey });
      }

      let cityInput: HTMLInputElement | null = null;
      let countryInput: HTMLInputElement | null = null;

      new Setting(contentEl)
        .setName(
          lang === "en"
            ? "Brand / Vendor & Cat. No. (Paper Citation)"
            : "品牌 (Vendor) 与 货号 (CAT. NO.)"
        )
        .setDesc(
          lang === "en"
            ? "Selecting a known brand auto-fills City/State & Country (e.g., ABclonal -> MA, USA)"
            : "输入或选择常见品牌（如 ABclonal、CST、Abcam、Beyotime）将自动带出城市/州与国家"
        )
        .addText((txt) => {
          txt.inputEl.setAttribute("list", vendorListId);
          txt
            .setValue(vendor)
            .setPlaceholder("Brand (e.g., ABclonal)")
            .onChange((v) => {
              vendor = v;
              const found = lookupVendorLocation(v, this.plugin.settings.vendorMemory);
              if (found) {
                city = found.city;
                country = found.country;
                if (cityInput) cityInput.value = city;
                if (countryInput) countryInput.value = country;
              }
            });
        })
        .addText((txt) =>
          txt
            .setValue(catNo)
            .setPlaceholder("Cat. No. (e.g., A23108)")
            .onChange((v) => (catNo = v))
        );

      new Setting(contentEl)
        .setName(lang === "en" ? "City/State, Country & Lot No." : "城市/州、国家 与 批号 (Lot No.)")
        .addText((txt) => {
          cityInput = txt.inputEl;
          txt
            .setValue(city)
            .setPlaceholder("City/State (e.g., MA)")
            .onChange((v) => (city = v));
        })
        .addText((txt) => {
          countryInput = txt.inputEl;
          txt
            .setValue(country)
            .setPlaceholder("Country (e.g., USA)")
            .onChange((v) => (country = v));
        })
        .addText((txt) =>
          txt
            .setValue(lotNo)
            .setPlaceholder("Lot No.")
            .onChange((v) => (lotNo = v))
        );

      if (subtype === "antibody") {
        const abBox = contentEl.createDiv({ cls: "obeln-antibody-panel" });
        abBox.createEl("div", {
          cls: "obeln-panel-subtitle",
          text:
            lang === "en"
              ? "Antibody Specifics & RRID"
              : "抗体专属参数（Host · Reactivity · 应用类型 · 推荐稀释比 · RRID）",
        });

        new Setting(abBox)
          .setName("RRID")
          .setDesc(
            lang === "en"
              ? "Auto-included in Key Resources Table & citations (e.g., RRID:AB_2769509)"
              : "用于投稿 Key Resources Table 及一键跳转 SciCrunch 核验（输入 AB_xxx 自动补全前缀）"
          )
          .addText((txt) =>
            txt
              .setValue(rrid)
              .setPlaceholder("e.g., RRID:AB_2769509")
              .onChange((v) => (rrid = v))
          );

        new Setting(abBox)
          .setName(lang === "en" ? "Host Species, Clonality & Clone ID" : "Host Species（宿主）、单/多抗 与 克隆号")
          .addDropdown((dd) => {
            for (const sp of ["Rabbit", "Mouse", "Rat", "Goat", "Hamster", "Human", "Sheep", "Chicken", "Donkey"]) {
              dd.addOption(sp, sp);
            }
            dd.setValue(hostSpecies).onChange((v) => (hostSpecies = v));
          })
          .addDropdown((dd) =>
            dd
              .addOption("Monoclonal", "Monoclonal (单抗)")
              .addOption("Polyclonal", "Polyclonal (多抗)")
              .addOption("Recombinant", "Recombinant (重组单抗)")
              .setValue(clonality)
              .onChange((v) => (clonality = v))
          )
          .addText((txt) =>
            txt
              .setValue(cloneId)
              .setPlaceholder("Clone ID (optional)")
              .onChange((v) => (cloneId = v))
          );

        // Verified Reactivity multi-select chips
        const reactRow = abBox.createDiv({ cls: "obeln-chip-field" });
        reactRow.createSpan({
          cls: "obeln-chip-label",
          text: lang === "en" ? "Verified Reactivity:" : "Verified Reactivity（验证反应种属）：",
        });
        const reactChips = reactRow.createDiv({ cls: "obeln-chip-group" });
        for (const sp of ["Human", "Mouse", "Rat", "Monkey", "Pig", "Zebrafish", "Dog"]) {
          const chip = reactChips.createEl("button", {
            type: "button",
            cls: `obeln-chip ${reactivitySet.has(sp) ? "is-selected" : ""}`,
            text: sp,
          });
          chip.onclick = () => {
            if (reactivitySet.has(sp)) reactivitySet.delete(sp);
            else reactivitySet.add(sp);
            chip.toggleClass("is-selected", reactivitySet.has(sp));
          };
        }
        const extraSpInput = reactRow.createEl("input", {
          type: "text",
          cls: "obeln-chip-extra-input",
          placeholder: lang === "en" ? "+ other species" : "+ 其他种属(逗号分隔)",
        });
        extraSpInput.value = customReactivity;
        extraSpInput.oninput = () => (customReactivity = extraSpInput.value);

        // Applications multi-select chips (WB, FC, IHC, IF, IP, ChIP, ELISA)
        const appRow = abBox.createDiv({ cls: "obeln-chip-field" });
        appRow.createSpan({
          cls: "obeln-chip-label",
          text: lang === "en" ? "Applications:" : "应用类型（Applications）：",
        });
        const appChips = appRow.createDiv({ cls: "obeln-chip-group" });
        for (const ap of ["WB", "FC", "IHC", "IF", "IP", "ChIP", "ELISA", "ICC", " CyTOF"]) {
          const cleanAp = ap.trim();
          const chip = appChips.createEl("button", {
            type: "button",
            cls: `obeln-chip ${appsSet.has(cleanAp) ? "is-selected" : ""}`,
            text: cleanAp,
          });
          chip.onclick = () => {
            if (appsSet.has(cleanAp)) appsSet.delete(cleanAp);
            else appsSet.add(cleanAp);
            chip.toggleClass("is-selected", appsSet.has(cleanAp));
          };
        }

        new Setting(abBox)
          .setName(lang === "en" ? "Recommended Dilution / Dosage" : "推荐稀释比 / 用量")
          .setDesc(
            lang === "en"
              ? "Shown automatically as a reference when inserting into an experiment"
              : "在实验记录中插入该抗体时，会自动显示此推荐稀释比方便参考"
          )
          .addText((txt) =>
            txt
              .setValue(recommendedDilution)
              .setPlaceholder("e.g., WB 1:2000-1:5000; IHC 1:200; FC 1:100")
              .onChange((v) => (recommendedDilution = v))
          );
      } else {
        new Setting(contentEl)
          .setName(lang === "en" ? "CAS No. & Optional RRID" : "CAS 号 与 可选标识符 (RRID)")
          .addText((txt) =>
            txt
              .setValue(casNo)
              .setPlaceholder("CAS No. (e.g., 67-68-5)")
              .onChange((v) => (casNo = v))
          )
          .addText((txt) =>
            txt
              .setValue(rrid)
              .setPlaceholder("RRID (optional)")
              .onChange((v) => (rrid = v))
          );
      }

      // Datasheet URL & Local PDF Datasheet
      new Setting(contentEl)
        .setName(lang === "en" ? "Online Datasheet / Product URL" : "官网产品链接 / 在线说明书")
        .addText((txt) =>
          txt
            .setValue(productUrl)
            .setPlaceholder("https://abclonal.com/...")
            .onChange((v) => (productUrl = v))
        );

      let dsInput: HTMLInputElement | null = null;
      new Setting(contentEl)
        .setName(lang === "en" ? "Local PDF Datasheet" : "本地 PDF 说明书归档（库内分屏速查）")
        .addText((txt) => {
          dsInput = txt.inputEl;
          txt
            .setValue(datasheetFile)
            .setPlaceholder(lang === "en" ? "Vault path or click Import PDF" : "库内路径，或点右侧上传 PDF 归档")
            .onChange((v) => (datasheetFile = v));
        })
        .addButton((btn) =>
          btn
            .setButtonText(lang === "en" ? "Import PDF" : "选本地 PDF 归档")
            .onClick(() => {
              void importPdfManualToVault(this.plugin, (savedPath) => {
                datasheetFile = savedPath;
                if (dsInput) dsInput.value = savedPath;
              });
            })
        );

      // Storage, Spec, Expiry & Stock Status
      new Setting(contentEl)
        .setName(lang === "en" ? "Spec, Storage Temp & Location" : "规格、储存温区 与 冰箱/货架位置")
        .addText((txt) =>
          txt
            .setValue(spec)
            .setPlaceholder(lang === "en" ? "Spec (100 μL / 500 mL)" : "规格（如 100 μL）")
            .onChange((v) => (spec = v))
        )
        .addDropdown((dd) =>
          dd
            .addOption("-80℃", "-80℃")
            .addOption("-20℃", "-20℃")
            .addOption("4℃", "4℃")
            .addOption("RT", lang === "en" ? "RT (Room Temp)" : "RT (室温)")
            .addOption("LN2", lang === "en" ? "Liquid N2" : "液氮")
            .setValue(storageTemp)
            .onChange((v) => (storageTemp = v))
        )
        .addText((txt) =>
          txt
            .setValue(location)
            .setPlaceholder(lang === "en" ? "e.g., -20℃ Box A1" : "如：B302 -20℃抗体箱A1盒")
            .onChange((v) => (location = v))
        );

      new Setting(contentEl)
        .setName(lang === "en" ? "Expiry Date & Stock Status" : "有效期 与 库存状态")
        .addText((txt) => {
          txt.inputEl.type = "date";
          txt.setValue(expiryDate).onChange((v) => (expiryDate = v));
        })
        .addDropdown((dd) =>
          dd
            .addOption("sufficient", t(lang, "stockSufficient"))
            .addOption("low", t(lang, "stockLow"))
            .addOption("empty", t(lang, "stockEmpty"))
            .setValue(stockStatus)
            .onChange((v) => (stockStatus = v as StockStatus))
        );

      for (const cf of this.plugin.settings.customFields.filter((f) =>
        f.modules.includes("reagent")
      )) {
        new Setting(contentEl)
          .setName(lang === "en" ? cf.labelEn || cf.key : cf.labelZh || cf.key)
          .addText((txt) =>
            txt.setValue(customValues[cf.key] ?? "").onChange((v) => (customValues[cf.key] = v))
          );
      }

      const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
      footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
        this.close();
      const saveBtn = footer.createEl("button", {
        cls: "mod-cta",
        text: lang === "en" ? "Save Reagent" : "保存入库",
      });
      saveBtn.onclick = async () => {
        if (!name.trim()) {
          new Notice(lang === "en" ? "Reagent name is required." : "请输入试剂或抗体名称");
          return;
        }
        if (vendor.trim() && (city.trim() || country.trim())) {
          this.plugin.settings.vendorMemory[vendor.trim()] = {
            city: city.trim(),
            country: country.trim(),
          };
          await this.plugin.saveSettings();
        }
        const reactivity = [
          ...Array.from(reactivitySet),
          ...customReactivity
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
        ];
        const safeName = sanitizeFileName(name);
        const md = buildReagentMarkdown({
          id: nextId,
          name: safeName,
          subtype,
          category,
          vendor,
          city,
          country,
          catNo,
          lotNo,
          casNo,
          rrid: normalizeRrid(rrid),
          productUrl,
          datasheetFile,
          hostSpecies,
          clonality,
          cloneId,
          reactivity,
          applications: Array.from(appsSet),
          recommendedDilution,
          spec,
          storageTemp,
          location,
          expiryDate,
          stockStatus,
          customFields: customValues,
          lang,
        });

        const folder = this.targetFolder || this.plugin.indexer.getReagentFolderPath();
        const file = await this.plugin.indexer.createFileIfNotExists(
          `${folder}/${safeName}.md`,
          md
        );
        this.close();
        if (this.onCreated) {
          this.onCreated(file);
        } else {
          await this.app.workspace.getLeaf(false).openFile(file);
        }
      };
    };

    renderForm();
  }
}

export class CreateSampleModal extends Modal {
  private plugin: ObElnPlugin;
  private sourceExperimentFile?: TFile;
  private sourceExperimentItem?: ExperimentItem;
  private initialName: string;
  private targetFolder?: string;
  private onCreated?: (file: TFile) => void;

  constructor(
    app: App,
    plugin: ObElnPlugin,
    opts?: {
      sourceExperimentFile?: TFile;
      sourceExperimentItem?: ExperimentItem;
      initialName?: string;
      targetFolder?: string;
      onCreated?: (file: TFile) => void;
    }
  ) {
    super(app);
    this.plugin = plugin;
    this.sourceExperimentFile = opts?.sourceExperimentFile;
    this.sourceExperimentItem = opts?.sourceExperimentItem;
    this.initialName = opts?.initialName ?? "";
    this.targetFolder = opts?.targetFolder;
    this.onCreated = opts?.onCreated;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal");

    const nextId = this.plugin.indexer.nextIdFor("sample");
    const allSamples = this.plugin.indexer.getSamples();
    let name = this.initialName;
    let sampleType = "";
    let createdDate = todayIso();
    let spec = "";
    let storageTemp = "-80℃";
    let location = "";
    let expiryDate = "";
    let stockStatus: StockStatus = "sufficient";
    const selectedParents = new Set<string>(this.sourceExperimentItem?.samples ?? []);
    const customValues: Record<string, string> = {};

    contentEl.createEl("h2", {
      text: this.sourceExperimentItem
        ? lang === "en"
          ? `Register Output Sample (${nextId})`
          : `登记本实验新产出样本 (${nextId})`
        : `${t(lang, "newSample")} (${nextId})`,
    });

    if (this.sourceExperimentItem) {
      contentEl.createDiv({
        cls: "obeln-callout-hint",
        text:
          lang === "en"
            ? `Source Experiment: [[${this.sourceExperimentItem.basename}]]`
            : `自动关联来源实验：[[${this.sourceExperimentItem.basename}]]`,
      });
    }

    new Setting(contentEl)
      .setName(lang === "en" ? "Sample Name *" : "样本名称 *")
      .addText((txt) =>
        txt
          .setValue(name)
          .setPlaceholder(
            lang === "en"
              ? "e.g., A549 IFN-g Lysate Batch 1"
              : "例如：A549-IFNg刺激总蛋白裂解液"
          )
          .onChange((v) => (name = v))
      )
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "Type (e.g., Lysate / Plasmid / Cell)" : "类型（如：裂解液/质粒/细胞/组织）")
          .onChange((v) => (sampleType = v))
      );

    if (allSamples.length > 0) {
      const parentWrap = contentEl.createDiv({ cls: "obeln-chip-field" });
      parentWrap.createSpan({
        cls: "obeln-chip-label",
        text:
          lang === "en"
            ? "Parent Samples (Lineage):"
            : "父样本溯源（点击选择本样本衍生自哪些上游样本）：",
      });
      const chipGroup = parentWrap.createDiv({ cls: "obeln-chip-group" });
      for (const smp of allSamples.slice(0, 30)) {
        const isSel = selectedParents.has(smp.basename) || selectedParents.has(smp.title);
        const chip = chipGroup.createEl("button", {
          type: "button",
          cls: `obeln-chip ${isSel ? "is-selected" : ""}`,
          text: smp.title,
        });
        chip.onclick = () => {
          if (selectedParents.has(smp.basename)) {
            selectedParents.delete(smp.basename);
            selectedParents.delete(smp.title);
          } else {
            selectedParents.add(smp.basename);
          }
          chip.toggleClass("is-selected", selectedParents.has(smp.basename));
        };
      }
    }

    new Setting(contentEl)
      .setName(lang === "en" ? "Concentration/Volume, Temp & Location" : "浓度/规格、储存温区 与 存放位置")
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "e.g., 2.4 mg/mL, 150 μL" : "如：2.4 mg/mL (3 管)")
          .onChange((v) => (spec = v))
      )
      .addDropdown((dd) =>
        dd
          .addOption("-80℃", "-80℃")
          .addOption("-20℃", "-20℃")
          .addOption("4℃", "4℃")
          .addOption("LN2", lang === "en" ? "Liquid N2" : "液氮")
          .addOption("RT", lang === "en" ? "RT" : "室温")
          .setValue(storageTemp)
          .onChange((v) => (storageTemp = v))
      )
      .addText((txt) =>
        txt
          .setPlaceholder(lang === "en" ? "e.g., -80℃ Rack 2 Box B1" : "如：-80℃冰箱 2层蛋白盒1")
          .onChange((v) => (location = v))
      );

    new Setting(contentEl)
      .setName(lang === "en" ? "Created Date, Expiry & Status" : "制备日期、有效期（可选）与状态")
      .addText((txt) => {
        txt.inputEl.type = "date";
        txt.setValue(createdDate).onChange((v) => (createdDate = v));
      })
      .addText((txt) => {
        txt.inputEl.type = "date";
        txt.setValue(expiryDate).onChange((v) => (expiryDate = v));
      })
      .addDropdown((dd) =>
        dd
          .addOption("sufficient", t(lang, "stockSufficient"))
          .addOption("low", t(lang, "stockLow"))
          .addOption("empty", t(lang, "stockEmpty"))
          .setValue(stockStatus)
          .onChange((v) => (stockStatus = v as StockStatus))
      );

    for (const cf of this.plugin.settings.customFields.filter((f) => f.modules.includes("sample"))) {
      new Setting(contentEl)
        .setName(lang === "en" ? cf.labelEn || cf.key : cf.labelZh || cf.key)
        .addText((txt) => txt.onChange((v) => (customValues[cf.key] = v)));
    }

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
      this.close();
    const saveBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Save Sample" : "保存样本",
    });
    saveBtn.onclick = async () => {
      if (!name.trim()) {
        new Notice(lang === "en" ? "Sample name is required." : "请输入样本名称");
        return;
      }
      const safeName = sanitizeFileName(name);
      const fileStem = this.plugin.settings.prefixes.includeSampleIdInFilename
        ? `${nextId}-${safeName}`
        : safeName;

      const md = buildSampleMarkdown({
        id: nextId,
        name: safeName,
        sampleType,
        sourceExperimentBasename: this.sourceExperimentItem?.basename,
        parentSampleBasenames: Array.from(selectedParents),
        createdDate,
        spec,
        storageTemp,
        location,
        expiryDate,
        stockStatus,
        customFields: customValues,
        lang,
      });

      const folder = this.targetFolder || this.plugin.indexer.getSampleFolderPath();
      const sampleFile = await this.plugin.indexer.createFileIfNotExists(
        `${folder}/${fileStem}.md`,
        md
      );

      // If registered as output sample of an experiment, sync back to experiment note!
      if (this.sourceExperimentFile) {
        await this.plugin.indexer.syncExperimentFrontmatterArray(
          this.sourceExperimentFile,
          "output_samples",
          [sampleFile.basename]
        );
        const expText = await this.app.vault.read(this.sourceExperimentFile);
        const parentStr =
          selectedParents.size > 0
            ? Array.from(selectedParents)
                .map((p) => `[[${p}]]`)
                .join(", ")
            : "";
        const bullet = `- [[${sampleFile.basename}]]${spec ? ` (${spec})` : ""}${
          parentStr ? ` — ${lang === "en" ? "Derived from" : "衍生自"}: ${parentStr}` : ""
        }`;
        const updatedText = appendBulletToSection(
          expText,
          [t("zh", "outputSamplesSectionHeading"), t("en", "outputSamplesSectionHeading")],
          t(lang, "outputSamplesSectionHeading"),
          bullet
        );
        await this.app.vault.modify(this.sourceExperimentFile, updatedText);
        new Notice(
          lang === "en"
            ? `Output sample [[${sampleFile.basename}]] registered & linked!`
            : `产出样本 [[${sampleFile.basename}]] 已建档并关联至当前实验！`
        );
      }

      this.close();
      if (this.onCreated) {
        this.onCreated(sampleFile);
      } else if (!this.sourceExperimentFile) {
        await this.app.workspace.getLeaf(false).openFile(sampleFile);
      }
    };
  }
}
