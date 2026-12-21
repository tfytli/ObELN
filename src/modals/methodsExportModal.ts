import { App, Modal, Notice, TFile } from "obsidian";
import type ObElnPlugin from "../main";
import { ExperimentItem, ProjectItem } from "../types";
import { compileMethodsBundle } from "../core/citation";
import { extractUsedDilutionsFromExperimentBody } from "../core/markdownSync";
import { t } from "../i18n";

type ExportTab = "list" | "en" | "zh" | "krt_md" | "krt_tsv";

export class MethodsExportModal extends Modal {
  private plugin: ObElnPlugin;
  private project?: ProjectItem;
  private singleExperiment?: ExperimentItem;

  constructor(
    app: App,
    plugin: ObElnPlugin,
    opts?: { project?: ProjectItem; singleExperiment?: ExperimentItem }
  ) {
    super(app);
    this.plugin = plugin;
    this.project = opts?.project;
    this.singleExperiment = opts?.singleExperiment;
  }

  async onOpen(): Promise<void> {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal", "obeln-modal-wide");

    const candidateExps: ExperimentItem[] = this.singleExperiment
      ? [this.singleExperiment]
      : this.project
      ? this.plugin.indexer.getExperimentsForProject(this.project)
      : this.plugin.indexer.getExperiments();

    const selectedPaths = new Set<string>();
    for (const exp of candidateExps) {
      if (this.singleExperiment) {
        selectedPaths.add(exp.filePath);
      } else if (exp.status === "completed" && exp.outcome !== "unexpected") {
        selectedPaths.add(exp.filePath);
      }
    }
    if (selectedPaths.size === 0) {
      for (const exp of candidateExps) selectedPaths.add(exp.filePath);
    }

    // Pre-read dilution maps from candidate experiment markdown tables
    const dilutionMaps = new Map<string, Map<string, string>>();
    for (const exp of candidateExps) {
      const f = this.app.vault.getAbstractFileByPath(exp.filePath);
      if (f instanceof TFile) {
        const body = await this.app.vault.read(f);
        dilutionMaps.set(exp.filePath, extractUsedDilutionsFromExperimentBody(body));
      }
    }

    let activeTab: ExportTab = "list";

    contentEl.createEl("h2", {
      text:
        lang === "en"
          ? "Export Paper Citations & Materials and Methods"
          : "导出论文材料与设备引用清单 (Materials & Methods)",
    });

    if (!this.singleExperiment && candidateExps.length > 0) {
      const expBox = contentEl.createDiv({ cls: "obeln-exp-selector-box" });
      const headerRow = expBox.createDiv({ cls: "obeln-exp-selector-header" });
      headerRow.createSpan({
        text:
          lang === "en"
            ? "Select valid experiments included in your manuscript (auto-deduplicates reagents, antibodies & equipment):"
            : "勾选正式纳入论文的有效实验（自动去重汇总用到的全部抗体、通用试剂与仪器设备，剔除失败废实验）：",
      });
      const btnGroup = headerRow.createDiv({ cls: "obeln-inline-btns" });
      const selAllBtn = btnGroup.createEl("button", {
        cls: "obeln-mini-btn",
        text: lang === "en" ? "Select All" : "全选",
      });
      const selCompletedBtn = btnGroup.createEl("button", {
        cls: "obeln-mini-btn",
        text: lang === "en" ? "Completed Only" : "仅已完成/符合预期",
      });

      const checkList = expBox.createDiv({ cls: "obeln-exp-checklist" });
      const renderChecklist = () => {
        checkList.empty();
        for (const exp of candidateExps) {
          const row = checkList.createEl("label", { cls: "obeln-exp-check-item" });
          const cb = row.createEl("input", { type: "checkbox" });
          cb.checked = selectedPaths.has(exp.filePath);
          cb.onchange = () => {
            if (cb.checked) selectedPaths.add(exp.filePath);
            else selectedPaths.delete(exp.filePath);
            renderOutput();
          };
          row.createSpan({
            text: `${exp.date} · ${exp.id ? exp.id + " " : ""}${exp.title} [${t(
              lang,
              exp.status === "completed"
                ? "statusCompleted"
                : exp.status === "analyzing"
                ? "statusAnalyzing"
                : exp.status === "in_progress"
                ? "statusInProgress"
                : "statusPlanned"
            )}]`,
          });
        }
      };

      selAllBtn.onclick = () => {
        for (const e of candidateExps) selectedPaths.add(e.filePath);
        renderChecklist();
        renderOutput();
      };
      selCompletedBtn.onclick = () => {
        selectedPaths.clear();
        for (const e of candidateExps) {
          if (e.status === "completed" && e.outcome !== "unexpected") {
            selectedPaths.add(e.filePath);
          }
        }
        renderChecklist();
        renderOutput();
      };
      renderChecklist();
    }

    const tabBar = contentEl.createDiv({ cls: "obeln-pill-switch" });
    const tabs: Array<{ id: ExportTab; labelZh: string; labelEn: string }> = [
      { id: "list", labelZh: "📋 括号引用速查清单", labelEn: "📋 Citation List" },
      { id: "en", labelZh: "📝 英文 SCI Methods 段落", labelEn: "📝 English Methods Prose" },
      { id: "zh", labelZh: "📝 中文材料与方法段落", labelEn: "📝 Chinese Methods Prose" },
      { id: "krt_tsv", labelZh: "📊 Word/Excel 投稿三线表 (TSV)", labelEn: "📊 Word/Excel Key Resources (TSV)" },
      { id: "krt_md", labelZh: "📊 Key Resources (Markdown)", labelEn: "📊 Key Resources (Markdown)" },
    ];

    const summaryBar = contentEl.createDiv({ cls: "obeln-export-summary" });
    const outputArea = contentEl.createEl("textarea", { cls: "obeln-export-textarea" });
    outputArea.rows = 12;

    const getOutputText = () => {
      const chosenExps = candidateExps.filter((e) => selectedPaths.has(e.filePath));
      const compiled = compileMethodsBundle({
        experiments: chosenExps,
        experimentDilutions: dilutionMaps,
        allReagents: this.plugin.indexer.getReagents(),
        allEquipment: this.plugin.indexer.getEquipment(),
        settings: this.plugin.settings.citation,
        lang,
      });

      summaryBar.setText(
        lang === "en"
          ? `Deduplicated Summary: ${compiled.antibodies.length} Antibodies · ${compiled.generalReagents.length} General Reagents · ${compiled.equipments.length} Instruments (from ${chosenExps.length} experiments)`
          : `自动去重统计：共提取 ${compiled.antibodies.length} 种抗体 · ${compiled.generalReagents.length} 种通用试剂 · ${compiled.equipments.length} 台仪器设备（源自 ${chosenExps.length} 条实验记录）`
      );

      switch (activeTab) {
        case "list":
          return compiled.bracketListText;
        case "en":
          return compiled.proseEn;
        case "zh":
          return compiled.proseZh;
        case "krt_md":
          return compiled.keyResourcesMarkdown;
        case "krt_tsv":
          return compiled.keyResourcesTsv;
      }
    };

    const renderTabs = () => {
      tabBar.empty();
      for (const tab of tabs) {
        const b = tabBar.createEl("button", {
          cls: `obeln-pill-btn ${activeTab === tab.id ? "is-active" : ""}`,
          text: lang === "en" ? tab.labelEn : tab.labelZh,
        });
        b.onclick = () => {
          activeTab = tab.id;
          renderTabs();
          renderOutput();
        };
      }
    };

    const renderOutput = () => {
      outputArea.value =
        getOutputText() ||
        (lang === "en"
          ? "No linked reagents, antibodies, or equipment found in the selected experiments."
          : "所选实验记录中暂未关联任何试剂、抗体或仪器设备。");
    };

    renderTabs();
    renderOutput();

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    footer.createEl("button", { text: lang === "en" ? "Close" : "关闭" }).onclick = () =>
      this.close();
    const copyBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Copy to Clipboard" : "一键复制到剪贴板",
    });
    copyBtn.onclick = async () => {
      await navigator.clipboard.writeText(outputArea.value);
      new Notice(
        lang === "en"
          ? "Copied to clipboard! Ready to paste into Word / LaTeX / Excel."
          : "已复制到剪贴板！可直接粘贴进论文 Word / Excel / LaTeX。"
      );
    };
  }
}
