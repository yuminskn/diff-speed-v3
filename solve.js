// diff-speed v3 — a faster drop-in for makefun-diff 1.0.0.
//
// run(input) returns makefun-diff 1.0.0's own patch of input { old, new },
// as the raw patch text (one string, NOT JSON-encoded).
//
// The diff search reproduces makefun-diff's greedy Myers walk exactly:
// deletion is preferred on ties by comparing the deletion candidate's
// resulting oldPos against the insertion candidate's oldPos, common runs
// are followed fully after every step, and the first path that reaches
// both ends wins. To keep memory bounded the search stores only the V
// array (one oldPos per diagonal) of every level; the winning path is
// then reconstructed backwards, recomputing the same choice rule from
// the stored V values at each level, which yields the identical runs.

const KEEP = 0;
const DEL = 1;
const INS = 2;
const EMPTY = -2; // V-slot sentinel: no path on this diagonal

/** Split a text into lines: cut after every '\n'; a trailing part with
 *  no '\n' is a line of its own; "" has no lines. */
function tokenize(text) {
  const parts = text.split('\n');
  const lines = [];
  for (let i = 0; i < parts.length - 1; i++) lines.push(parts[i] + '\n');
  const last = parts[parts.length - 1];
  if (last !== '') lines.push(last);
  return lines;
}

/** The greedy search over the middle segments A (old) and B (new).
 *  Returns the run list [{ kind, count }] in forward order. */
function searchMiddle(A, B) {
  const n = A.length;
  const m = B.length;
  if (n === 0) return m === 0 ? [] : [{ kind: INS, count: m }];
  if (m === 0) return [{ kind: DEL, count: n }];

  // No common line at all: the search's patch is delete-all + insert-all.
  {
    const inB = new Set(B);
    let any = false;
    for (let i = 0; i < n; i++) {
      if (inB.has(A[i])) { any = true; break; }
    }
    if (!any) return [{ kind: DEL, count: n }, { kind: INS, count: m }];
  }

  // levels[d] = Int32Array of oldPos per diagonal k (slot k + d),
  // taken after that step's common run has been followed.
  const levels = [];

  // Level 0: the empty path on diagonal 0, common run followed.
  let level0 = new Int32Array(1);
  {
    let op = -1;
    let np = -1;
    while (np + 1 < m && op + 1 < n && A[op + 1] === B[np + 1]) { op++; np++; }
    level0[0] = op;
    levels.push(level0);
    if (op + 1 >= n && np + 1 >= m) {
      return op >= 0 ? [{ kind: KEEP, count: op + 1 }] : [];
    }
  }

  let finalD = -1;
  let finalK = 0;
  let finalOld = -1;

  for (let d = 1; d <= n + m; d++) {
    const prev = levels[d - 1];
    const prevLen = prev.length;
    const cur = new Int32Array(2 * d + 1).fill(EMPTY);
    for (let k = -d; k <= d; k += 2) {
      const remIdx = k + d - 2; // prev slot of diagonal k - 1
      const addIdx = k + d;     // prev slot of diagonal k + 1
      const rem = remIdx >= 0 && remIdx < prevLen ? prev[remIdx] : EMPTY;
      const add = addIdx >= 0 && addIdx < prevLen ? prev[addIdx] : EMPTY;
      const canRem = rem !== EMPTY && rem + 1 < n;
      const canAdd = add !== EMPTY && add - k < m;
      if (!canRem && !canAdd) continue;
      const byDel = canRem ? rem + 1 : -2;
      const byIns = canAdd ? add : -2;
      let curOld = byDel >= byIns ? rem + 1 : add;
      // Follow the run of equal lines fully.
      let newPos = curOld - k;
      while (newPos + 1 < m && curOld + 1 < n && A[curOld + 1] === B[newPos + 1]) {
        curOld++;
        newPos++;
      }
      cur[k + d] = curOld;
      if (curOld + 1 >= n && newPos + 1 >= m) {
        finalD = d;
        finalK = k;
        finalOld = curOld;
        break;
      }
    }
    levels.push(cur);
    if (finalD >= 0) break;
  }

  if (finalD < 0) {
    // Unreachable for a well-formed search (a path always exists by
    // d = n + m); stay safe rather than crash.
    return [{ kind: DEL, count: n }, { kind: INS, count: m }];
  }

  // Backtrack from the winning state, recomputing the choice rule from
  // the stored V values. Runs are collected in reverse order.
  const rev = [];
  let d = finalD;
  let k = finalK;
  let oldPos = finalOld;
  while (d > 0) {
    const prev = levels[d - 1];
    const prevLen = prev.length;
    const remIdx = k + d - 2;
    const addIdx = k + d;
    const rem = remIdx >= 0 && remIdx < prevLen ? prev[remIdx] : EMPTY;
    const add = addIdx >= 0 && addIdx < prevLen ? prev[addIdx] : EMPTY;
    const canRem = rem !== EMPTY && rem + 1 < n;
    const canAdd = add !== EMPTY && add - k < m;
    const byDel = canRem ? rem + 1 : -2;
    const byIns = canAdd ? add : -2;
    let prevOld;
    let editKind;
    let prevK;
    if (byDel >= byIns) {
      prevOld = rem;
      editKind = DEL;
      prevK = k - 1;
    } else {
      prevOld = add;
      editKind = INS;
      prevK = k + 1;
    }
    const afterEdit = editKind === DEL ? prevOld + 1 : prevOld;
    const common = oldPos - afterEdit;
    if (common > 0) rev.push({ kind: KEEP, count: common });
    rev.push({ kind: editKind, count: 1 });
    oldPos = prevOld;
    k = prevK;
    d--;
  }
  // Level 0's common run (oldPos is now the level-0 V value).
  if (oldPos + 1 > 0) rev.push({ kind: KEEP, count: oldPos + 1 });
  rev.reverse();

  // Merge adjacent runs of the same kind (the forward walk merges an
  // edit into a same-kind tail run; zero-length common runs vanish).
  const runs = [];
  for (const r of rev) {
    const last = runs[runs.length - 1];
    if (last && last.kind === r.kind) last.count += r.count;
    else runs.push({ kind: r.kind, count: r.count });
  }
  return runs;
}

/** Build makefun-diff's patch text for the token arrays A (old) and
 *  B (new): trim the common prefix and suffix, search the middle, then
 *  group the runs into changes and hunks and print them. */
function buildPatch(A, B) {
  const n = A.length;
  const m = B.length;

  let prefix = 0;
  const minLen = Math.min(n, m);
  while (prefix < minLen && A[prefix] === B[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < n - prefix &&
    suffix < m - prefix &&
    A[n - 1 - suffix] === B[m - 1 - suffix]
  ) {
    suffix++;
  }

  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  const midRuns = searchMiddle(
    A.slice(prefix, n - suffix),
    B.slice(prefix, m - suffix),
  );
  for (const r of midRuns) runs.push(r);
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // Walk the runs into changes: a maximal run of deletions/insertions
  // with no kept line in between is one change.
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  const changes = [];
  let group = null;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      group = null;
    } else {
      if (!group || group.o + group.dels !== o || group.p + group.ins !== p) {
        group = { o, p, dels: 0, ins: 0 };
        changes.push(group);
      }
      if (r.kind === DEL) {
        group.dels += r.count;
        o += r.count;
        deleted += r.count;
      } else {
        group.ins += r.count;
        p += r.count;
        inserted += r.count;
      }
    }
  }

  // Two changes at most 6 kept lines apart (old side) share a hunk.
  const hunks = [];
  for (const ch of changes) {
    const lastHunk = hunks[hunks.length - 1];
    if (lastHunk) {
      const prev = lastHunk[lastHunk.length - 1];
      if (ch.o - (prev.o + prev.dels) <= 6) {
        lastHunk.push(ch);
        continue;
      }
    }
    hunks.push([ch]);
  }

  let out = `makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`;
  for (const hunk of hunks) {
    const first = hunk[0];
    const last = hunk[hunk.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out += `@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`;
    const emit = (op, line) => {
      out += op + line;
      if (!line.endsWith('\n')) out += '\n%\n';
    };
    let oo = oldStart;
    let pp = newStart;
    for (const ch of hunk) {
      while (oo < ch.o) { emit('=', A[oo]); oo++; pp++; }
      for (let i = 0; i < ch.dels; i++) { emit('-', A[oo]); oo++; }
      for (let i = 0; i < ch.ins; i++) { emit('+', B[pp]); pp++; }
    }
    while (oo < oldEnd) { emit('=', A[oo]); oo++; pp++; }
  }
  return out;
}

/** makefun-diff 1.0.0's answer for one case's input { old, new }:
 *  the patch text itself, as one string. */
export function run(input) {
  const A = tokenize(input.old);
  const B = tokenize(input.new);
  return buildPatch(A, B);
}
