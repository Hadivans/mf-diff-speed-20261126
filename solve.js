// Fast drop-in for makefun-diff 1.0.0: run(input) returns make.fun's own patch
// of { old, new } as one JSON string, exactly as the house baseline does.
//
// Strategy (written from the competition spec, not from the vendor code):
//  - Split each text into lines once and intern every distinct line to a small
//    integer id, so every later comparison is a single integer compare. The two
//    texts share one intern table, and a line with a trailing "\n" gets a
//    different id from the same text without one, because the two are unequal.
//  - Keep the longest common prefix, then the longest common suffix, of the
//    id sequences, exactly as the spec says.
//  - Between them run Myers's greedy search with the spec's tie-break (the
//    deletion wins when deletion and insertion reach the same point), no
//    pruning of edge diagonals, a snake after every step, stopping at the
//    first path that reaches both ends. The search stores, per edit count d,
//    the furthest old-line count reached on every diagonal (a triangular
//    Int32Array history), which the backtrack then replays to rebuild the
//    exact same edit script the greedy forward search found.
//  - Render the patch with the spec's hunk rules (3 kept lines of context,
//    runs at most 6 kept lines apart share a hunk, deletions before
//    insertions, "%" after a line that ends its text without a newline).

const CONTEXT = 3;

// Interned ids: one table per run() call, shared by both texts. Lines that end
// with "\n" live in one map, lines without one in another, so the same text
// with and without its newline interns to two different ids.
function internLines(text, mapNL, mapNoNL, nextId) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  // The last part is a line only when it is not empty (the text does not end
  // in "\n"); every part before it is a line that ends with "\n".
  const count = parts[last] === '' ? last : last + 1;
  const ids = new Int32Array(count);
  for (let i = 0; i < last; i++) {
    const s = parts[i];
    let id = mapNL.get(s);
    if (id === undefined) {
      id = nextId.value++;
      mapNL.set(s, id);
    }
    ids[i] = id;
  }
  if (parts[last] !== '') {
    const s = parts[last];
    let id = mapNoNL.get(s);
    if (id === undefined) {
      id = nextId.value++;
      mapNoNL.set(s, id);
    }
    ids[last] = id;
  }
  return { parts, ids };
}

// The edit script of the middle slices A (length N) into B (length M):
// an array of { kind: 0 keep | 1 delete | 2 insert, count } in order.
// Replays the greedy forward search's exact path via its V history.
function editRuns(A, B, N, M) {
  const maxEdit = N + M;
  // hist[d] is an Int32Array of length 2d+3: hist[d][(k + d) >> 1 + 1] is the
  // furthest old-line count x reached on diagonal k after d edits and its
  // snake, or -1 when no path of d edits reaches k. Slots 0 and 2d+2 are
  // padding that stays -1, so a read for a diagonal out of range at d-1
  // (k = -d reading k-1, or k = d reading k+1) finds -1 with no bounds
  // check. Diagonal k means x - y = k, with y the new-line count.
  const hist = new Array(maxEdit + 1);

  // d = 0: the snake from (0, 0).
  let x = 0;
  const xLimit0 = N < M ? N : M;
  while (x < xLimit0 && A[x] === B[x]) x++;
  const first = new Int32Array(3).fill(-1);
  first[1] = x;
  hist[0] = first;
  let D = -1;
  let kFinal = 0;
  if (x >= N && x >= M) {
    D = 0;
  } else {
    outer: for (let d = 1; d <= maxEdit; d++) {
      const prev = hist[d - 1];
      const cur = new Int32Array(2 * d + 3).fill(-1);
      for (let k = -d; k <= d; k += 2) {
        // The (d-1)-points on k-1 (a deletion) and k+1 (an insertion).
        const xDown = prev[((k - 1 + (d - 1)) >> 1) + 1];
        const xUp = prev[((k + 1 + (d - 1)) >> 1) + 1];
        // A move past either text's end is no candidate.
        const canRemove = xDown >= 0 && xDown < N;
        const canAdd = xUp >= 0 && xUp - (k + 1) < M;
        if (!canRemove && !canAdd) continue;
        // The candidate further into the old text, the deletion on a tie.
        const byDeletion = canRemove ? xDown : -2;
        const byInsertion = canAdd ? xUp - 1 : -2;
        let xx;
        if (byDeletion >= byInsertion) xx = xDown + 1;
        else xx = xUp;
        // The snake from (xx, xx - k): it runs while xx < N and xx - k < M.
        const xLimit = N < M + k ? N : M + k;
        while (xx < xLimit && A[xx] === B[xx - k]) xx++;
        cur[((k + d) >> 1) + 1] = xx;
        if (xx >= N && xx - k >= M) {
          D = d;
          kFinal = k;
          hist[d] = cur;
          break outer;
        }
      }
      hist[d] = cur;
    }
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack from (D, kFinal): at each d the step that reached this
  // diagonal is recomputed from hist[d-1] with the same tie-break, then
  // the snake that followed it. Segments are collected in reverse.
  const segs = []; // { kind, count } reversed: kind 0 keep, 1 delete, 2 insert
  let k = kFinal;
  for (let d = D; d >= 1; d--) {
    const prev = hist[d - 1];
    const xEnd = hist[d][((k + d) >> 1) + 1];
    const xDown = prev[((k - 1 + (d - 1)) >> 1) + 1];
    const xUp = prev[((k + 1 + (d - 1)) >> 1) + 1];
    const canRemove = xDown >= 0 && xDown < N;
    const canAdd = xUp >= 0 && xUp - (k + 1) < M;
    const byDeletion = canRemove ? xDown : -2;
    const byInsertion = canAdd ? xUp - 1 : -2;
    let xAfterEdit;
    let kind;
    if (byDeletion >= byInsertion) {
      // One old line deleted: x moves from xDown to xDown + 1, y unchanged.
      xAfterEdit = xDown + 1;
      kind = 1;
      k = k - 1;
    } else {
      // One new line inserted: x unchanged, y moves one on.
      xAfterEdit = xUp;
      kind = 2;
      k = k + 1;
    }
    const snake = xEnd - xAfterEdit;
    if (snake > 0) segs.push({ kind: 0, count: snake });
    segs.push({ kind, count: 1 });
  }
  // d = 0: the opening snake.
  const open = hist[0][1];
  if (open > 0) segs.push({ kind: 0, count: open });

  // Reverse, merging neighbours of the same kind.
  const runs = [];
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    const lastRun = runs.length > 0 ? runs[runs.length - 1] : undefined;
    if (lastRun !== undefined && lastRun.kind === s.kind) lastRun.count += s.count;
    else runs.push({ kind: s.kind, count: s.count });
  }
  return runs;
}

/** makefun-diff 1.0.0's answer for one case's input: its patch as one string. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const mapNL = new Map();
  const mapNoNL = new Map();
  const nextId = { value: 0 };
  const a = internLines(input.old, mapNL, mapNoNL, nextId);
  const b = internLines(input.new, mapNL, mapNoNL, nextId);
  const A = a.ids;
  const B = b.ids;
  const n = A.length;
  const m = B.length;

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && A[prefix] === B[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && A[n - 1 - suffix] === B[m - 1 - suffix]) suffix++;

  const runs = [];
  if (prefix > 0) runs.push({ kind: 0, count: prefix });
  const mid = editRuns(
    A.subarray(prefix, n - suffix),
    B.subarray(prefix, m - suffix),
    n - prefix - suffix,
    m - prefix - suffix,
  );
  for (const r of mid) {
    const lastRun = runs.length > 0 ? runs[runs.length - 1] : undefined;
    if (lastRun !== undefined && lastRun.kind === r.kind) lastRun.count += r.count;
    else runs.push({ kind: r.kind, count: r.count });
  }
  if (suffix > 0) {
    const lastRun = runs.length > 0 ? runs[runs.length - 1] : undefined;
    if (lastRun !== undefined && lastRun.kind === 0) lastRun.count += suffix;
    else runs.push({ kind: 0, count: suffix });
  }

  // The change runs: each a stretch of deletions and insertions between two
  // kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === 0) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes.length > 0 ? changes[changes.length - 1] : undefined;
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === 1) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.length > 0 ? hunks[hunks.length - 1] : undefined;
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  // The patch. A line is written as its op, the line, a newline, and "%" on
  // a line of its own when the line ends its text without a newline. A line
  // has a newline exactly when its index is before the last split part.
  const aLast = a.parts.length - 1;
  const bLast = b.parts.length - 1;
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) {
        out.push('=', a.parts[at], at < aLast ? '\n' : '\n%\n');
      }
      for (let i = 0; i < c.dels; i++) {
        const idx = c.o + i;
        out.push('-', a.parts[idx], idx < aLast ? '\n' : '\n%\n');
      }
      for (let i = 0; i < c.ins; i++) {
        const idx = c.p + i;
        out.push('+', b.parts[idx], idx < bLast ? '\n' : '\n%\n');
      }
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) {
      out.push('=', a.parts[at], at < aLast ? '\n' : '\n%\n');
    }
  }
  return out.join('');
}
