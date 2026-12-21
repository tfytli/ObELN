import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type ObElnPlugin from "../main";
import { Language } from "../types";
import { getFolderPresets } from "./defaults";

export class ObElnSettingTab extends PluginSettingTab {
  private plugin: ObElnPlugin;

  constructor(app: App, plugin: ObElnPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    const s = this.plugin.settings;
    const lang = s.language;
    containerEl.empty();

    containerEl.createEl("h2", {
      text: lang === "en" ? "ObELN Electronic Lab Notebook Settings" : "ObELN 电子实验记录本设置",
    });

    // 1. Language & Folder Presets
    new Setting(containerEl)
      .setName(lang === "en" ? "Interface & Template Language" : "界面与新建模板语言")
      .setDesc(
        lang === "en"
          ? "Underlying YAML frontmatter keys always remain standard English for cross-plugin compatibility."
          : "底层 YAML 属性键始终保持标准英文以兼容 Bases/Dataview，界面与笔记章节支持中英双语切换。"
      )
      .addDropdown((dd) =>
        dd
          .addOption("zh", "简体中文")
          .addOption("en", "English")
          .setValue(s.language)
          .onChange(async (v) => {
            s.language = v as Language;
            await this.plugin.saveSettings();
            this.plugin.refreshAllViews();
            this.display();
          })
      )
      .addButton((btn) =>
        btn
          .setButtonText(
            lang === "en" ? "Apply EN Folder Preset" : "一键套用当前语言目录预设"
          )
          .onClick(async () => {
            const preset = getFolderPresets(s.language);
            Object.assign(s.folders, preset);
            await this.plugin.saveSettings();
            new Notice(
              lang === "en" ? "Folder paths updated to preset." : "目录名称已更新为预设方案"
            );
            this.display();
          })
      );

    // 2. Modular Folder Paths
    containerEl.createEl("h3", {
      text: lang === "en" ? "Module Folder Paths" : "六大模块与附件目录配置",
    });

    const folderItems: Array<[keyof typeof s.folders, string, string]> = [
      ["dashboard", "看板目录", "Dashboard Folder"],
      ["projects", "课题目录", "Projects Folder"],
      ["experiments", "实验记录目录", "Experiments Folder"],
      ["equipment", "设备目录", "Equipment Folder"],
      ["protocols", "标准步骤目录", "Protocols Folder"],
      ["reagentsSamples", "试剂及样本目录", "Reagents & Samples Folder"],
      ["attachments", "实验附件根目录", "Attachments Root Folder"],
      ["manualsSubfolder", "PDF 说明书子目录名", "Datasheet Manuals Subfolder"],
    ];

    for (const [key, zhLabel, enLabel] of folderItems) {
      new Setting(containerEl)
        .setName(lang === "en" ? enLabel : zhLabel)
        .addText((txt) =>
          txt.setValue(String(s.folders[key])).onChange(async (v) => {
            (s.folders[key] as string) = v.trim();
            await this.plugin.saveSettings();
          })
        );
    }

    new Setting(containerEl)
      .setName(
        lang === "en"
          ? "Subdivide Reagents & Samples into subfolders"
          : "在「试剂及样本」目录下自动分设「试剂/」与「样本/」子目录"
      )
      .addToggle((tg) =>
        tg.setValue(s.folders.useReagentSampleSubfolders).onChange(async (v) => {
          s.folders.useReagentSampleSubfolders = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName(
        lang === "en"
          ? "Organize experiments into YYYY-MM subfolders"
          : "实验记录按「YYYY-MM」年月子目录自动归档"
      )
      .addToggle((tg) =>
        tg.setValue(s.folders.organizeExperimentsByMonth).onChange(async (v) => {
          s.folders.organizeExperimentsByMonth = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName(
        lang === "en"
          ? "Auto-archive pasted result images per experiment"
          : "实验记录中粘贴分析结果图片时，自动归档至 附件/<实验编号>/"
      )
      .addToggle((tg) =>
        tg.setValue(s.folders.autoArchiveExperimentAttachments).onChange(async (v) => {
          s.folders.autoArchiveExperimentAttachments = v;
          await this.plugin.saveSettings();
        })
      );

    // 3. Paper Citation Templates
    containerEl.createEl("h3", {
      text:
        lang === "en"
          ? "Paper Citation & Materials and Methods Format"
          : "论文引用一键复制与 Materials & Methods 格式模板",
    });

    new Setting(containerEl)
      .setName(lang === "en" ? "Default Single-Copy Preset" : "单条「复制论文引用」默认格式")
      .addDropdown((dd) =>
        dd
          .addOption("compact", "Compact (e.g., ABclonal, MA, CAT. NO. A23108)")
          .addOption("full", "Full with Country & RRID")
          .addOption("antibody_detail", "Antibody Detailed (Host + Brand + Cat# + RRID + Dilution)")
          .setValue(s.citation.defaultPreset)
          .onChange(async (v) => {
            s.citation.defaultPreset = v as typeof s.citation.defaultPreset;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName(lang === "en" ? "Compact Citation Template" : "紧凑期刊引用模板")
      .setDesc("Placeholders: {vendor}, {city}, {country}, {cat_no}, {lot_no}, {rrid}, {rrid_suffix}")
      .addText((txt) =>
        txt.setValue(s.citation.compactTemplate).onChange(async (v) => {
          s.citation.compactTemplate = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName(lang === "en" ? "Antibody Detailed Template" : "抗体完整引用模板")
      .setDesc("Placeholders: {name}, {host_clonality}, {vendor}, {city}, {country_part}, {cat_no}, {rrid_suffix}, {dilution_suffix}")
      .addText((txt) =>
        txt.setValue(s.citation.antibodyTemplate).onChange(async (v) => {
          s.citation.antibodyTemplate = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName(lang === "en" ? "Equipment Citation Template" : "仪器设备引用模板")
      .setDesc("Placeholders: {name}, {model}, {manufacturer}, {city}, {country}")
      .addText((txt) =>
        txt.setValue(s.citation.equipmentTemplate).onChange(async (v) => {
          s.citation.equipmentTemplate = v;
          await this.plugin.saveSettings();
        })
      );

    // 4. Alerts & Inline Trigger
    containerEl.createEl("h3", {
      text: lang === "en" ? "Alerts, IDs & Editor Trigger" : "预警阈值、编号前缀与行内快捷触发",
    });

    new Setting(containerEl)
      .setName(lang === "en" ? "Expiry Warning Threshold (Days)" : "试剂/样本临期预警提前天数")
      .addText((txt) =>
        txt.setValue(String(s.expiryWarningDays)).onChange(async (v) => {
          const n = parseInt(v, 10);
          if (!Number.isNaN(n) && n >= 0) {
            s.expiryWarningDays = n;
            await this.plugin.saveSettings();
          }
        })
      );

    new Setting(containerEl)
      .setName(lang === "en" ? "Enable @ Inline Trigger in Experiments" : "开启实验记录行内快捷触发符（如输入 @ 联想插入）")
      .addToggle((tg) =>
        tg.setValue(s.enableInlineTrigger).onChange(async (v) => {
          s.enableInlineTrigger = v;
          await this.plugin.saveSettings();
        })
      )
      .addText((txt) =>
        txt
          .setValue(s.inlineTriggerChar)
          .setPlaceholder("@")
          .onChange(async (v) => {
            s.inlineTriggerChar = v.trim() || "@";
            await this.plugin.saveSettings();
          })
      );

    // 5. Custom Extension Fields
    containerEl.createEl("h3", {
      text: lang === "en" ? "Custom Extension Fields" : "自定义扩展 YAML 字段（按需扩展学科属性）",
    });

    for (let idx = 0; idx < s.customFields.length; idx++) {
      const cf = s.customFields[idx];
      new Setting(containerEl)
        .setName(`${cf.key} (${cf.labelZh} / ${cf.labelEn})`)
        .setDesc(`Modules: ${cf.modules.join(", ")}`)
        .addButton((btn) =>
          btn.setButtonText(lang === "en" ? "Remove" : "删除").onClick(async () => {
            s.customFields.splice(idx, 1);
            await this.plugin.saveSettings();
            this.display();
          })
        );
    }

    let newKey = "";
    let newLabel = "";
    let newMod: "reagent" | "sample" | "equipment" = "reagent";
    new Setting(containerEl)
      .setName(lang === "en" ? "Add Custom Field" : "新增自定义属性")
      .addText((txt) =>
        txt.setPlaceholder("YAML key (e.g., mw_kda)").onChange((v) => (newKey = v.trim()))
      )
      .addText((txt) =>
        txt.setPlaceholder(lang === "en" ? "Display Label" : "显示名称（如：预测分子量 kDa）").onChange((v) => (newLabel = v.trim()))
      )
      .addDropdown((dd) =>
        dd
          .addOption("reagent", lang === "en" ? "Reagent/Antibody" : "试剂/抗体")
          .addOption("sample", lang === "en" ? "Sample" : "样本")
          .addOption("equipment", lang === "en" ? "Equipment" : "设备")
          .setValue(newMod)
          .onChange((v) => (newMod = v as typeof newMod))
      )
      .addButton((btn) =>
        btn.setButtonText("+").onClick(async () => {
          if (!newKey) return;
          const cleanKey = newKey.replace(/[^a-zA-Z0-9_]/g, "_");
          s.customFields.push({
            key: cleanKey,
            labelZh: newLabel || cleanKey,
            labelEn: newLabel || cleanKey,
            modules: [newMod],
          });
          await this.plugin.saveSettings();
          this.display();
        })
      );
  }
}
