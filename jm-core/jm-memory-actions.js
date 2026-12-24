/* Goldy AI · Autonomous Core JM V1.0 — Standardized AI Memory Action Interface
 * Directly binds to the REAL Goldy Memory durable store (`goldy-memory-durable-v1` via GoldyMemoryStore)
 * and calendar bucket helper (`GoldyMemoryTime`). NEVER creates a duplicate business database.
 * Guarantees: owner check, idempotency key, anti-delete/overwrite guard, fail-closed commit receipts.
 */
(function (root) {
  'use strict';

  const ALLOWED_ACTIONS = Object.freeze([
    'create_note',
    'create_memo',
    'create_doc',
    'create_todo',
    'create_reminder',
    'query_history',
    'update_record',
    'organize_records',
    'mark_done',
    'save_teaching',
  ]);

  function normalizeRecord(n) {
    return {
      ...n,
      task: n.task === true || n.category === 'todo',
      _deleted: n._deleted === true || n.deleted === true,
    };
  }

  function createMemoryActions(opts = {}) {
    const store = opts.store || (typeof root !== 'undefined' ? root.GoldyMemoryStore : null);
    const timeCore = opts.timeCore || (typeof root !== 'undefined' ? root.GoldyMemoryTime : null);
    const learningStore = opts.learningStore || null;
    const makeId = opts.makeId || (() => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`));
    const getOwner = typeof opts.getOwner === 'function' ? opts.getOwner : () => opts.owner || null;
    const getSignal = typeof opts.getSignal === 'function' ? opts.getSignal : () => undefined;
    const legacyReader = typeof opts.legacyReader === 'function' ? opts.legacyReader : () => [];

    // Idempotency cache prevents duplicate writes on retries / double clicks.
    const processedOps = new Map();

    function requireStore() {
      if (!store || typeof store.openOwner !== 'function' || typeof store.commit !== 'function') {
        const err = new Error('GoldyMemoryStore is not mounted; refusing to create a duplicate database');
        err.code = 'MEMORY_STORE_UNAVAILABLE';
        throw err;
      }
      return store;
    }

    async function loadState(owner, signal) {
      const s = requireStore();
      const state = await s.openOwner(owner, legacyReader, signal);
      if (!state || !Array.isArray(state.notes) || !Number.isInteger(state.rev)) {
        throw new Error('Invalid Memory store state returned by openOwner');
      }
      return state;
    }

    async function commitWithReceipt(owner, expectedRev, notes, cursor, signal) {
      const s = requireStore();
      const committed = await s.commit(owner, expectedRev, notes, cursor, signal);
      if (!committed || !Number.isInteger(committed.rev) || committed.rev <= expectedRev) {
        throw new Error('Memory commit did not return a confirmed revision receipt');
      }
      return committed;
    }

    async function execute(action, params = {}, ctx = {}) {
      if (!ALLOWED_ACTIONS.includes(action)) {
        return { ok: false, committed: false, action, error: `Unsupported action: ${action}` };
      }

      const idempotencyKey = ctx.idempotencyKey || params.idempotencyKey || null;
      if (idempotencyKey && processedOps.has(idempotencyKey)) {
        return { ...processedOps.get(idempotencyKey), deduplicated: true };
      }

      const owner = ctx.owner !== undefined ? ctx.owner : getOwner();
      const signal = ctx.signal || getSignal();

      // Safety gate: never silently delete or mass-overwrite records.
      if (params.delete === true || params._deleted === true) {
        return { ok: false, committed: false, action, error: 'Deletion requires explicit user authorization in Memory UI' };
      }

      try {
        // Teaching / correction saves into independent JM learning store (not business notes)
        if (action === 'save_teaching') {
          if (!learningStore) {
            return { ok: false, committed: false, action, error: 'Learning store not mounted' };
          }
          if (params.mode === 'correction') {
            const saved = learningStore.recordCorrection({
              taskText: params.taskText || '',
              wrongOutput: params.wrongOutput || '',
              correctMethod: params.correctMethod || params.text || '',
              reason: params.reason || '',
            });
            const res = { ok: true, committed: true, action, kind: 'correction', entry: saved };
            if (idempotencyKey) processedOps.set(idempotencyKey, res);
            return res;
          }
          const saved = learningStore.teach({
            kind: params.kind || 'knowledge',
            trigger: params.trigger || params.text,
            content: params.content || params.text,
            steps: params.steps,
            topic: params.topic,
          });
          const res = { ok: true, committed: true, action, ...saved };
          if (idempotencyKey) processedOps.set(idempotencyKey, res);
          return res;
        }

        const state = await loadState(owner, signal);
        const now = Date.now();

        // Read-only query
        if (action === 'query_history') {
          const q = String(params.query || '').trim().toLowerCase();
          const cat = params.category || null;
          const bucketFilter = params.bucket || null;
          const active = state.notes.filter((n) => !n._deleted);
          const matched = active.filter((n) => {
            if (cat && n.category !== cat) return false;
            if (bucketFilter && timeCore?.bucket && timeCore.bucket(n, now, params.rule) !== bucketFilter) return false;
            if (q && !String(n.text || '').toLowerCase().includes(q)) return false;
            return true;
          }).sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
          return {
            ok: true,
            committed: false,
            action,
            owner: owner || 'guest',
            rev: state.rev,
            total: matched.length,
            records: matched.slice(0, params.limit || 20),
          };
        }

        // Create actions (note, memo, doc, todo, reminder)
        if (['create_note', 'create_memo', 'create_doc', 'create_todo', 'create_reminder'].includes(action)) {
          const text = String(params.text || '').trim();
          if (!text) return { ok: false, committed: false, action, error: 'Record text cannot be empty' };
          const categoryMap = {
            create_note: params.category || 'note',
            create_memo: 'memo',
            create_doc: 'doc',
            create_todo: 'todo',
            create_reminder: 'reminder',
          };
          const record = normalizeRecord({
            id: params.id || makeId(),
            text,
            category: categoryMap[action],
            task: action === 'create_todo' || action === 'create_reminder' || params.task === true,
            completed: false,
            due: params.due || undefined,
            dueTime: params.dueTime || undefined,
            title: params.title || undefined,
            created: now,
            updated: now,
            _source: 'jm-autonomous-v1',
          });
          // Clean undefined optional fields to keep IndexedDB payloads tidy
          for (const k of Object.keys(record)) if (record[k] === undefined) delete record[k];

          const nextNotes = [...state.notes, record];
          const committed = await commitWithReceipt(owner, state.rev, nextNotes, state.cursor, signal);
          const res = {
            ok: true,
            committed: true,
            action,
            owner: owner || 'guest',
            rev: committed.rev,
            record,
          };
          if (idempotencyKey) processedOps.set(idempotencyKey, res);
          return res;
        }

        // Update existing record (requires explicit id; never silently overwrites unrelated records)
        if (action === 'update_record') {
          const targetId = params.id;
          if (!targetId) return { ok: false, committed: false, action, error: 'update_record requires explicit record id' };
          const idx = state.notes.findIndex((n) => n.id === targetId && !n._deleted);
          if (idx === -1) return { ok: false, committed: false, action, error: `Record not found: ${targetId}` };
          const prev = state.notes[idx];
          const updated = normalizeRecord({
            ...prev,
            text: params.text !== undefined ? String(params.text).trim() : prev.text,
            category: params.category !== undefined ? params.category : prev.category,
            due: params.due !== undefined ? params.due : prev.due,
            dueTime: params.dueTime !== undefined ? params.dueTime : prev.dueTime,
            updated: now,
          });
          const nextNotes = state.notes.slice();
          nextNotes[idx] = updated;
          const committed = await commitWithReceipt(owner, state.rev, nextNotes, state.cursor, signal);
          const res = { ok: true, committed: true, action, rev: committed.rev, record: updated };
          if (idempotencyKey) processedOps.set(idempotencyKey, res);
          return res;
        }

        // Mark todo/reminder done
        if (action === 'mark_done') {
          let idx = -1;
          if (params.id) {
            idx = state.notes.findIndex((n) => n.id === params.id && !n._deleted);
          } else if (params.query) {
            const q = String(params.query).trim().toLowerCase();
            idx = state.notes.findIndex((n) => !n._deleted && !n.completed && String(n.text || '').toLowerCase().includes(q));
          }
          if (idx === -1) return { ok: false, committed: false, action, error: 'No matching active record found to mark done' };
          const updated = { ...state.notes[idx], completed: true, completedAt: now, updated: now };
          const nextNotes = state.notes.slice();
          nextNotes[idx] = updated;
          const committed = await commitWithReceipt(owner, state.rev, nextNotes, state.cursor, signal);
          const res = { ok: true, committed: true, action, rev: committed.rev, record: updated };
          if (idempotencyKey) processedOps.set(idempotencyKey, res);
          return res;
        }

        // Organize & classify records into categories (additive classification, never deletes text)
        if (action === 'organize_records') {
          const classifyFn = params.classifyFn || ((txt) => {
            if (/提醒|remind/i.test(txt)) return 'reminder';
            if (/待办|todo|任务|task/i.test(txt)) return 'todo';
            if (/文档|报告|方案|doc/i.test(txt)) return 'doc';
            if (/学习|英语|study|english/i.test(txt)) return 'study';
            if (/买|购物|buy|shop/i.test(txt)) return 'shopping';
            return 'note';
          });
          let changed = 0;
          const counts = {};
          const nextNotes = state.notes.map((n) => {
            if (n._deleted) return n;
            const cat = n.category || classifyFn(n.text || '');
            counts[cat] = (counts[cat] || 0) + 1;
            if (!n.category) {
              changed++;
              return normalizeRecord({ ...n, category: cat, updated: now });
            }
            return n;
          });
          if (changed === 0) {
            return { ok: true, committed: false, action, rev: state.rev, changed: 0, counts };
          }
          const committed = await commitWithReceipt(owner, state.rev, nextNotes, state.cursor, signal);
          const res = { ok: true, committed: true, action, rev: committed.rev, changed, counts };
          if (idempotencyKey) processedOps.set(idempotencyKey, res);
          return res;
        }

        return { ok: false, committed: false, action, error: 'Unhandled action' };
      } catch (err) {
        return {
          ok: false,
          committed: false,
          action,
          error: err?.message || String(err),
          code: err?.code || 'MEMORY_ACTION_FAILED',
        };
      }
    }

    return Object.freeze({ ALLOWED_ACTIONS, execute });
  }

  const api = Object.freeze({ ALLOWED_ACTIONS, createMemoryActions, normalizeRecord });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GoldyJMMemoryActions = api;
})(typeof window !== 'undefined' ? window : globalThis);
