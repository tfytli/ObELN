import { ItemView, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type ObElnPlugin from "../main";
import { EquipmentStatus, ExperimentItem, ProjectStatus, StockStatus } from "../types";
import { t } from "../i18n";
import {
  CreateEquipmentModal,
  CreateExperimentModal,
  CreateProjectModal,
  CreateProtocolModal,
  CreateReagentModal,
  CreateSampleModal,
  InitVaultModal,
} from "../modals/createModals";
import { MethodsExportModal } from "../modals/methodsExportModal";
import { formatEquipmentCitation, formatReagentCitation } from "../core/citation";
import { getSciCrunchUrl } from "../core/vendors";
import { extractProjectProgress, updateProjectProgressSection } from "../core/markdownSync";
import { splitHighlightSegments } from "../core/search";

export const OBELN_DASHBOARD_VIEW_TYPE = "obeln-dashboard-view";

export interface DashboardUIState {
  expProjectFilter: string;
  expSearchQuery: string;
  reagentSubtypeFilter: "all" | "antibody" | "general";
  antibodyAppFilter: string;
  reagentSearchQuery: string;
  sampleSearchQuery: string;
  equipmentSearchQuery: string;
  protocolSearchQuery: string;
}

export function createDefaultDashboardState(): DashboardUIState {
  return {
    expProjectFilter: "",
    expSearchQuery: "",
    reagentSubtypeFilter: "all",
    antibodyAppFilter: "",
    reagentSearchQuery: "",
    sampleSearchQuery: "",
    equipmentSearchQuery: "",
    protocolSearchQuery: "",
  };
}

export function renderObElnDashboard(
  container: HTMLElement,
  plugin: ObElnPlugin,
  state: DashboardUIState
): void {
  const lang = plugin.settings.language;
  container.empty();
  container.addClass("obeln-dashboard-root");

  const projects = plugin.indexer.getProjects();
  const experiments = plugin.indexer.getExperiments(); // Already sorted reverse chronologically & by numeric ID desc
  const reagents = plugin.indexer.getReagents();
  const samples = plugin.indexer.getSamples();
  const equipment = plugin.indexer.getEquipment();
  const protocols = plugin.indexer.getProtocols();
  const alerts = plugin.indexer.getAlerts();

  const openPath = (pathOrTarget: string, split = false) => {
    const clean = pathOrTarget.replace(/^\[\[|\]\]$/g, "");
    const f =
      plugin.app.vault.getAbstractFileByPath(clean) ??
      plugin.app.metadataCache.getFirstLinkpathDest(clean, "");
    if (f instanceof TFile) {
      const leaf = split
        ? plugin.app.workspace.getLeaf("split")
        : plugin.app.workspace.getLeaf(false);
      void leaf.openFile(f);
    }
  };

  const stockLabel = (status: StockStatus): string => {
    if (status === "sufficient") return t(lang, "stockSufficient");
    if (status === "low") return t(lang, "stockLow");
    return t(lang, "stockEmpty");
  };

  const eqpStatusLabel = (status: EquipmentStatus): string => {
    if (status === "normal") return t(lang, "eqpNormal");
    if (status === "maintenance") return t(lang, "eqpMaintenance");
    return t(lang, "eqpOffline");
  };

  const projectStatusLabel = (status: ProjectStatus): string => {
    if (status === "active") return t(lang, "projectActive");
    if (status === "paused") return t(lang, "projectPaused");
    if (status === "completed") return t(lang, "projectCompleted");
    return t(lang, "projectArchived");
  };

  const getLocalToday = (): string => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  // =========================================================================
  // 1. Header & Quick Actions
  // =========================================================================
  const header = container.createDiv({ cls: "obeln-dash-header" });
  const titleBlock = header.createDiv({ cls: "obeln-dash-title-block" });
  titleBlock.createEl("h2", { text: `🧪 ${t(lang, "dashboardTitle")}` });

  const actionRow = header.createDiv({ cls: "obeln-dash-actions" });
  actionRow.createEl("button", {
    cls: "obeln-btn obeln-btn-primary",
    text: `+ ${t(lang, "newExperiment")}`,
  }).onclick = () => new CreateExperimentModal(plugin.app, plugin).open();

  actionRow.createEl("button", {
    cls: "obeln-btn",
    text: `+ ${t(lang, "newProject")}`,
  }).onclick = () => new CreateProjectModal(plugin.app, plugin).open();

  actionRow.createEl("button", {
    cls: "obeln-btn",
    text: `+ ${t(lang, "newReagent")}`,
  }).onclick = () => new CreateReagentModal(plugin.app, plugin).open();

  actionRow.createEl("button", {
    cls: "obeln-btn",
    text: `+ ${t(lang, "newSample")}`,
  }).onclick = () => new CreateSampleModal(plugin.app, plugin).open();

  actionRow.createEl("button", {
    cls: "obeln-btn",
    text: `+ ${t(lang, "newEquipment")}`,
  }).onclick = () => new CreateEquipmentModal(plugin.app, plugin).open();

  actionRow.createEl("button", {
    cls: "obeln-btn",
    text: `+ ${t(lang, "newProtocol")}`,
  }).onclick = () => new CreateProtocolModal(plugin.app, plugin).open();

  actionRow.createEl("button", {
    cls: "obeln-btn",
    text: `📄 ${t(lang, "exportMethods")}`,
  }).onclick = () => new MethodsExportModal(plugin.app, plugin).open();

  const langBtn = actionRow.createEl("button", {
    cls: "obeln-btn",
    text: lang === "en" ? "🌐 中文" : "🌐 EN",
  });
  langBtn.onclick = async () => {
    plugin.settings.language = lang === "en" ? "zh" : "en";
    await plugin.saveSettings();
    renderObElnDashboard(container, plugin, state);
    plugin.contextBar.refreshAllMarkdownViews();
  };

  if (
    projects.length === 0 &&
    experiments.length === 0 &&
    reagents.length === 0 &&
    equipment.length === 0
  ) {
    const welcome = container.createDiv({ cls: "obeln-welcome-card" });
    welcome.createEl("h3", {
      text:
        lang === "en"
          ? "Welcome to ObELN! Your laboratory notebook is currently empty."
          : "欢迎使用 ObELN！当前笔记库尚未初始化实验目录。",
    });
    const initBtn = welcome.createEl("button", {
      cls: "mod-cta",
      text: t(lang, "initVault"),
    });
    initBtn.onclick = () => new InitVaultModal(plugin.app, plugin).open();
  }

  // =========================================================================
  // 2. Alerts Panel (only displayed when active alerts exist)
  // =========================================================================
  if (alerts.length > 0) {
    const alertBox = container.createDiv({ cls: "obeln-alerts-panel" });
    alertBox.createDiv({
      cls: "obeln-panel-subtitle",
      text: `⚠️ ${t(lang, "alertsTitle")} (${alerts.length})`,
    });
    const alertChips = alertBox.createDiv({ cls: "obeln-alert-chips" });
    for (const al of alerts) {
      const chip = alertChips.createEl("button", {
        cls: `obeln-alert-chip is-${al.severity}`,
        text: `${al.item.title} · ${al.detail}`,
      });
      chip.onclick = () => openPath(al.item.filePath);
    }
  }

  // =========================================================================
  // 3. Module Quick-Jump Bar
  // =========================================================================
  const quickNav = container.createDiv({ cls: "obeln-module-nav" });
  const sectionRefs: Record<string, HTMLElement> = {};

  const navItems: Array<{ key: string; icon: string; label: string; count: number }> = [
    { key: "projects", icon: "📁", label: t(lang, "tabProjects"), count: projects.length },
    { key: "experiments", icon: "🧪", label: t(lang, "tabKanban"), count: experiments.length },
    { key: "reagents", icon: "🧬", label: t(lang, "tabReagents"), count: reagents.length },
    { key: "samples", icon: "🧫", label: t(lang, "tabSamples"), count: samples.length },
    { key: "equipment", icon: "⚙️", label: t(lang, "tabEquipment"), count: equipment.length },
    { key: "protocols", icon: "📋", label: t(lang, "tabProtocols"), count: protocols.length },
  ];

  for (const nav of navItems) {
    const pill = quickNav.createEl("button", {
      cls: "obeln-module-nav-pill",
    });
    pill.createSpan({ text: `${nav.icon} ${nav.label}` });
    pill.createSpan({ cls: "obeln-count-pill", text: String(nav.count) });
    pill.onclick = () => {
      const target = sectionRefs[nav.key];
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
  }

  // Helper to create a consistent modular section container
  const createModuleSection = (
    key: string,
    icon: string,
    title: string,
    count: number
  ): { section: HTMLElement; controls: HTMLElement; countPill: HTMLElement; body: HTMLElement } => {
    const section = container.createDiv({ cls: `obeln-module-section obeln-module-${key}` });
    sectionRefs[key] = section;
    const secHeader = section.createDiv({ cls: "obeln-module-header" });
    const titleWrap = secHeader.createDiv({ cls: "obeln-module-title-wrap" });
    titleWrap.createEl("h3", { cls: "obeln-module-title", text: `${icon} ${title}` });
    const countPill = titleWrap.createSpan({ cls: "obeln-count-pill", text: String(count) });
    const controls = secHeader.createDiv({ cls: "obeln-module-controls" });
    const body = section.createDiv({ cls: "obeln-module-body" });
    return { section, controls, countPill, body };
  };

  // =========================================================================
  // MODULE 1: Projects (课题维度看板 — 分课题数量展示、归属实验记录 + 课题进展文字区)
  // =========================================================================
  {
    const { controls, body } = createModuleSection(
      "projects",
      "📁",
      t(lang, "tabProjects"),
      projects.length
    );

    controls.createEl("button", {
      cls: "obeln-mini-btn",
      text: `+ ${t(lang, "newProject")}`,
    }).onclick = () => new CreateProjectModal(plugin.app, plugin).open();

    if (projects.length === 0) {
      body.createDiv({ cls: "obeln-empty-hint", text: t(lang, "noMatchingRecords") });
    } else {
      const countCls =
        projects.length === 1
          ? "is-count-1"
          : projects.length === 2
          ? "is-count-2"
          : "is-count-multi";
      const board = body.createDiv({ cls: `obeln-project-board ${countCls}` });

      for (const proj of projects) {
        const pExps = plugin.indexer.getExperimentsForProject(proj);
        const done = pExps.filter((e) => e.status === "completed").length;
        const pct = pExps.length > 0 ? Math.round((done / pExps.length) * 100) : 0;

        const col = board.createDiv({ cls: "obeln-project-column" });

        // --- Column Header: Project Info & Actions ---
        const colHeader = col.createDiv({ cls: "obeln-project-col-header" });
        const top = colHeader.createDiv({ cls: "obeln-project-card-top" });
        const topLeft = top.createDiv({ cls: "obeln-project-title-group" });
        if (proj.id) topLeft.createSpan({ cls: "obeln-id-tag", text: proj.id });
        const titleLink = topLeft.createEl("a", {
          cls: "obeln-card-title-link",
          text: proj.title,
        });
        titleLink.onclick = () => openPath(proj.filePath);

        top.createSpan({
          cls: `obeln-project-status-badge is-${proj.status}`,
          text: projectStatusLabel(proj.status),
        });

        if (proj.description) {
          colHeader.createDiv({ cls: "obeln-project-desc", text: proj.description });
        }

        const progBar = colHeader.createDiv({ cls: "obeln-progress-bar" });
        const fill = progBar.createDiv({ cls: "obeln-progress-fill" });
        fill.style.width = `${pct}%`;

        const stageSuffix = proj.stages.length
          ? lang === "en"
            ? ` · Stages: ${proj.stages.join(" / ")}`
            : ` · 阶段：${proj.stages.join(" / ")}`
          : "";

        colHeader.createDiv({
          cls: "obeln-project-meta",
          text:
            lang === "en"
              ? `${pExps.length} Experiments · ${done} Completed (${pct}%)${stageSuffix}`
              : `实验记录：共 ${pExps.length} 条（已完成 ${done} 条 · ${pct}%）${stageSuffix}`,
        });

        const headerActions = colHeader.createDiv({ cls: "obeln-project-card-actions" });
        headerActions.createEl("button", {
          cls: "obeln-mini-btn",
          text: lang === "en" ? "+ Experiment" : "+ 新建实验",
        }).onclick = () =>
          new CreateExperimentModal(plugin.app, plugin, {
            defaultProjectBasename: proj.basename,
          }).open();

        headerActions.createEl("button", {
          cls: "obeln-mini-btn",
          text: `📄 ${t(lang, "exportMethods")}`,
        }).onclick = () =>
          new MethodsExportModal(plugin.app, plugin, { project: proj }).open();

        // --- Column Body: Belonging Experiments + Editable Progress Notes ---
        const colBody = col.createDiv({ cls: "obeln-project-col-body" });

        // Pane A: Belonging Experiment Records (reverse sorted, scrollable)
        const expPane = colBody.createDiv({ cls: "obeln-project-exp-pane" });
        const expPaneHead = expPane.createDiv({ cls: "obeln-project-subhead" });
        const expPaneTitle = expPaneHead.createDiv({ cls: "obeln-project-subhead-left" });
        expPaneTitle.createSpan({ text: `🧪 ${t(lang, "projectExperimentsHeading")}` });
        expPaneTitle.createSpan({ cls: "obeln-count-pill", text: String(pExps.length) });

        if (pExps.length === 0) {
          expPane.createDiv({
            cls: "obeln-project-exp-empty",
            text: t(lang, "projectNoExperiments"),
          });
        } else {
          const expList = expPane.createDiv({ cls: "obeln-project-exp-list" });
          for (const exp of pExps) {
            const row = expList.createDiv({ cls: "obeln-project-exp-item" });
            row.onclick = () => openPath(exp.filePath);

            const rowTop = row.createDiv({ cls: "obeln-project-exp-top" });
            const leftMeta = rowTop.createDiv({ cls: "obeln-project-exp-meta-left" });
            if (exp.id) leftMeta.createSpan({ cls: "obeln-id-tag", text: exp.id });
            if (exp.date) leftMeta.createSpan({ cls: "obeln-project-exp-date", text: exp.date });
            if (exp.locked) leftMeta.createSpan({ text: "🔒" });

            if (exp.stage) {
              rowTop.createSpan({ cls: "obeln-stage-pill", text: exp.stage });
            }

            row.createDiv({ cls: "obeln-project-exp-title", text: exp.title });

            const counts = [
              exp.equipments.length ? `⚙️${exp.equipments.length}` : "",
              exp.protocols.length ? `📋${exp.protocols.length}` : "",
              exp.reagents.length ? `🧪${exp.reagents.length}` : "",
              exp.samples.length + exp.outputSamples.length
                ? `🧫${exp.samples.length + exp.outputSamples.length}`
                : "",
            ]
              .filter(Boolean)
              .join("  ");
            if (counts) {
              row.createDiv({ cls: "obeln-project-exp-counts", text: counts });
            }
          }
        }

        // Pane B: Editable Project Progress Notes (synced to project .md ## 课题进展)
        const progPane = colBody.createDiv({ cls: "obeln-project-progress-pane" });
        const progHead = progPane.createDiv({ cls: "obeln-project-subhead" });
        const progHeadLeft = progHead.createDiv({ cls: "obeln-project-subhead-left" });
        progHeadLeft.createSpan({ text: `📝 ${t(lang, "projectProgressHeading")}` });

        const progHeadRight = progHead.createDiv({ cls: "obeln-project-progress-tools" });
        const statusEl = progHeadRight.createSpan({
          cls: "obeln-progress-status is-saved",
          text: t(lang, "projectProgressSaved"),
        });

        const addDateBtn = progHeadRight.createEl("button", {
          cls: "obeln-mini-btn",
          text: t(lang, "projectProgressInsertDate"),
        });

        const saveBtn = progHeadRight.createEl("button", {
          cls: "obeln-mini-btn",
          text: t(lang, "projectProgressSave"),
        });

        const textarea = progPane.createEl("textarea", {
          cls: "obeln-progress-textarea",
          attr: {
            placeholder: t(lang, "projectProgressPlaceholder"),
            rows: projects.length === 1 ? "8" : "5",
          },
        });
        textarea.dataset.projectPath = proj.filePath;

        let lastSavedValue = "";
        let isDirty = false;
        let isSaving = false;

        const setStatus = (mode: "saved" | "unsaved" | "saving") => {
          statusEl.removeClass("is-saved", "is-unsaved", "is-saving");
          statusEl.addClass(`is-${mode}`);
          if (mode === "saved") statusEl.setText(t(lang, "projectProgressSaved"));
          else if (mode === "unsaved") statusEl.setText(t(lang, "projectProgressUnsaved"));
          else statusEl.setText(t(lang, "projectProgressSaving"));
        };

        const projFile = plugin.app.vault.getAbstractFileByPath(proj.filePath);
        if (projFile instanceof TFile) {
          void plugin.app.vault.cachedRead(projFile).then((content) => {
            if (!textarea.isConnected || isDirty) return;
            const extracted = extractProjectProgress(content);
            textarea.value = extracted;
            lastSavedValue = extracted;
            setStatus("saved");
          });
        }

        const saveProgress = async () => {
          if (isSaving) return;
          const file = plugin.app.vault.getAbstractFileByPath(proj.filePath);
          if (!(file instanceof TFile)) return;
          const currentVal = textarea.value.replace(/\r\n/g, "\n").replace(/\s+$/, "");
          if (currentVal === lastSavedValue.replace(/\r\n/g, "\n").replace(/\s+$/, "")) {
            isDirty = false;
            setStatus("saved");
            return;
          }

          isSaving = true;
          setStatus("saving");
          try {
            const raw = await plugin.app.vault.read(file);
            const updated = updateProjectProgressSection(raw, currentVal, lang);
            plugin.markProgressNoteSaved(file.path, currentVal, textarea);
            await plugin.app.vault.modify(file, updated);
            lastSavedValue = currentVal;
            isDirty = false;
            setStatus("saved");
          } catch (err) {
            console.error("[ObELN] Failed to save project progress:", err);
            new Notice(
              lang === "en"
                ? "Failed to save project progress."
                : "保存课题进展失败，请重试。"
            );
            setStatus("unsaved");
          } finally {
            isSaving = false;
          }
        };

        textarea.oninput = () => {
          const changed =
            textarea.value.replace(/\r\n/g, "\n").replace(/\s+$/, "") !==
            lastSavedValue.replace(/\r\n/g, "\n").replace(/\s+$/, "");
          isDirty = changed;
          setStatus(changed ? "unsaved" : "saved");
        };

        textarea.onblur = () => {
          if (isDirty) {
            void saveProgress();
          }
        };

        textarea.onkeydown = (ev) => {
          if ((ev.metaKey || ev.ctrlKey) && (ev.key === "Enter" || ev.key.toLowerCase() === "s")) {
            ev.preventDefault();
            void saveProgress();
          }
        };

        addDateBtn.onclick = () => {
          const todayPrefix = `- ${getLocalToday()}: `;
          const trimmed = textarea.value.replace(/\s+$/, "");
          textarea.value = trimmed ? `${trimmed}\n${todayPrefix}` : todayPrefix;
          isDirty = true;
          setStatus("unsaved");
          textarea.focus();
          textarea.selectionStart = textarea.value.length;
          textarea.selectionEnd = textarea.value.length;
        };

        saveBtn.onclick = () => {
          void saveProgress();
        };
      }
    }
  }

  // =========================================================================
  // MODULE 2: Experiments (实验记录 — 2部分: 数据总览 + 倒序可滑动详情卡片)
  // =========================================================================
  {
    const { controls, countPill, body } = createModuleSection(
      "experiments",
      "🧪",
      t(lang, "tabKanban"),
      experiments.length
    );

    const projSel = controls.createEl("select", { cls: "dropdown" });
    projSel.createEl("option", { value: "", text: t(lang, "filterAllProjects") });
    for (const p of projects) {
      projSel.createEl("option", { value: p.basename, text: p.title });
    }
    projSel.value = state.expProjectFilter;

    const expSearchBox = controls.createDiv({ cls: "obeln-search-box" });
    const expSearch = expSearchBox.createEl("input", {
      type: "text",
      cls: "obeln-search-input obeln-exp-search-input",
      placeholder: t(lang, "expSearchPlaceholder"),
    });
    expSearch.value = state.expSearchQuery;

    const expClearBtn = expSearchBox.createEl("button", {
      cls: "obeln-search-clear-btn",
      text: "×",
      attr: {
        type: "button",
        "aria-label": lang === "en" ? "Clear search" : "清空搜索",
      },
    });
    expClearBtn.style.display = state.expSearchQuery ? "inline-flex" : "none";

    controls.createEl("button", {
      cls: "obeln-mini-btn",
      text: `+ ${t(lang, "newExperiment")}`,
    }).onclick = () => new CreateExperimentModal(plugin.app, plugin).open();

    const appendHighlightedText = (el: HTMLElement, text: string, query: string): void => {
      if (!query.trim()) {
        el.setText(text);
        return;
      }
      for (const seg of splitHighlightSegments(text, query)) {
        if (seg.match) {
          el.createEl("mark", { cls: "obeln-search-mark", text: seg.text });
        } else {
          el.appendText(seg.text);
        }
      }
    };

    const renderExperimentCard = (
      parent: HTMLElement,
      exp: ExperimentItem,
      snippet: string,
      query: string
    ): void => {
      const card = parent.createDiv({ cls: "obeln-exp-card" });
      card.onclick = () => openPath(exp.filePath);

      const topRow = card.createDiv({ cls: "obeln-exp-card-top" });
      topRow.createSpan({ cls: "obeln-exp-card-date", text: exp.date || "—" });
      const topRight = topRow.createDiv({ cls: "obeln-exp-card-badges" });
      if (exp.locked) topRight.createSpan({ text: "🔒" });
      if (exp.id) topRight.createSpan({ cls: "obeln-id-tag", text: exp.id });

      const titleEl = card.createDiv({ cls: "obeln-exp-card-title" });
      appendHighlightedText(titleEl, exp.title, query);

      if (exp.project) {
        card.createDiv({
          cls: "obeln-exp-card-proj",
          text: `📁 ${exp.project}${exp.stage ? " · " + exp.stage : ""}`,
        });
      }

      if (snippet) {
        const snippetEl = card.createDiv({ cls: "obeln-search-snippet" });
        appendHighlightedText(snippetEl, snippet, query);
      }

      const counts = [
        exp.equipments.length ? `⚙️${exp.equipments.length}` : "",
        exp.protocols.length ? `📋${exp.protocols.length}` : "",
        exp.reagents.length ? `🧪${exp.reagents.length}` : "",
        exp.samples.length + exp.outputSamples.length
          ? `🧫${exp.samples.length + exp.outputSamples.length}`
          : "",
      ]
        .filter(Boolean)
        .join("  ");

      if (counts) {
        card.createDiv({ cls: "obeln-exp-card-foot", text: counts });
      }
    };

    let expRenderSeq = 0;

    const renderExperimentsBody = async () => {
      const seq = ++expRenderSeq;
      const query = state.expSearchQuery;
      expClearBtn.style.display = query ? "inline-flex" : "none";

      const projectFiltered = experiments.filter((e) => {
        if (state.expProjectFilter) {
          const matchedProj = projects.find((p) => p.basename === state.expProjectFilter);
          const matchKeys = matchedProj
            ? [matchedProj.basename, matchedProj.title, matchedProj.id]
            : [state.expProjectFilter];
          if (!matchKeys.includes(e.project)) return false;
        }
        return true;
      });

      const hits = await plugin.indexer.searchExperiments(projectFiltered, query);
      if (seq !== expRenderSeq || !body.isConnected) return;

      body.empty();
      const filteredExps = hits.map((h) => h.exp);

      countPill.setText(
        filteredExps.length === experiments.length
          ? String(experiments.length)
          : `${filteredExps.length}/${experiments.length}`
      );

      // --- Part 1: Experiment Data / Metrics ---
      const dataPart = body.createDiv({ cls: "obeln-exp-subblock" });
      dataPart.createDiv({
        cls: "obeln-subblock-title",
        text: `📊 ${t(lang, "expDataHeading")}`,
      });

      const currentMonth = new Date().toISOString().slice(0, 7);
      const thisMonthCount = filteredExps.filter((e) =>
        (e.date || "").startsWith(currentMonth)
      ).length;
      const latestDate = filteredExps.find((e) => e.date)?.date || "—";
      const linkedProjects = new Set(filteredExps.map((e) => e.project).filter(Boolean));
      const linkedStages = new Set(filteredExps.map((e) => e.stage).filter(Boolean));
      const totalOutputs = filteredExps.reduce((sum, e) => sum + e.outputSamples.length, 0);
      const lockedCount = filteredExps.filter((e) => e.locked).length;

      const totalEqpRefs = filteredExps.reduce((sum, e) => sum + e.equipments.length, 0);
      const totalProtoRefs = filteredExps.reduce((sum, e) => sum + e.protocols.length, 0);
      const totalRgtRefs = filteredExps.reduce((sum, e) => sum + e.reagents.length, 0);
      const totalSmpRefs = filteredExps.reduce(
        (sum, e) => sum + e.samples.length + e.outputSamples.length,
        0
      );

      const statsGrid = dataPart.createDiv({ cls: "obeln-exp-stats-grid" });
      const addMetricCard = (label: string, value: string, subtext: string) => {
        const c = statsGrid.createDiv({ cls: "obeln-exp-stat-card" });
        c.createDiv({ cls: "obeln-exp-stat-label", text: label });
        c.createDiv({ cls: "obeln-exp-stat-value", text: value });
        c.createDiv({ cls: "obeln-exp-stat-sub", text: subtext });
      };

      addMetricCard(
        t(lang, "expStatTotal"),
        String(filteredExps.length),
        filteredExps.length !== experiments.length
          ? lang === "en"
            ? `Filtered from ${experiments.length} total`
            : `全部共 ${experiments.length} 条记录`
          : lang === "en"
          ? "Sorted newest first"
          : "按日期与编号倒序"
      );

      addMetricCard(
        t(lang, "expStatThisMonth"),
        String(thisMonthCount),
        lang === "en" ? `Latest: ${latestDate}` : `最新日期：${latestDate}`
      );

      addMetricCard(
        t(lang, "expStatProjects"),
        String(linkedProjects.size),
        lang === "en"
          ? `${linkedStages.size} stage(s) covered`
          : `涵盖 ${linkedStages.size} 个实验阶段`
      );

      addMetricCard(
        t(lang, "expStatOutputs"),
        String(totalOutputs),
        lang === "en" ? `🔒 ${lockedCount} archived` : `🔒 ${lockedCount} 篇已归档锁定`
      );

      dataPart.createDiv({
        cls: "obeln-exp-linkage-strip",
        text:
          lang === "en"
            ? `Linked resources across shown records:  ⚙️ Equipment ${totalEqpRefs}  ·  📋 Protocols ${totalProtoRefs}  ·  🧪 Reagents ${totalRgtRefs}  ·  🧫 Samples ${totalSmpRefs}`
            : `当前记录资源联动统计：⚙️ 设备 ${totalEqpRefs} 次  ·  📋 步骤 ${totalProtoRefs} 次  ·  🧪 试剂 ${totalRgtRefs} 次  ·  🧫 样本 ${totalSmpRefs} 次`,
      });

      // --- Part 2: Scrollable Reverse-Order Experiment Details (图2卡片样式) ---
      const detailPart = body.createDiv({ cls: "obeln-exp-subblock" });
      detailPart.createDiv({
        cls: "obeln-subblock-title",
        text: `🗂️ ${t(lang, "expDetailsHeading")} (${filteredExps.length})`,
      });

      if (hits.length === 0) {
        detailPart.createDiv({ cls: "obeln-empty-hint", text: t(lang, "noMatchingRecords") });
      } else {
        const scrollArea = detailPart.createDiv({ cls: "obeln-exp-scroll-area" });
        const cardGrid = scrollArea.createDiv({ cls: "obeln-exp-card-grid" });
        for (const { exp, snippet } of hits) {
          renderExperimentCard(cardGrid, exp, snippet, query);
        }
      }
    };

    projSel.onchange = () => {
      state.expProjectFilter = projSel.value;
      void renderExperimentsBody();
    };
    expSearch.oninput = () => {
      state.expSearchQuery = expSearch.value;
      void renderExperimentsBody();
    };
    expSearch.onkeydown = (e) => {
      if (e.key === "Escape" && expSearch.value) {
        expSearch.value = "";
        state.expSearchQuery = "";
        void renderExperimentsBody();
      }
    };
    expClearBtn.onclick = () => {
      expSearch.value = "";
      state.expSearchQuery = "";
      void renderExperimentsBody();
      expSearch.focus();
    };

    void renderExperimentsBody();
  }

  // =========================================================================
  // MODULE 3: Reagents & Antibodies (试剂与抗体库 — 图3样式 + 上下滑动条)
  // =========================================================================
  {
    const { controls, countPill, body } = createModuleSection(
      "reagents",
      "🧬",
      t(lang, "tabReagents"),
      reagents.length
    );

    const subSel = controls.createEl("select", { cls: "dropdown" });
    subSel.createEl("option", { value: "all", text: t(lang, "filterAllTypes") });
    subSel.createEl("option", { value: "antibody", text: `🧬 ${t(lang, "subtypeAntibody")}` });
    subSel.createEl("option", { value: "general", text: `🧪 ${t(lang, "subtypeGeneral")}` });
    subSel.value = state.reagentSubtypeFilter;

    const appSel = controls.createEl("select", { cls: "dropdown" });
    appSel.createEl("option", { value: "", text: t(lang, "filterAllApps") });
    for (const ap of ["WB", "FC", "IHC", "IF", "IP", "ChIP", "ELISA"]) {
      appSel.createEl("option", { value: ap, text: ap });
    }
    appSel.value = state.antibodyAppFilter;

    const rgtSearch = controls.createEl("input", {
      type: "text",
      cls: "obeln-search-input",
      placeholder: t(lang, "reagentSearchPlaceholder"),
    });
    rgtSearch.value = state.reagentSearchQuery;

    controls.createEl("button", {
      cls: "obeln-mini-btn",
      text: `+ ${t(lang, "newReagent")}`,
    }).onclick = () => new CreateReagentModal(plugin.app, plugin).open();

    const renderReagentsBody = () => {
      body.empty();
      const q = state.reagentSearchQuery.trim().toLowerCase();

      const filtered = reagents.filter((r) => {
        if (state.reagentSubtypeFilter !== "all" && r.subtype !== state.reagentSubtypeFilter) {
          return false;
        }
        if (
          state.antibodyAppFilter &&
          !r.applications.some((a) => a.toUpperCase() === state.antibodyAppFilter.toUpperCase())
        ) {
          return false;
        }
        if (q) {
          return `${r.title} ${r.id} ${r.vendor} ${r.catNo} ${r.lotNo} ${r.rrid} ${r.hostSpecies} ${r.applications.join(" ")}`
            .toLowerCase()
            .includes(q);
        }
        return true;
      });

      countPill.setText(
        filtered.length === reagents.length
          ? String(reagents.length)
          : `${filtered.length}/${reagents.length}`
      );

      if (filtered.length === 0) {
        body.createDiv({ cls: "obeln-empty-hint", text: t(lang, "noMatchingRecords") });
        return;
      }

      const scrollWrap = body.createDiv({ cls: "obeln-table-scroll-wrap obeln-reagents-scroll" });
      const table = scrollWrap.createEl("table", { cls: "obeln-data-table" });
      const trH = table.createEl("thead").createEl("tr");
      for (const h of lang === "en"
        ? ["Name", "Brand / Location / Cat#", "Antibody Specs & RRID", "Storage & Stock", "Actions"]
        : ["名称", "品牌 / 产地 / 货号", "抗体参数与 RRID", "储存位置与库存", "快捷操作"]) {
        trH.createEl("th", { text: h });
      }
      const tbody = table.createEl("tbody");
      for (const r of filtered) {
        const tr = tbody.createEl("tr");
        const tdName = tr.createEl("td");
        tdName.createSpan({
          cls: `obeln-badge obeln-badge-${r.subtype}`,
          text: r.subtype === "antibody" ? "Ab" : "Rgt",
        });
        const a = tdName.createEl("a", { cls: "obeln-table-link", text: ` ${r.title}` });
        a.onclick = () => openPath(r.filePath);

        tr.createEl("td", {
          text:
            [r.vendor, r.city, r.country, r.catNo ? `CAT. NO. ${r.catNo}` : ""]
              .filter(Boolean)
              .join(", ") || "—",
        });

        const abDetails =
          r.subtype === "antibody"
            ? [
                r.hostSpecies ? `Host: ${r.hostSpecies}` : "",
                r.reactivity.length ? `React: ${r.reactivity.join("/")}` : "",
                r.applications.length ? `Apps: ${r.applications.join(",")}` : "",
                r.recommendedDilution ? `Dil: ${r.recommendedDilution}` : "",
                r.rrid || "",
              ]
                .filter(Boolean)
                .join(" · ")
            : r.spec || r.casNo || "—";
        tr.createEl("td", { text: abDetails });

        tr.createEl("td", {
          text: `${[r.storageTemp, r.location].filter(Boolean).join(" ")} [${stockLabel(
            r.stockStatus
          )}]`,
        });

        const tdAct = tr.createEl("td", { cls: "obeln-table-actions" });
        const copyBtn = tdAct.createEl("button", {
          cls: "obeln-mini-btn",
          text: `📋 ${lang === "en" ? "Cite" : "复制引用"}`,
        });
        copyBtn.onclick = async () => {
          const cite = formatReagentCitation(r, plugin.settings.citation);
          await navigator.clipboard.writeText(cite);
          new Notice(`${t(lang, "copiedCitation")}${cite}`);
        };

        if (r.productUrl) {
          tdAct.createEl("button", {
            cls: "obeln-mini-btn",
            text: "🌐",
            attr: { title: t(lang, "openOnlineManual") },
          }).onclick = () => window.open(r.productUrl, "_blank");
        }
        if (r.datasheetFile) {
          tdAct.createEl("button", {
            cls: "obeln-mini-btn",
            text: "📄",
            attr: { title: t(lang, "openLocalPdf") },
          }).onclick = () => openPath(r.datasheetFile, true);
        }
        if (r.rrid) {
          tdAct.createEl("button", {
            cls: "obeln-mini-btn",
            text: "RRID",
            attr: { title: t(lang, "verifyRrid") },
          }).onclick = () => window.open(getSciCrunchUrl(r.rrid), "_blank");
        }
      }
    };

    subSel.onchange = () => {
      state.reagentSubtypeFilter = subSel.value as DashboardUIState["reagentSubtypeFilter"];
      renderReagentsBody();
    };
    appSel.onchange = () => {
      state.antibodyAppFilter = appSel.value;
      renderReagentsBody();
    };
    rgtSearch.oninput = () => {
      state.reagentSearchQuery = rgtSearch.value;
      renderReagentsBody();
    };

    renderReagentsBody();
  }

  // =========================================================================
  // MODULE 4: Samples & Lineage (样本与谱系库 — 保留当前表格展示方式)
  // =========================================================================
  {
    const { controls, countPill, body } = createModuleSection(
      "samples",
      "🧫",
      t(lang, "tabSamples"),
      samples.length
    );

    const smpSearch = controls.createEl("input", {
      type: "text",
      cls: "obeln-search-input",
      placeholder: t(lang, "sampleSearchPlaceholder"),
    });
    smpSearch.value = state.sampleSearchQuery;

    controls.createEl("button", {
      cls: "obeln-mini-btn",
      text: `+ ${t(lang, "newSample")}`,
    }).onclick = () => new CreateSampleModal(plugin.app, plugin).open();

    const renderSamplesBody = () => {
      body.empty();
      const q = state.sampleSearchQuery.trim().toLowerCase();
      const filtered = samples.filter((s) =>
        !q
          ? true
          : `${s.title} ${s.id} ${s.sampleType} ${s.sourceExperiment} ${s.location}`
              .toLowerCase()
              .includes(q)
      );

      countPill.setText(
        filtered.length === samples.length
          ? String(samples.length)
          : `${filtered.length}/${samples.length}`
      );

      if (filtered.length === 0) {
        body.createDiv({ cls: "obeln-empty-hint", text: t(lang, "noMatchingRecords") });
        return;
      }

      const scrollWrap = body.createDiv({ cls: "obeln-table-scroll-wrap" });
      const table = scrollWrap.createEl("table", { cls: "obeln-data-table" });
      const trH = table.createEl("thead").createEl("tr");
      for (const h of lang === "en"
        ? ["ID & Sample", "Type & Spec", "Lineage (Source / Parent)", "Storage & Status"]
        : ["样本编号与名称", "类型与规格", "溯源谱系（来源实验 / 父样本）", "储存位置与状态"]) {
        trH.createEl("th", { text: h });
      }
      const tbody = table.createEl("tbody");
      for (const s of filtered) {
        const tr = tbody.createEl("tr");
        const tdName = tr.createEl("td");
        const a = tdName.createEl("a", {
          cls: "obeln-table-link",
          text: `${s.id ? s.id + " · " : ""}${s.title}`,
        });
        a.onclick = () => openPath(s.filePath);
        tr.createEl("td", { text: [s.sampleType, s.spec].filter(Boolean).join(" · ") || "—" });
        const lineageParts: string[] = [];
        if (s.sourceExperiment) lineageParts.push(`Exp: ${s.sourceExperiment}`);
        if (s.parentSamples.length > 0) lineageParts.push(`Parent: ${s.parentSamples.join(", ")}`);
        tr.createEl("td", { text: lineageParts.join(" | ") || "—" });
        tr.createEl("td", {
          text: `${[s.storageTemp, s.location].filter(Boolean).join(" ")} [${stockLabel(
            s.stockStatus
          )}]`,
        });
      }
    };

    smpSearch.oninput = () => {
      state.sampleSearchQuery = smpSearch.value;
      renderSamplesBody();
    };

    renderSamplesBody();
  }

  // =========================================================================
  // MODULE 5: Equipment (仪器设备库 — 保留当前表格展示方式)
  // =========================================================================
  {
    const { controls, countPill, body } = createModuleSection(
      "equipment",
      "⚙️",
      t(lang, "tabEquipment"),
      equipment.length
    );

    const eqpSearch = controls.createEl("input", {
      type: "text",
      cls: "obeln-search-input",
      placeholder: t(lang, "equipmentSearchPlaceholder"),
    });
    eqpSearch.value = state.equipmentSearchQuery;

    controls.createEl("button", {
      cls: "obeln-mini-btn",
      text: `+ ${t(lang, "newEquipment")}`,
    }).onclick = () => new CreateEquipmentModal(plugin.app, plugin).open();

    const renderEquipmentBody = () => {
      body.empty();
      const q = state.equipmentSearchQuery.trim().toLowerCase();
      const filtered = equipment.filter((e) =>
        !q
          ? true
          : `${e.title} ${e.id} ${e.manufacturer} ${e.model} ${e.location}`.toLowerCase().includes(q)
      );

      countPill.setText(
        filtered.length === equipment.length
          ? String(equipment.length)
          : `${filtered.length}/${equipment.length}`
      );

      if (filtered.length === 0) {
        body.createDiv({ cls: "obeln-empty-hint", text: t(lang, "noMatchingRecords") });
        return;
      }

      const scrollWrap = body.createDiv({ cls: "obeln-table-scroll-wrap" });
      const table = scrollWrap.createEl("table", { cls: "obeln-data-table" });
      const trH = table.createEl("thead").createEl("tr");
      for (const h of lang === "en"
        ? ["Equipment", "Model & Manufacturer", "Location & Status", "Actions"]
        : ["仪器名称", "型号与品牌产地", "存放位置与状态", "快捷操作"]) {
        trH.createEl("th", { text: h });
      }
      const tbody = table.createEl("tbody");
      for (const e of filtered) {
        const tr = tbody.createEl("tr");
        const tdName = tr.createEl("td");
        tdName.createEl("a", { cls: "obeln-table-link", text: e.title }).onclick = () =>
          openPath(e.filePath);
        tr.createEl("td", {
          text: [e.model, e.manufacturer, e.city, e.country].filter(Boolean).join(", ") || "—",
        });
        tr.createEl("td", { text: `${e.location || "—"} [${eqpStatusLabel(e.status)}]` });
        const tdAct = tr.createEl("td", { cls: "obeln-table-actions" });
        tdAct.createEl("button", {
          cls: "obeln-mini-btn",
          text: `📋 ${lang === "en" ? "Cite" : "复制引用"}`,
        }).onclick = async () => {
          const cite = formatEquipmentCitation(e, plugin.settings.citation);
          await navigator.clipboard.writeText(cite);
          new Notice(`${t(lang, "copiedCitation")}${cite}`);
        };
        if (e.productUrl) {
          tdAct.createEl("button", {
            cls: "obeln-mini-btn",
            text: "🌐",
            attr: { title: t(lang, "openOnlineManual") },
          }).onclick = () => window.open(e.productUrl, "_blank");
        }
        if (e.datasheetFile) {
          tdAct.createEl("button", {
            cls: "obeln-mini-btn",
            text: "📄",
            attr: { title: t(lang, "openLocalPdf") },
          }).onclick = () => openPath(e.datasheetFile, true);
        }
      }
    };

    eqpSearch.oninput = () => {
      state.equipmentSearchQuery = eqpSearch.value;
      renderEquipmentBody();
    };

    renderEquipmentBody();
  }

  // =========================================================================
  // MODULE 6: Protocols / SOPs (标准步骤库 — 保留当前卡片展示方式)
  // =========================================================================
  {
    const { controls, countPill, body } = createModuleSection(
      "protocols",
      "📋",
      t(lang, "tabProtocols"),
      protocols.length
    );

    const protoSearch = controls.createEl("input", {
      type: "text",
      cls: "obeln-search-input",
      placeholder: t(lang, "protocolSearchPlaceholder"),
    });
    protoSearch.value = state.protocolSearchQuery;

    controls.createEl("button", {
      cls: "obeln-mini-btn",
      text: `+ ${t(lang, "newProtocol")}`,
    }).onclick = () => new CreateProtocolModal(plugin.app, plugin).open();

    const renderProtocolsBody = () => {
      body.empty();
      const q = state.protocolSearchQuery.trim().toLowerCase();
      const filtered = protocols.filter((p) =>
        !q ? true : `${p.title} ${p.id} ${p.category}`.toLowerCase().includes(q)
      );

      countPill.setText(
        filtered.length === protocols.length
          ? String(protocols.length)
          : `${filtered.length}/${protocols.length}`
      );

      if (filtered.length === 0) {
        body.createDiv({ cls: "obeln-empty-hint", text: t(lang, "noMatchingRecords") });
        return;
      }

      const scrollWrap = body.createDiv({ cls: "obeln-protocols-scroll" });
      const grid = scrollWrap.createDiv({ cls: "obeln-project-grid" });
      for (const p of filtered) {
        const count = plugin.indexer.getExperimentsUsingItem(p).length;
        const card = grid.createDiv({ cls: "obeln-project-card" });
        const top = card.createDiv({ cls: "obeln-project-card-top" });
        if (p.id) top.createSpan({ cls: "obeln-id-tag", text: p.id });
        top.createEl("a", { cls: "obeln-card-title-link", text: p.title }).onclick = () =>
          openPath(p.filePath);
        card.createDiv({
          cls: "obeln-project-meta",
          text: [
            p.category,
            p.duration ? `⏱ ${p.duration}` : "",
            lang === "en" ? `Used ${count}x` : `累计应用 ${count} 次`,
          ]
            .filter(Boolean)
            .join(" · "),
        });
      }
    };

    protoSearch.oninput = () => {
      state.protocolSearchQuery = protoSearch.value;
      renderProtocolsBody();
    };

    renderProtocolsBody();
  }
}

export class ObElnDashboardView extends ItemView {
  private plugin: ObElnPlugin;
  private uiState: DashboardUIState = createDefaultDashboardState();

  constructor(leaf: WorkspaceLeaf, plugin: ObElnPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return OBELN_DASHBOARD_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t(this.plugin.settings.language, "dashboardTitle");
  }

  getIcon(): string {
    return "flask-conical";
  }

  async onOpen(): Promise<void> {
    this.refresh();
  }

  refresh(): void {
    renderObElnDashboard(this.contentEl, this.plugin, this.uiState);
  }
}
