# diff-speed v3 — HANDOFF

比賽：make.fun `diff-speed-01-run-20261126`（截止 2026-11-29 14:07 台灣）
工作目錄：`~/workspace/makefun/diff-speed-v3/`
HEAD：`b44348982739f2bf3acde19fdb418398d615df4e`
歷史：`1afdc8a` anchor (drand round 34322549) → `e75821e` LICENSE MIT → `c10254f` LICENSE holder Yumin → `b443489` 程式碼

## 本版做法

照主線逐行對照原版 makefun-diff 1.0.0 後定版的精確規格實作：

- `solve.js`：TOKENIZE（以 '\n' 切行、尾段無換行也是一行）；PATCH 先裁共同前綴／後綴，中段跑 SEARCH。
- SEARCH 語意逐步照規格：位置為「最後吃掉的 index」、對角線 k = oldPos − newPos；每步先比 `byDel = rem.oldPos + 1` 與 `byIns = add.oldPos`，`byDel >= byIns` 選刪除；canAdd 用 `add.oldPos − k < m` 判定；extractCommon 把共同行跟到底；k 迴圈內每個候選算完立刻查是否到達雙邊結尾。
- 效能作法：每層只存 V 陣列（Int32Array，每對角線一個 oldPos），回溯時由存下的 V 值逐步重算同一條選擇規則重建 runs——語意與存完整 path 鏈等價，記憶體從 O(D²) 節點降到 O(D²) 個 int32（練習組 D≈3.8k 時約 58MB）。中段完全無共同行時直接全刪全加（patch 結果相同）。
- `run(input)` 回傳**原始 patch 文字**（v1 的錯誤就是多包一層 JSON.stringify，本版已改）。
- `main.ts`：開頭以 `node:v8` 的 `setFlagsFromString('--no-incremental-marking')` 後動態 import solve.js；讀 MAKEFUN_INPUT_DIR→/input 的 cases.json、逐題 try/catch、raw 字串陣列 JSON.stringify 寫 answers.json、任何情況 exit 0。
- `package.json`：`{"type":"module"}`，讓 solve.js 以 ES module 載入。

## 驗證結果（2026-11-27，測試 harness 在 /tmp/diff6-tests/ 與 /tmp/sim-diff6/）

- (a) 原始文字斷言：10 個手測 case，run() 首字元皆為 'm'（非 '"'），applier 全數回放還原；與參考實作逐字相同。
- (b) Differential fuzz：**3,121 例全數 byte-for-byte 全等**（對照自寫的慢速參考實作：照規格存完整 path 鏈、無捷徑）。case 含重複行、空文字、無尾換行、\r\n、unicode、完全相同、全不同、雙行字母表大量平局情境、中型（100–800 行）變異。
- (c) Patch 回放：fuzz 3,121 例全數經獨立 applier（解析 header／hunk／% 標記並核對刪除・保留行內容與計數）還原 `new`。
- (d) 基準（本機中位數）：5k/1% 3.2ms（參考 3.5ms，1.07×）；20k/1% 20.3ms（參考 22.1ms，1.09×；v2 絕對值約 21ms）；50k/0.5% 33.0ms（參考 47.8ms，1.45×；v2 約 41ms）；20k/10% 304ms；5k/50% 401ms；25k/約15%（練習組規模）約 1,032ms/題，60 秒上限內安全；20k 全同 4.9ms。
- (e) Driver 模擬：/tmp/sim-diff6/{bot,input,output}，bot 唯讀、env 只給 MAKEFUN_INPUT_DIR／MAKEFUN_OUTPUT_DIR、無 argv → exit 0；answers 長度／順序與 cases 一致、每題等於直接呼叫 run()、連跑兩次 byte 相同；空 cases.json → exit 0 且寫出 `[]`。
- **官方練習組逐字比對：由主線執行**（本 builder 未碰 kit 目錄）。

## 待主線接手

練習組比對 → 建 GitHub repo → push → bundle → 投稿（截止 2026-11-29 14:07 台灣）。本 builder 未建 repo、未 push、未投稿。
