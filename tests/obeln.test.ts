import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_VENDOR_LOCATIONS,
  getSciCrunchUrl,
  lookupVendorLocation,
  normalizeRrid,
} from "../src/core/vendors.ts";
import {
  extractBodyWithoutFrontmatter,
  extractWikiTarget,
  generateNextId,
  getExpiryAlertState,
  parseFrontmatterItem,
} from "../src/core/parser.ts";
import {
  appendRowsToMaterialsTable,
  extractProjectProgress,
  extractUsedDilutionsFromExperimentBody,
  insertProtocolIntoExperiment,
  updateProjectProgressSection,
} from "../src/core/markdownSync.ts";
import {
  compileMethodsBundle,
  formatEquipmentCitation,
  formatReagentCitation,
} from "../src/core/citation.ts";
import {
  buildEquipmentMarkdown,
  buildExperimentMarkdown,
  buildProjectMarkdown,
  buildProtocolMarkdown,
  buildReagentMarkdown,
  buildSampleMarkdown,
} from "../src/core/templates.ts";
import {
  matchesExperimentQuery,
  splitHighlightSegments,
  stripMarkdownForSearch,
} from "../src/core/search.ts";
import type { CitationTemplateSettings, EquipmentItem, ExperimentItem, ReagentItem } from "../src/types/index.ts";

const CITATION_SETTINGS: CitationTemplateSettings = {
  defaultPreset: "compact",
  compactTemplate: "{vendor}, {city}, CAT. NO. {cat_no}",
  fullTemplate: "{vendor}, {city}, {country}, Cat. No. {cat_no}{rrid_suffix}",
  antibodyTemplate:
    "{name} ({host_clonality}{vendor}, {city}{country_part}, CAT. NO. {cat_no}{rrid_suffix}{dilution_suffix})",
  equipmentTemplate: "{model} ({manufacturer}, {city}, {country})",
};

test("vendor location lookup and RRID normalization", () => {
  const loc = lookupVendorLocation("abclonal", DEFAULT_VENDOR_LOCATIONS);
  assert.deepEqual(loc, { city: "MA", country: "USA" });

  const cst = lookupVendorLocation("Cell Signaling Technology", DEFAULT_VENDOR_LOCATIONS);
  assert.deepEqual(cst, { city: "Danvers, MA", country: "USA" });

  assert.equal(normalizeRrid("AB_2769509"), "RRID:AB_2769509");
  assert.equal(normalizeRrid("rrid:AB_2687655"), "RRID:AB_2687655");
  assert.equal(
    getSciCrunchUrl("AB_2769509"),
    "https://scicrunch.org/resolver/RRID:AB_2769509"
  );
});

test("single reagent/antibody and equipment paper citation formatting", () => {
  const abItem = parseFrontmatterItem(
    "05-试剂及样本/试剂/Anti-GAPDH Rabbit mAb.md",
    "Anti-GAPDH Rabbit mAb.md",
    "Anti-GAPDH Rabbit mAb",
    {
      eln_type: "reagent",
      subtype: "antibody",
      id: "RGT-001",
      name: "Anti-GAPDH Rabbit mAb",
      vendor: "Abclonal",
      city: "MA",
      country: "USA",
      cat_no: "A23108",
      rrid: "AB_2769509",
      host_species: "Rabbit",
      clonality: "Monoclonal",
      clone_id: "ARC5118-01",
      reactivity: ["Human", "Mouse", "Rat"],
      applications: ["WB", "IHC", "FC"],
      recommended_dilution: "WB 1:5000",
    }
  ) as ReagentItem;

  assert.ok(abItem);
  assert.equal(abItem.rrid, "RRID:AB_2769509");

  // Matches user's exact target format: Abclonal, MA, CAT. NO. A23108
  const compact = formatReagentCitation(abItem, CITATION_SETTINGS, "compact");
  assert.equal(compact, "Abclonal, MA, CAT. NO. A23108");

  const detailed = formatReagentCitation(
    abItem,
    CITATION_SETTINGS,
    "antibody_detail",
    "WB 1:5000"
  );
  assert.ok(detailed.includes("Rabbit mAb Clone ARC5118-01"));
  assert.ok(detailed.includes("Abclonal, MA, USA, CAT. NO. A23108"));
  assert.ok(detailed.includes("RRID:AB_2769509"));
  assert.ok(detailed.includes("WB 1:5000"));

  const eqp = parseFrontmatterItem("03-设备/ChemiDoc.md", "ChemiDoc.md", "ChemiDoc", {
    eln_type: "equipment",
    id: "EQP-001",
    name: "Bio-Rad ChemiDoc MP",
    manufacturer: "Bio-Rad",
    city: "Hercules, CA",
    country: "USA",
    model: "ChemiDoc MP",
  }) as EquipmentItem;

  assert.equal(
    formatEquipmentCitation(eqp, CITATION_SETTINGS),
    "ChemiDoc MP (Bio-Rad, Hercules, CA, USA)"
  );
});

test("experiment markdown materials table snapshot, dilution extraction & protocol snapshot", () => {
  const initialExp = [
    "---",
    "eln_type: experiment",
    "id: EXP-001",
    "---",
    "",
    "## 设备与材料清单",
    "",
    "| 类型 | 名称 | 批号 / 型号快照 | 本次用量 / 参数 | 备注 |",
    "| :--- | :--- | :--- | :--- | :--- |",
    "| — | — | — | — | — |",
    "",
    "## 实验步骤与过程记录",
    "",
    "## 结果与数据分析",
  ].join("\n");

  const withMaterials = appendRowsToMaterialsTable(
    initialExp,
    [
      {
        categoryLabel: "抗体",
        itemKind: "reagent",
        wikiTarget: "Anti-GAPDH Rabbit mAb",
        displayName: "Anti-GAPDH Rabbit mAb",
        snapshotInfo: "Abclonal #A23108 · Lot#3560912001",
        amountOrParam: "WB 1:5000",
        note: "4℃ overnight",
      },
    ],
    "zh"
  );

  // Placeholder row replaced cleanly
  assert.ok(!withMaterials.includes("| — | — | — | — | — |"));
  assert.ok(withMaterials.includes("[[Anti-GAPDH Rabbit mAb]]"));
  assert.ok(withMaterials.includes("Lot#3560912001"));

  const dilutions = extractUsedDilutionsFromExperimentBody(withMaterials);
  assert.equal(dilutions.get("Anti-GAPDH Rabbit mAb"), "WB 1:5000");

  const sopFile = [
    "---",
    "eln_type: protocol",
    "id: PRT-001",
    "---",
    "1. [ ] Step A",
    "2. [ ] Step B",
  ].join("\n");
  const bodyOnly = extractBodyWithoutFrontmatter(sopFile);
  assert.equal(bodyOnly, "1. [ ] Step A\n2. [ ] Step B");

  const withSop = insertProtocolIntoExperiment(
    withMaterials,
    "Western Blot SOP",
    "PRT-001",
    bodyOnly,
    "snapshot",
    "zh",
    "2026-12-21"
  );
  assert.ok(withSop.includes("引用自标准步骤 [[Western Blot SOP]]"));
  assert.ok(withSop.includes("1. [ ] Step A"));
});

test("project batch Materials & Methods deduplication and Key Resources Table export", () => {
  const ab = parseFrontmatterItem("ab.md", "ab.md", "Anti-GAPDH", {
    eln_type: "reagent",
    subtype: "antibody",
    name: "Anti-GAPDH",
    vendor: "Abclonal",
    city: "MA",
    country: "USA",
    cat_no: "A23108",
    rrid: "AB_2769509",
    host_species: "Rabbit",
    clonality: "Monoclonal",
  }) as ReagentItem;

  const rgt = parseFrontmatterItem("ripa.md", "ripa.md", "RIPA Buffer", {
    eln_type: "reagent",
    subtype: "general",
    name: "RIPA Buffer",
    vendor: "Beyotime",
    city: "Shanghai",
    country: "China",
    cat_no: "P0013B",
  }) as ReagentItem;

  const eqp = parseFrontmatterItem("eqp.md", "eqp.md", "ChemiDoc MP", {
    eln_type: "equipment",
    name: "ChemiDoc MP",
    manufacturer: "Bio-Rad",
    city: "Hercules, CA",
    country: "USA",
    model: "ChemiDoc MP",
  }) as EquipmentItem;

  const exp1 = parseFrontmatterItem("exp1.md", "exp1.md", "exp1", {
    eln_type: "experiment",
    reagents: ["[[Anti-GAPDH]]", "[[RIPA Buffer]]"],
    equipments: ["[[ChemiDoc MP]]"],
  }) as ExperimentItem;

  // Duplicate usage in exp2 should be deduplicated
  const exp2 = parseFrontmatterItem("exp2.md", "exp2.md", "exp2", {
    eln_type: "experiment",
    reagents: ["[[Anti-GAPDH]]"],
    equipments: ["[[ChemiDoc MP]]"],
  }) as ExperimentItem;

  const dilutionMap = new Map<string, Map<string, string>>([
    ["exp1.md", new Map([["Anti-GAPDH", "WB 1:5000"]])],
  ]);

  const compiled = compileMethodsBundle({
    experiments: [exp1, exp2],
    experimentDilutions: dilutionMap,
    allReagents: [ab, rgt],
    allEquipment: [eqp],
    settings: CITATION_SETTINGS,
    lang: "zh",
  });

  assert.equal(compiled.antibodies.length, 1);
  assert.equal(compiled.generalReagents.length, 1);
  assert.equal(compiled.equipments.length, 1);
  assert.ok(compiled.proseEn.includes("Anti-GAPDH"));
  assert.ok(compiled.proseZh.includes("RIPA Buffer（Beyotime, Shanghai, CAT. NO. P0013B）"));
  assert.ok(compiled.keyResourcesTsv.includes("Cat# A23108; RRID:AB_2769509"));
});

test("sequential ID generation, WikiLink extraction, and expiry alert state", () => {
  assert.equal(extractWikiTarget("[[05-试剂及样本/Anti-GAPDH|GAPDH]]"), "Anti-GAPDH");
  assert.equal(generateNextId(["EXP-001", "EXP-012", "EXP-004"], "EXP"), "EXP-013");
  assert.equal(generateNextId([], "PRJ"), "PRJ-001");

  assert.equal(getExpiryAlertState("2026-12-10", 30, "2026-12-21").state, "expired");
  assert.equal(getExpiryAlertState("2027-01-05", 30, "2026-12-21").state, "expiring");
  assert.equal(getExpiryAlertState("2028-01-05", 30, "2026-12-21").state, "ok");
});

test("YAML frontmatter templates never emit invalid missing-space empty lists (key:[])", () => {
  const docs = [
    buildSampleMarkdown({
      id: "SMP-001",
      name: "A549细胞系P8冻存管",
      sampleType: "细胞株 (Cell Line)",
      parentSampleBasenames: [],
      createdDate: "2026-12-10",
      lang: "zh",
    }),
    buildExperimentMarkdown({
      id: "EXP-001",
      title: "Empty arrays test",
      date: "2026-12-21",
      projectBasename: "",
      equipments: [],
      protocols: [],
      reagents: [],
      samples: [],
      lang: "zh",
    }),
    buildReagentMarkdown({
      id: "RGT-001",
      name: "Unvalidated Antibody",
      subtype: "antibody",
      reactivity: [],
      applications: [],
      lang: "zh",
    }),
    buildProjectMarkdown({
      id: "PRJ-001",
      title: "Test Project",
      startDate: "2026-12-21",
      lang: "zh",
    }),
    buildEquipmentMarkdown({
      id: "EQP-001",
      name: "Centrifuge",
      lang: "zh",
    }),
    buildProtocolMarkdown({
      id: "PRT-001",
      name: "SOP",
      updatedAt: "2026-12-21",
      lang: "zh",
    }),
  ];

  for (const md of docs) {
    assert.ok(!/:\[\]/.test(md), `Found invalid YAML empty array without space in:\n${md}`);
    const fmMatch = md.match(/^---\n([\s\S]*?)\n---/);
    assert.ok(fmMatch, "Frontmatter block missing");
    for (const line of fmMatch[1].split("\n")) {
      // Every top-level key line must either be 'key:' (followed by block list) or 'key: value'
      if (!line.startsWith("  - ")) {
        assert.match(line, /^[a-z0-9_]+:( .+)?$/);
      }
    }
  }
});

test("project progress section extraction and round-trip update preserves surrounding markdown", () => {
  // 1. Fresh template with HTML comment placeholder should extract as empty string
  const freshProj = buildProjectMarkdown({
    id: "PRJ-001",
    title: "测试课题",
    startDate: "2026-12-21",
    lang: "zh",
  });
  assert.equal(extractProjectProgress(freshProj), "");

  // 2. Writing multi-line progress notes updates ## 课题进展 while preserving ## 阶段里程碑与小结
  const progressText = "- 2026-12-21: 完成第一批 WB 验证\n- 2026-12-22: 安排流式上机复测";
  const updated = updateProjectProgressSection(freshProj, progressText, "zh");
  assert.equal(extractProjectProgress(updated), progressText);
  assert.ok(updated.includes("## 阶段里程碑与小结"));
  assert.ok(updated.includes("- [ ] 里程碑 1"));

  // 3. Clearing progress notes empties the section without removing following sections
  const cleared = updateProjectProgressSection(updated, "", "zh");
  assert.equal(extractProjectProgress(cleared), "");
  assert.ok(cleared.includes("## 阶段里程碑与小结"));

  // 4. Legacy project note without ## 课题进展 appends the section cleanly
  const legacyProj = [
    "---",
    "eln_type: project",
    "id: PRJ-002",
    "---",
    "",
    "# 旧课题",
    "",
    "## 课题背景与研究目标",
    "",
    "背景描述",
  ].join("\n");
  assert.equal(extractProjectProgress(legacyProj), "");
  const appended = updateProjectProgressSection(legacyProj, "- 2026-12-21: 新增进展", "zh");
  assert.equal(extractProjectProgress(appended), "- 2026-12-21: 新增进展");
  assert.ok(appended.includes("## 课题进展"));
  assert.ok(appended.includes("背景描述"));
});

test("experiment title + full-body content search, snippet extraction, and highlight splitting", () => {
  const exp = parseFrontmatterItem(
    "02-实验记录/EXP-001-IFN-γ诱导A549细胞PD-L1表达WB验证.md",
    "EXP-001-IFN-γ诱导A549细胞PD-L1表达WB验证.md",
    "EXP-001-IFN-γ诱导A549细胞PD-L1表达WB验证",
    {
      eln_type: "experiment",
      id: "EXP-001",
      title: "IFN-γ诱导A549细胞PD-L1表达WB验证",
      date: "2026-12-20",
      project: "[[肿瘤免疫检查点 PD-L1 调控机制研究]]",
      stage: "正式重复验证",
      status: "completed",
      reagents: ["[[Anti-PD-L1 Rabbit mAb]]", "[[RIPA 强裂解液]]"],
      samples: ["[[SMP-001-A549细胞系P8冻存管]]"],
    }
  ) as ExperimentItem;

  const body = [
    "# IFN-γ诱导A549细胞PD-L1表达WB验证",
    "",
    "<!-- 模板注释：隐藏的占位词 SHOULD_NOT_MATCH -->",
    "",
    "## 实验目的与背景",
    "验证 20 ng/mL IFN-γ 刺激 24 h 后 A549 细胞中 PD-L1 蛋白的上调幅度。",
    "",
    "## 设备与材料清单",
    "| 类型 | 名称 | 本次用量 / 参数 |",
    "| :--- | :--- | :--- |",
    "| 试剂 | [[RIPA 强裂解液]] | 200 μL / 孔 (含 1× PMSF) |",
    "",
    "## 实验结论与下一步计划",
    "ECL 自动曝光 1.5 s 条带清晰，BCA 定量浓度 2.4 mg/mL。",
  ].join("\n");

  // HTML comments must be ignored during search
  const cleaned = stripMarkdownForSearch(body);
  assert.ok(!cleaned.includes("SHOULD_NOT_MATCH"));
  assert.equal(matchesExperimentQuery(exp, body, "SHOULD_NOT_MATCH").matched, false);

  // Title match returns matched=true without redundant body snippet
  const titleHit = matchesExperimentQuery(exp, body, "WB验证");
  assert.equal(titleHit.matched, true);
  assert.equal(titleHit.snippet, "");

  // Body content match returns matched=true with relevant snippet
  const bodyHit = matchesExperimentQuery(exp, body, "PMSF");
  assert.equal(bodyHit.matched, true);
  assert.ok(bodyHit.snippet.includes("PMSF"));

  // Multi-keyword AND search across title + body
  const comboHit = matchesExperimentQuery(exp, body, "A549 2.4 mg/mL");
  assert.equal(comboHit.matched, true);
  assert.ok(comboHit.snippet.includes("2.4 mg/mL"));

  // Non-matching multi-term query returns matched=false
  const missHit = matchesExperimentQuery(exp, body, "A549 不存在的关键词");
  assert.equal(missHit.matched, false);

  // Highlight segment splitting marks matched terms case-insensitively
  const segments = splitHighlightSegments("含 1× PMSF 裂解液", "pmsf");
  assert.deepEqual(segments, [
    { text: "含 1× ", match: false },
    { text: "PMSF", match: true },
    { text: " 裂解液", match: false },
  ]);
});
