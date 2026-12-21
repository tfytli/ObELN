---
eln_type: experiment
id: EXP-001
title: IFN-γ诱导A549细胞PD-L1表达WB验证
date: 2026-12-20
project: "[[肿瘤免疫检查点 PD-L1 调控机制研究]]"
stage: 正式重复验证
status: completed
outcome: expected
locked: false
completed_at: 2026-12-20
revised_at: ""
parent_experiment: ""
equipments:
  - "[[Bio-Rad ChemiDoc MP 化学发光成像系统]]"
protocols:
  - "[[Western Blot 标准免疫印迹步骤]]"
reagents:
  - "[[Anti-PD-L1 Rabbit mAb]]"
  - "[[Anti-GAPDH Rabbit mAb]]"
  - "[[RIPA 强裂解液]]"
samples:
  - "[[SMP-001-A549细胞系P8冻存管]]"
output_samples:
  - "[[SMP-002-A549-IFNg刺激总蛋白裂解液]]"
tags:
  - eln/experiment
---

# EXP-001 · IFN-γ诱导A549细胞PD-L1表达WB验证

## 实验目的与假设

验证 20 ng/mL IFN-γ 刺激 24 h 后 A549 细胞 PD-L1 总蛋白显著上调，并建立阳性对照蛋白裂解液样本入库。

## 设备与材料清单

| 类型 | 名称 | 批号 / 型号快照 | 本次用量 / 参数 | 备注 |
| :--- | :--- | :--- | :--- | :--- |
| 设备 | [[Bio-Rad ChemiDoc MP 化学发光成像系统]] | ChemiDoc MP · BR-731BR04219 | ECL 自动曝光 1.5 s | 背景干净 |
| 抗体 | [[Anti-PD-L1 Rabbit mAb]] | Cell Signaling Technology #13684 · Lot#18 · RRID:AB_2687655 | WB 1:1000 | 4℃ 过夜孵育 |
| 抗体 | [[Anti-GAPDH Rabbit mAb]] | Abclonal #A23108 · Lot#3560912001 · RRID:AB_2769509 | WB 1:5000 | 内参条带均一 |
| 试剂 | [[RIPA 强裂解液]] | Beyotime #P0013B · Lot#0918262610 | 200 μL / 孔 | 含 1× PMSF |
| 输入样本 | [[SMP-001-A549细胞系P8冻存管]] | 细胞株 (Cell Line) · P8 | 6 孔板 3×10^5 cells/孔 | 复苏后传代 1 次 |

## 实验步骤与过程记录

<!-- 可点击顶部操作栏 [+ 步骤] 一键展开标准 SOP 快照，或直接记录实验操作过程 -->

### 实验步骤：[[Western Blot 标准免疫印迹步骤]]
> [!quote] 引用自标准步骤 [[Western Blot 标准免疫印迹步骤]]（PRT-001 · 快照日期：2026-12-20）— 日后修改公共步骤库不会篡改本实验历史记录

1. [x] **裂解与蛋白定量**：收集细胞沉淀加入含 1× PMSF 的 RIPA 裂解液，冰上裂解 20 min；12,000 × g 4℃ 离心 15 min 取上清，BCA 法测定浓度。
2. [x] **变性与 SDS-PAGE 电泳**：每孔上样 20 μg 总蛋白，95℃ 变性 10 min；80 V 跑浓缩胶 30 min，120 V 跑分离胶 60 min。
3. [x] **湿法转膜**：PVDF 膜甲醇活化 1 min，冰浴 300 mA 恒流转膜 90 min。
4. [x] **封闭与一抗孵育**：5% 脱脂奶粉室温封闭 1 h；一抗 4℃ 摇床孵育过夜。
5. [x] **二抗孵育与化学发光显影**：TBST 洗膜 3 × 10 min，HRP 二抗室温孵育 1 h，ECL 显影保存原始 `.scn` 与导出 `.tif` 结果图。


## 结果与数据分析

<!-- 分析处理后的结果图片（电泳图、柱状图、显微图等）或汇总表格可直接粘贴在此处 -->

## 原始数据归档

<!-- 点击顶部 [+ 原始数据] 以非嵌入链接形式关联本地/共享盘大文件 (file://) 或库内归档原始数据 -->
- 📄 [20261220_ChemiDoc_PDL1_Raw.scn](file:///Volumes/LabNAS/RawData/WB/20261220_ChemiDoc_PDL1_Raw.scn) — ChemiDoc 下机原始未裁剪多帧文件

## 实验产出样本
- [[SMP-002-A549-IFNg刺激总蛋白裂解液]] (2.4 mg/mL, 分装 3 管) — 衍生自: [[SMP-001-A549细胞系P8冻存管]]


## 实验结论与下一步计划

- 
