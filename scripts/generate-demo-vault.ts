import fs from "fs";
import path from "path";
import {
  buildDashboardMarkdown,
  buildEquipmentMarkdown,
  buildExperimentMarkdown,
  buildProjectMarkdown,
  buildProtocolMarkdown,
  buildReagentMarkdown,
  buildSampleMarkdown,
} from "../src/core/templates.ts";
import {
  appendBulletToSection,
  appendRowsToMaterialsTable,
  insertProtocolIntoExperiment,
} from "../src/core/markdownSync.ts";

const vaultRoot = path.join(process.cwd(), "examples", "ObELN-Demo-Vault");

function writeVaultFile(relPath: string, content: string): void {
  const full = path.join(vaultRoot, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

// 0. Obsidian community plugin activation config
writeVaultFile(".obsidian/community-plugins.json", JSON.stringify(["obeln"], null, 2) + "\n");

// 1. Dashboard
writeVaultFile("00-看板/看板.md", buildDashboardMarkdown("zh"));

// 2. Manual / Datasheet sample in Vault
const manualRel = "99-附件/说明书/ABclonal_A23108_Datasheet.md";
writeVaultFile(
  manualRel,
  [
    "# ABclonal Cat. No. A23108 Datasheet (Anti-GAPDH Rabbit mAb)",
    "",
    "- **Vendor**: ABclonal, Woburn, MA, USA",
    "- **Catalog No.**: A23108",
    "- **RRID**: RRID:AB_2769509",
    "- **Host / Clonality**: Rabbit Monoclonal (Clone ARC5118-01)",
    "- **Verified Reactivity**: Human, Mouse, Rat",
    "- **Tested Applications & Recommended Dilutions**:",
    "  - **WB**: 1:2000 – 1:10000",
    "  - **IHC-P**: 1:100 – 1:500",
    "  - **IF/ICC**: 1:100 – 1:400",
    "  - **FC**: 1:100",
    "- **Storage**: -20℃ in 50% glycerol buffer. Avoid repeated freeze-thaw cycles.",
  ].join("\n")
);

// 3. Equipment
writeVaultFile(
  "03-设备/Bio-Rad ChemiDoc MP 化学发光成像系统.md",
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
    location: "B305 分子生物学暗室",
    status: "normal",
    notes: "- 化学发光拍摄使用 Signal Accumulation Mode (SAM)；荧光多通道使用预置 StarBright 程序。",
    lang: "zh",
  })
);

writeVaultFile(
  "03-设备/BD FACSCelesta 流式细胞仪.md",
  buildEquipmentMarkdown({
    id: "EQP-002",
    name: "BD FACSCelesta 流式细胞仪",
    category: "细胞分析仪器",
    manufacturer: "BD Biosciences",
    city: "San Jose, CA",
    country: "USA",
    model: "FACSCelesta",
    serialNo: "BD-2024-9910",
    productUrl: "https://www.bdbiosciences.com/",
    location: "B308 流式细胞公共平台",
    status: "maintenance",
    notes: "- 当前正在进行 CS&T 微球激光光路年度校准，看板自动触发维护预警。",
    lang: "zh",
  })
);

// 4. Protocols (SOPs)
const wbSop = [
  "1. [ ] **裂解与蛋白定量**：收集细胞沉淀加入含 1× PMSF 的 RIPA 裂解液，冰上裂解 20 min；12,000 × g 4℃ 离心 15 min 取上清，BCA 法测定浓度。",
  "2. [ ] **变性与 SDS-PAGE 电泳**：每孔上样 20 μg 总蛋白，95℃ 变性 10 min；80 V 跑浓缩胶 30 min，120 V 跑分离胶 60 min。",
  "3. [ ] **湿法转膜**：PVDF 膜甲醇活化 1 min，冰浴 300 mA 恒流转膜 90 min。",
  "4. [ ] **封闭与一抗孵育**：5% 脱脂奶粉室温封闭 1 h；一抗 4℃ 摇床孵育过夜。",
  "5. [ ] **二抗孵育与化学发光显影**：TBST 洗膜 3 × 10 min，HRP 二抗室温孵育 1 h，ECL 显影保存原始 `.scn` 与导出 `.tif` 结果图。",
].join("\n");

writeVaultFile(
  "04-步骤/Western Blot 标准免疫印迹步骤.md",
  buildProtocolMarkdown({
    id: "PRT-001",
    name: "Western Blot 标准免疫印迹步骤",
    category: "蛋白检测",
    duration: "1.5 天",
    updatedAt: "2026-12-15",
    stepsBody: wbSop,
    lang: "zh",
  })
);

writeVaultFile(
  "04-步骤/流式细胞术表面抗原染色标准步骤.md",
  buildProtocolMarkdown({
    id: "PRT-002",
    name: "流式细胞术表面抗原染色标准步骤",
    category: "流式分析",
    duration: "2.5 小时",
    updatedAt: "2026-12-18",
    stepsBody: [
      "1. [ ] **单细胞悬液制备**：胰酶轻柔消化收集细胞，PBS 洗涤 2 次，调整细胞密度至 1×10^6 cells/100 μL。",
      "2. [ ] **死活染料与 Fc 封闭**：冰上避光孵育 Zombie NIR 死活染料 15 min，加入 Fc Blocker 封闭 10 min。",
      "3. [ ] **表面抗体孵育**：按推荐稀释比加入荧光直标一抗（设置同型对照与单阳管），4℃ 避光孵育 30 min。",
      "4. [ ] **洗涤上机**：FACS Buffer 洗涤 2 次，300 μL 重悬过 300 目筛网，上机采集不少于 10,000 个活细胞事件。",
    ].join("\n"),
    lang: "zh",
  })
);

// 5. Reagents & Antibodies
writeVaultFile(
  "05-试剂及样本/试剂/Anti-GAPDH Rabbit mAb.md",
  buildReagentMarkdown({
    id: "RGT-001",
    name: "Anti-GAPDH Rabbit mAb",
    subtype: "antibody",
    category: "内参一抗",
    vendor: "Abclonal",
    city: "MA",
    country: "USA",
    catNo: "A23108",
    lotNo: "3560912001",
    rrid: "RRID:AB_2769509",
    productUrl: "https://abclonal.com/catalog-antibodies/GAPDH",
    datasheetFile: manualRel,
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
    notes: "- 条带单一清晰（36 kDa），A549 与小鼠组织实测 WB 1:5000 曝光 1 s 即可饱和。",
    lang: "zh",
  })
);

writeVaultFile(
  "05-试剂及样本/试剂/Anti-PD-L1 Rabbit mAb.md",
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
    productUrl:
      "https://www.cellsignal.com/products/primary-antibodies/pd-l1-e1l3n-xp-rabbit-mab/13684",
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
    notes: "- 糖基化条带位于 45–55 kDa 区间；当前管仅剩约 15 μL，已在看板触发偏低与临期预警。",
    lang: "zh",
  })
);

writeVaultFile(
  "05-试剂及样本/试剂/RIPA 强裂解液.md",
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
    notes: "- 使用前按 1:100 现加 PMSF 蛋白酶抑制剂。",
    lang: "zh",
  })
);

// 6. Project
const projTitle = "肿瘤免疫检查点 PD-L1 调控机制研究";
writeVaultFile(
  `01-课题/${projTitle}.md`,
  buildProjectMarkdown({
    id: "PRJ-001",
    title: projTitle,
    status: "active",
    lead: "Liang",
    startDate: "2026-12-01",
    stages: ["预实验摸索", "条件优化", "正式重复验证"],
    description:
      "系统评估候选小分子抑制剂对人非小细胞肺癌 A549 细胞中 IFN-γ 诱导的 PD-L1 总蛋白及细胞膜表面丰度的调控作用。",
    lang: "zh",
  })
);

// 7. Samples & Experiments
const smp1 = "SMP-001-A549细胞系P8冻存管";
const smp2 = "SMP-002-A549-IFNg刺激总蛋白裂解液";
const exp1Base = "EXP-001-IFN-γ诱导A549细胞PD-L1表达WB验证";
const exp2Base = "EXP-002-候选化合物抑制PD-L1剂量梯度实验";
const exp3Base = "EXP-003-流式细胞术检测细胞表面PD-L1丰度";

writeVaultFile(
  `05-试剂及样本/样本/${smp1}.md`,
  buildSampleMarkdown({
    id: "SMP-001",
    name: "A549细胞系P8冻存管",
    sampleType: "细胞株 (Cell Line)",
    createdDate: "2026-12-10",
    spec: "1×10^6 cells/管",
    storageTemp: "LN2",
    location: "液氮罐 2号提篮 B3冻存盒",
    stockStatus: "sufficient",
    notes: "- STR 鉴定通过，支原体检测阴性（2026-12-09）。",
    lang: "zh",
  })
);

let exp1Md = buildExperimentMarkdown({
  id: "EXP-001",
  title: "IFN-γ诱导A549细胞PD-L1表达WB验证",
  date: "2026-12-20",
  projectBasename: projTitle,
  stage: "正式重复验证",
  status: "completed",
  outcome: "expected",
  equipments: ["Bio-Rad ChemiDoc MP 化学发光成像系统"],
  protocols: ["Western Blot 标准免疫印迹步骤"],
  reagents: ["Anti-PD-L1 Rabbit mAb", "Anti-GAPDH Rabbit mAb", "RIPA 强裂解液"],
  samples: [smp1],
  objective:
    "验证 20 ng/mL IFN-γ 刺激 24 h 后 A549 细胞 PD-L1 总蛋白显著上调，并建立阳性对照蛋白裂解液样本入库。",
  lang: "zh",
});
exp1Md = exp1Md
  .replace('completed_at: ""', "completed_at: 2026-12-20")
  .replace("output_samples: []", `output_samples:\n  - "[[${smp2}]]"`);
exp1Md = appendRowsToMaterialsTable(
  exp1Md,
  [
    {
      categoryLabel: "设备",
      itemKind: "equipment",
      wikiTarget: "Bio-Rad ChemiDoc MP 化学发光成像系统",
      displayName: "Bio-Rad ChemiDoc MP 化学发光成像系统",
      snapshotInfo: "ChemiDoc MP · BR-731BR04219",
      amountOrParam: "ECL 自动曝光 1.5 s",
      note: "背景干净",
    },
    {
      categoryLabel: "抗体",
      itemKind: "reagent",
      wikiTarget: "Anti-PD-L1 Rabbit mAb",
      displayName: "Anti-PD-L1 Rabbit mAb",
      snapshotInfo: "Cell Signaling Technology #13684 · Lot#18 · RRID:AB_2687655",
      amountOrParam: "WB 1:1000",
      note: "4℃ 过夜孵育",
    },
    {
      categoryLabel: "抗体",
      itemKind: "reagent",
      wikiTarget: "Anti-GAPDH Rabbit mAb",
      displayName: "Anti-GAPDH Rabbit mAb",
      snapshotInfo: "Abclonal #A23108 · Lot#3560912001 · RRID:AB_2769509",
      amountOrParam: "WB 1:5000",
      note: "内参条带均一",
    },
    {
      categoryLabel: "试剂",
      itemKind: "reagent",
      wikiTarget: "RIPA 强裂解液",
      displayName: "RIPA 强裂解液",
      snapshotInfo: "Beyotime #P0013B · Lot#0918262610",
      amountOrParam: "200 μL / 孔",
      note: "含 1× PMSF",
    },
    {
      categoryLabel: "输入样本",
      itemKind: "sample",
      wikiTarget: smp1,
      displayName: smp1,
      snapshotInfo: "细胞株 (Cell Line) · P8",
      amountOrParam: "6 孔板 3×10^5 cells/孔",
      note: "复苏后传代 1 次",
    },
  ],
  "zh"
);
exp1Md = insertProtocolIntoExperiment(
  exp1Md,
  "Western Blot 标准免疫印迹步骤",
  "PRT-001",
  wbSop.replace(/\[ \]/g, "[x]"),
  "snapshot",
  "zh",
  "2026-12-20"
);
exp1Md = appendBulletToSection(
  exp1Md,
  ["原始数据归档"],
  "原始数据归档",
  "- 📄 [20261220_ChemiDoc_PDL1_Raw.scn](file:///Volumes/LabNAS/RawData/WB/20261220_ChemiDoc_PDL1_Raw.scn) — ChemiDoc 下机原始未裁剪多帧文件"
);
exp1Md = appendBulletToSection(
  exp1Md,
  ["实验产出样本"],
  "实验产出样本",
  `- [[${smp2}]] (2.4 mg/mL, 分装 3 管) — 衍生自: [[${smp1}]]`
);
writeVaultFile(`02-实验记录/${exp1Base}.md`, exp1Md);

writeVaultFile(
  `05-试剂及样本/样本/${smp2}.md`,
  buildSampleMarkdown({
    id: "SMP-002",
    name: "A549-IFNg刺激总蛋白裂解液",
    sampleType: "蛋白裂解液 (Protein Lysate)",
    sourceExperimentBasename: exp1Base,
    parentSampleBasenames: [smp1],
    createdDate: "2026-12-20",
    spec: "2.4 mg/mL (剩余 120 μL)",
    storageTemp: "-80℃",
    location: "B302 -80℃超低温冰箱 3层蛋白盒1",
    stockStatus: "sufficient",
    notes: "- BCA 标曲 R² = 0.9992，测定浓度 2.4 mg/mL，可作为后续 WB 阳性对照内标。",
    lang: "zh",
  })
);

writeVaultFile(
  `02-实验记录/${exp2Base}.md`,
  buildExperimentMarkdown({
    id: "EXP-002",
    title: "候选化合物抑制PD-L1剂量梯度实验",
    date: "2026-12-21",
    projectBasename: projTitle,
    stage: "条件优化",
    status: "in_progress",
    outcome: "pending",
    parentExperimentBasename: exp1Base,
    equipments: ["Bio-Rad ChemiDoc MP 化学发光成像系统"],
    protocols: ["Western Blot 标准免疫印迹步骤"],
    reagents: ["Anti-PD-L1 Rabbit mAb", "Anti-GAPDH Rabbit mAb", "RIPA 强裂解液"],
    samples: [smp1, smp2],
    objective: "设置 0, 0.5, 1, 5, 10 μM 五个浓度梯度，检测化合物对 PD-L1 的剂量依赖性下调曲线。",
    lang: "zh",
  })
);

writeVaultFile(
  `02-实验记录/${exp3Base}.md`,
  buildExperimentMarkdown({
    id: "EXP-003",
    title: "流式细胞术检测细胞表面PD-L1丰度",
    date: "2026-12-22",
    projectBasename: projTitle,
    stage: "正式重复验证",
    status: "planned",
    outcome: "pending",
    equipments: ["BD FACSCelesta 流式细胞仪"],
    protocols: ["流式细胞术表面抗原染色标准步骤"],
    reagents: ["Anti-PD-L1 Rabbit mAb"],
    samples: [smp1],
    objective: "待流式细胞仪维护校准完成后，定量检测活细胞膜表面 PD-L1 MFI 变化。",
    lang: "zh",
  })
);

console.log("Demo Vault generated at:", vaultRoot);
