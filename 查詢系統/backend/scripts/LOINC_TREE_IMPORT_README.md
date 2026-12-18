# LOINC 分類樹重寫：需要的資料與檔案

## MongoDB
- `search_system_db.loinc`
  - 用途：LOINC 主表，提供搜尋與明細，也提供 `class / system / method` 樹的來源。

## 官方檔案
### 1. Component tree
- 檔案：`Loinc_2.82_Export_*.zip`
- 內部 CSV：`Loinc_2.82_Export_*.csv`
- 需要欄位：`Id`, `ParentId`, `Level`, `Code`, `Sequence`, `CodeText`

### 2. Component By System tree
- 檔案：`Loinc_2.82.zip`
- 內部 CSV：`AccessoryFiles/ComponentHierarchyBySystem/ComponentHierarchyBySystem.csv`
- 需要欄位：`PATH_TO_ROOT`, `SEQUENCE`, `IMMEDIATE_PARENT`, `CODE`, `CODE_TEXT`

### 3. Document Ontology tree
- 檔案：`Loinc_2.82.zip`
- 內部 CSV：`AccessoryFiles/DocumentOntology/DocumentOntology.csv`
- 需要欄位：`LoincNumber`, `PartNumber`, `PartTypeName`, `PartSequenceOrder`, `PartName`

### 4. Panels tree
- 檔案：`Loinc_2.82.zip`
- 內部 CSV：`AccessoryFiles/PanelsAndForms/PanelsAndForms.csv`
- 需要欄位：`ParentLoinc`, `ParentName`, `ID`, `SEQUENCE`, `Loinc`, `LoincName`

### 5. Class / System / Method trees
- 資料來源：MongoDB 的 `search_system_db.loinc`
- 需要欄位：
  - `LOINC_NUM` / `loinc_num`
  - `CLASS` / `class`
  - `SYSTEM` / `system`
  - `METHOD_TYP` / `method_typ`
  - `SHORTNAME` / `shortname` / `LONG_COMMON_NAME` / `COMPONENT`

## 匯入順序
1. 先把官方 `Loinc.csv` 匯入 `search_system_db.loinc`
2. 執行 `import_loinc_tree_nodes.js`
3. 再執行 `import_loinc_tree_map.js`

## 產出 collection
- `loinc_tree_nodes`
- `loinc_tree_map`
