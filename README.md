<div align="center">

# 🧪 ObELN — Modular Electronic Lab Notebook for Obsidian

**A pure-Markdown, modular Electronic Lab Notebook (ELN) plugin for wet-lab & life-science researchers.**

[![Obsidian Plugin](https://img.shields.io/badge/Obsidian-Plugin%20v1.5%2B-7C3AED?logo=obsidian&logoColor=white)](https://obsidian.md)
[![Release](https://img.shields.io/github/v/release/tfytli/ObELN?color=10B981&label=Release)](https://github.com/tfytli/ObELN/releases)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Data Format](https://img.shields.io/badge/Storage-100%25%20Plain%20Markdown-0EA5E9)](#data-portability--directory-structure)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B.svg)](./LICENSE)

**English** | [**简体中文详尽图文教程**](./README.zh-CN.md)

</div>

---

**ObELN** turns Obsidian into an interconnected, zero-lock-in **Electronic Lab Notebook (ELN)** organized around **6 core laboratory modules**: **Dashboard**, **Projects**, **Experiments**, **Equipment**, **Protocols (SOPs)**, and **Reagents / Antibodies / Samples**.

Every single record is stored as standard Markdown + clean English YAML Frontmatter—100% compatible with native Obsidian WikiLinks, Properties, Graph View, Obsidian Bases, and Dataview. Even if you uninstall the plugin years later, your entire lab archive remains clean, readable, and future-proof.

<p align="center">
  <img src="./docs/images/01-dashboard-project-board.png" alt="ObELN Modular Dashboard & Project Board" width="100%" />
  <br />
  <em>ObELN Lab Dashboard — Quick-create actions, real-time stock & equipment alerts, adaptive Project Board, and inline auto-synced Project Progress notes.</em>
</p>

---

## Table of Contents

- [Architecture & Module Linkage](#architecture--module-linkage)
- [Core Features Showcase](#core-features-showcase)
  - [1. Modular Dashboard & Project Board](#1-modular-dashboard--project-board)
  - [2. Experiment Analytics, Full-Content Search & Shared Libraries](#2-experiment-analytics-full-content-search--shared-libraries)
  - [3. Experiment Recording with Immutable Snapshots](#3-experiment-recording-with-immutable-snapshots)
  - [4. Project Ledger Inline Below Properties](#4-project-ledger-inline-below-properties)
  - [5. Antibodies, Sample Lineage & 1-Click Paper Citation Export](#5-antibodies-sample-lineage--1-click-paper-citation-export)
- [Installation & Quick Start](#installation--quick-start)
- [Step-by-Step Usage Guide](#step-by-step-usage-guide)
- [Data Portability & Directory Structure](#data-portability--directory-structure)
- [Settings & Bilingual Support](#settings--bilingual-support)
- [Development & Testing](#development--testing)
- [License](#license)

---

## Architecture & Module Linkage

ObELN separates **research ownership** (`Projects` → `Experiments`) from **shared lab inventories** (`Equipment`, `Protocols`, `Reagents/Antibodies`, `Samples`), linking them bidirectionally via native WikiLinks + YAML arrays and aggregating everything on the **Dashboard** and in **Manuscript Export**:

```mermaid
flowchart TB
    DASH["🧪 00-Dashboard<br/>Overview · Alerts · Project Board · Full-Content Search"]

    subgraph Research ["Research Attribution"]
        PRJ["📁 01-Projects<br/>Research Stages · Progress Notes · Inline Ledger"]
        EXP["📝 02-Experiments<br/>Materials Snapshot · SOP Checklist · Raw Data · Soft-Lock"]
    end

    subgraph Shared ["Shared Lab Libraries (Reusable Across Projects)"]
        EQP["⚙️ 03-Equipment<br/>Model · Vendor · Status · Manuals"]
        PRT["📋 04-Protocols (SOP)<br/>Reusable Checklists · Snapshot Origin"]
        RGT["🧬 05-Reagents & Antibodies<br/>Host · Reactivity · Apps · Dilution · RRID · PDF"]
        SMP["🧫 05-Samples & Lineage<br/>Parent Samples → Derived Output Samples"]
    end

    PAPER["📄 Manuscript Export<br/>1-Click Citation · Materials & Methods · Key Resources Table"]

    DASH <--> PRJ
    DASH <--> EXP
    DASH <--> Shared
    PRJ -- "Owns experiments & tracks progress" --> EXP
    EXP -- "@ inline or toolbar insert (Freezes Lot# / Model / SOP)" --> EQP
    EXP -- "Expands editable SOP snapshot" --> PRT
    EXP -- "Captures Cat# / Lot# / RRID / Dilution" --> RGT
    EXP -- "Consumes input & produces output samples" --> SMP
    PRJ & EXP --> PAPER
    RGT & EQP -. "1-Click Paper Citation Copy" .-> PAPER
```

---

## Core Features Showcase

### 1. Modular Dashboard & Project Board

Open the Dashboard via the left ribbon **Flask icon** (`🧪`) or embed a live dashboard inside `00-看板/看板.md` using a ` ```obeln-dashboard``` ` code block:

- **Quick-Jump Navigation & Real-Time Lab Alerts**: Instantly jump to any of the 6 modules and spot low/empty stock reagents, expired or soon-to-expire items, and equipment under maintenance or offline.
- **Adaptive Project-Dimension Board (`课题看板`)**: Automatically adapts its layout (`1` wide dual-pane / `2` columns / responsive multi-column) based on active projects. Each project displays:
  - Progress bar, research stages, `+ New Experiment`, and `📄 Export Methods`;
  - Scrollable reverse-chronological list of experiments owned by that project;
  - **Inline Editable Project Progress (`📝 课题进展`)**: Edit progress notes directly on the Dashboard (`+ Today's Date`, `Save`, plus auto-save on blur and `Cmd/Ctrl+S` / `Cmd/Ctrl+Enter`)—synced in real time to the `## 课题进展` / `## Project Progress` section of the project note.

---

### 2. Experiment Analytics, Full-Content Search & Shared Libraries

<p align="center">
  <img src="./docs/images/02-experiments-and-reagents.png" alt="Experiment Full-Content Search and Reagents Library" width="100%" />
  <br />
  <em>Module 2 (Experiments): Summary KPIs + reverse-sorted detail cards with title & full-body Markdown search and highlighted match snippets. Module 3 (Reagents & Antibodies): Scrollable inventory with application filters, RRID, and 1-click citation copy.</em>
</p>

- **Two-Part Experiment Module**:
  1. **Analytics Summary**: Experiment count, completion rate, derived sample count, archived/locked count, and linked shared-resource overview.
  2. **Scrollable Detail Cards (Reverse Chronological)**: Filter by Project and perform **multi-term AND full-content search** across both experiment titles and Markdown body text, with highlighted match snippets and a one-click `×` clear button.
- **Scrollable Reagents & Antibodies Library**: Filter by subtype (**Antibody** vs. **General Reagent**) and application (`WB`, `FC`, `IHC`, `IF`, `IP`, `ChIP`, `ELISA`), with vertical scrolling, sticky table headers, stock status badges, and instant action buttons (`📋 Copy Citation`, online datasheet 🌐, local PDF datasheet 📄, SciCrunch `RRID`).
- **Samples & Lineage, Equipment, and Protocols**: Dedicated searchable sections for instant lookup and reverse-usage counts.

---

### 3. Experiment Recording with Immutable Snapshots

<p align="center">
  <img src="./docs/images/03-experiment-note.png" alt="Experiment Note Toolbar and Snapshots" width="100%" />
  <br />
  <em>Experiment Note — Non-intrusive top action bar, Lot#/Cat#/RRID/Model snapshot table, immutable SOP checklist expansion, non-embedded raw data link, and output sample registration.</em>
</p>

- **Clean Date-Free Filenames**: Created as `EXP-001-Title.md` (with the experiment date stored cleanly in frontmatter `date: YYYY-MM-DD`).
- **Effortless Resource Insertion (`@` Trigger + Toolbar + Quick-Create)**:
  - Type **`@`** directly in the editor to search and insert any Equipment, Protocol, Reagent/Antibody, or Sample, or click the top action bar (`+ Equipment`, `+ Protocol`, `+ Reagent/Sample`);
  - Missing a newly unboxed reagent? Create and archive it **on the spot** inside the insertion modal without leaving your experiment note;
  - Inserting an Antibody automatically hints its **recommended dilution** so you can record the actual working dilution used in this run.
- **Historical Tamper-Proof Snapshots**:
  - **Materials Table + YAML Sync**: Every insertion writes the exact **Lot# / Cat# / RRID / Model** snapshot into `## Equipment & Materials` while syncing the top YAML WikiLink arrays;
  - **SOP Snapshot Mode**: Inserting a Protocol copies its steps into an editable checklist under a `> [!quote]` attribution header—future SOP revisions will never overwrite what you actually performed in past experiments.
- **Result Figures vs. Large Raw Data Separation**:
  - **Analyzed Figures / Gels**: Simply paste images (`Cmd/Ctrl+V`) into the experiment note; ObELN automatically archives them into `99-Attachments/<EXP-ID>/`;
  - **Raw Instrument Data (`.scn`, `.fcs`, `.tif`, `.fastq`)**: Click `+ Raw Data` to insert clean non-embedded `file://` local/NAS links so huge raw files never bloat your Obsidian vault.
- **Clone Follow-Up & Archive Soft-Lock**: Clone a previous experiment into a repeat/control run in one click (`🧬 Clone`), or soft-lock completed records (`🔒 Lock`) to prevent accidental edits (explicitly unlocking logs `revised_at`).

---

### 4. Project Ledger Inline Below Properties

<p align="center">
  <img src="./docs/images/04-project-ledger-search.png" alt="Project Note Inline Ledger with Full-Content Search" width="100%" />
  <br />
  <em>Project Note — Collapsible Project Ledger mounted directly below Obsidian Properties, featuring real-time title & full-body search, match count badge, highlighted snippets, and derived output samples.</em>
</p>

- Every Project note features a top context bar (`PRJ-xxx`, completion ratio, `+ New Experiment in Project`, `📄 Export Methods`, collapse toggle).
- Directly beneath Obsidian's native **Properties** block sits the **Inline Project Ledger**, complete with a **title + full-body content search box** and highlighted match snippets, plus a strip of all **Output Samples** generated under the project.

---

### 5. Antibodies, Sample Lineage & 1-Click Paper Citation Export

<p align="center">
  <img src="./docs/images/05-antibody-citation-export.png" alt="Antibody Context Bar and Manuscript Methods Export" width="100%" />
  <br />
  <em>Top: Antibody toolbar with 1-click paper citation copy, dual-channel datasheets, RRID verifier, and searchable Usage History Ledger. Bottom: Manuscript Export modal generating deduplicated Materials & Methods paragraphs and Key Resources Table (TSV/Markdown).</em>
</p>

- **First-Class Antibody Management**:
  - Dedicated fields for `host_species`, `clonality`, `clone_id`, `reactivity` (Verified Reactivity species), `applications` (`WB` / `FC` / `IHC` / `IF` / `IP` / `ChIP` / `ELISA`), `recommended_dilution`, and `rrid` (auto-normalized to `RRID:AB_...` with 1-click **SciCrunch** lookup);
  - **Dual-Channel Datasheets**: Link the official product webpage (`🌐`) AND attach a vault-archived local PDF/Markdown datasheet (`📄`) that opens side-by-side in Obsidian—no more broken vendor URLs years later.
- **Vendor Location Auto-Memory & 1-Click Paper Citation**:
  - Pre-loaded with **35+ life-science vendors** (e.g., `ABclonal → MA, USA`, `Cell Signaling Technology → Danvers, MA, USA`, `Abcam → Cambridge, UK`, `Bio-Rad → Hercules, CA, USA`, `Beyotime → Shanghai, China`) and automatically remembers new vendor cities/countries you add;
  - Click **`📋 Copy Paper Citation`** anywhere to copy formatted citations like `Abclonal, MA, CAT. NO. A23108` (customizable via template placeholders in Settings).
- **Batch Manuscript Export (`Materials & Methods` + `Key Resources Table`)**:
  - Select only the valid experiments included in your manuscript (excluding failed pilot runs) to automatically **deduplicate** all antibodies, reagents, and equipment—extracting actual working dilutions directly from your experiment tables—and export as:
    1. **Bracket Citation List**
    2. **English SCI `Materials and Methods`** draft paragraph
    3. **Chinese `材料与方法`** draft paragraph
    4. **STAR Methods `Key Resources Table`** (Markdown & direct Word/Excel **TSV**)
- **Bidirectional Usage History & Sample Lineage**:
  - Every Reagent, Antibody, Equipment, Protocol, and Sample note has a collapsible **`Usage History Ledger`** with **title + full-body search**;
  - Every Sample note visualizes its interactive lineage chain: `Parent Samples → Source Experiment → [Current Sample] → Derived Child Samples`.

---

## Installation & Quick Start

### Option 1: Try the Pre-Configured Demo Vault (Zero Setup)

1. Download **`ObELN-Demo-Vault.zip`** from the [latest GitHub Release](https://github.com/tfytli/ObELN/releases) and unzip it (or clone this repo and open [`examples/ObELN-Demo-Vault`](./examples/ObELN-Demo-Vault)).
2. In Obsidian, choose **Open folder as vault** → select `ObELN-Demo-Vault`.
3. Click **Trust author and enable plugins** — immediately explore the live Dashboard, PD-L1 immune checkpoint demo project, WB/FC experiments, antibodies, and sample lineage!

### Option 2: Install into Your Existing Vault via BRAT (Recommended)

1. Install the community plugin **[BRAT](https://github.com/TfTHacker/obsidian42-brat)** in Obsidian.
2. Open BRAT settings → **Add Beta plugin** → enter `tfytli/ObELN` → click **Add Plugin**.
3. Enable **ObELN** in `Settings → Community plugins`.

### Option 3: Manual Installation from GitHub Releases

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest Release](https://github.com/tfytli/ObELN/releases).
2. Place all three files into `<YourVault>/.obsidian/plugins/obeln/`.
3. Reload Obsidian and enable **ObELN** in `Settings → Community plugins`.

### Option 4: Build from Source

```bash
git clone https://github.com/tfytli/ObELN.git
cd ObELN
npm install
npm run build
# Copy main.js, manifest.json, and styles.css into <YourVault>/.obsidian/plugins/obeln/
```

---

## Step-by-Step Usage Guide

### Typical Wet-Lab Workflow

```mermaid
flowchart LR
    A["1. Initialize Vault<br/>(Flask Icon / Command)"] --> B["2. Create Project<br/>& Shared Libraries"]
    B --> C["3. New Experiment<br/>(Dashboard / Right-Click)"]
    C --> D["4. Insert Resources<br/>(@ Trigger or Toolbar)"]
    D --> E["5. Record Results<br/>Paste Figures · Link Raw Data<br/>Register Output Samples"]
    E --> F["6. Track & Publish<br/>Sync Project Progress<br/>Export Methods & KRT"]
```

### Step 1: Initialize Your Vault Structure

After enabling ObELN, open the Command Palette (`Cmd/Ctrl + P`) and run:
- **`ObELN: Initialize ObELN Structure & Demo Data`** (creates the 6 modular folders + starter dashboard and optional demo records), or click the **Flask icon (`🧪`)** on the left ribbon to open the Dashboard and initialize with one click.

### Step 2: Create Templated Notes (4 Convenient Entry Points)

Never manually copy-paste frontmatter templates—ObELN generates properly numbered, templated notes from any of these 4 places:

| Entry Point | How to Use |
| :--- | :--- |
| **Dashboard Top Bar** | Click `+ New Experiment`, `+ New Project`, `+ Reagent/Antibody`, `+ Sample`, `+ Equipment`, or `+ Protocol`. |
| **Folder Right-Click Menu** | Right-click any module folder (`01-Projects`, `02-Experiments`, `03-Equipment`, `04-Protocols`, `05-Reagents-Samples`, etc.) in Obsidian's File Explorer → choose **`ObELN: New ... here`**. |
| **Command Palette (`Cmd/Ctrl+P`)** | Search `ObELN:` to create any entity type, open the Dashboard, or export Methods. |
| **Contextual In-Note Actions** | Click `+ New Experiment in Project` inside a Project note, `+ Output Sample` inside an Experiment note, or use **Quick-Create** inside any resource insertion modal. |

### Step 3: Record Experiments & Link Shared Resources

1. Open an experiment note (e.g., `EXP-001-...md`) and verify its project/stage pill and status in the top bar.
2. Insert reagents, antibodies, equipment, protocols, or samples either by typing **`@`** in the editor or clicking `+ Equipment` / `+ Protocol` / `+ Reagent/Sample` in the top toolbar.
3. Paste processed figures (gels, plots, microscopy crops) directly into `## Results & Analysis` — ObELN auto-saves them to `99-Attachments/<EXP-ID>/`.
4. Click `+ Raw Data` to link large raw instrument files on local drives or lab NAS via `file://` links.
5. If the experiment produces lysates, plasmids, frozen cells, or animal tissues, click `+ Output Sample` to register them and automatically wire the upstream/downstream lineage.
6. When finished, set status to **Completed** and optionally click `🔒 Lock` to protect the finalized record.

### Step 4: Search Across Experiments & Write Papers Faster

- **Find Past Conditions Instantly**: Use the search box in the **Dashboard Experiment Module**, **Project Inline Ledger**, or any resource's **Usage History Ledger** to search both titles and full Markdown body text (supports space-separated multi-keyword AND matching, e.g., `A549 1:1000`).
- **Write Papers in Seconds**:
  - Need one antibody citation inline? Click `📋 Copy Paper Citation` to get `Abclonal, MA, CAT. NO. A23108`;
  - Drafting a full manuscript? Open the Project note → click `📄 Export Materials & Methods` → check the experiments included in the paper → copy the deduplicated **Methods paragraph** or **Key Resources Table (TSV)** straight into Word or Excel.

---

## Data Portability & Directory Structure

ObELN defaults to a clean 6-folder layout (all folder names are customizable in Settings):

```text
Your-Lab-Vault/
├── 00-Dashboard/                # (or 00-看板) Embedded live Dashboard note
├── 01-Projects/                 # (or 01-课题) Project notes + inline Progress & Ledger
├── 02-Experiments/              # (or 02-实验记录) EXP-001-Title.md records
├── 03-Equipment/                # (or 03-设备) Shared instruments & manuals
├── 04-Protocols/                # (or 04-步骤) Shared reusable SOP checklists
├── 05-Reagents-Samples/         # (or 05-试剂及样本)
│   ├── Reagents/                #   Antibodies (with RRID) & General Reagents
│   └── Samples/                 #   Samples with upstream/downstream lineage
└── 99-Attachments/              # (or 99-附件) Auto-archived figures & local PDF datasheets
```

Every note uses standardized English YAML keys (`eln_type`, `id`, `project`, `equipments`, `protocols`, `reagents`, `samples`, `output_samples`, `vendor`, `city`, `country`, `cat_no`, `lot_no`, `rrid`, `host_species`, `reactivity`, `applications`, etc.), making your vault instantly queryable by **Obsidian Bases**, **Dataview**, Python/R scripts, or Git version control.

---

## Settings & Bilingual Support

Go to **`Settings → ObELN`** to configure:

- **UI & Template Language**: Instant switching between **简体中文 (`zh`)** and **English (`en`)**;
- **Custom Folder Paths & ID Prefixes**: Customize folder names and ID prefixes (`PRJ`, `EXP`, `EQP`, `PRT`, `RGT`, `SMP`);
- **Paper Citation Templates**: Customize placeholders such as `{vendor}`, `{city}`, `{country}`, `{cat_no}`, `{lot_no}`, `{rrid}`, `{host_species}`, `{clonality}`, `{clone_id}`, `{model}`;
- **Vendor Location Dictionary**: Manage the built-in 35+ vendor city/country presets and auto-remembered custom brands;
- **Protocol Insertion Mode & Image Auto-Archiving**: Choose SOP Snapshot vs. Link mode, and configure automatic attachment archiving on paste.

---

## Development & Testing

```bash
npm install       # Install dependencies
npm test          # Run unit tests (YAML parser, Markdown table sync, full-content search, citation engine)
npm run dev       # Watch mode for active development
npm run build     # TypeScript check, production esbuild bundle, and auto-sync to examples/ObELN-Demo-Vault
```

---

## License

Released under the [MIT License](./LICENSE). Contributions, issues, and feature requests are welcome!
