/* Goldy AI · Autonomous Core JM V1.0 — 10-Layer Persistent Learning & Teaching Store
 * Keeps knowledge learning, rule learning, skill learning, error correction, and future LoRA weight
 * training strictly separated and account-isolated. Never creates a duplicate business notes database.
 */
(function (root) {
  'use strict';

  const DEFAULT_LAYERS = () => ({
    schema: 'goldy.jm.learning.v1',
    version: '20261224-1937',
    shortTerm: [],             // Rolling conversation context window
    longTerm: [],              // Confirmed durable facts/preferences
    knowledge: [],             // Domain knowledge items taught by user
    experience: [],            // Successful task execution traces
    skills: [],                // Reusable step-by-step procedures / templates
    behaviorRules: [],         // Explicit rules ("以后都要…", "不要…")
    errorsAndCorrections: [],  // Mistakes + user-confirmed correct methods
    teachingRecords: [],       // Raw natural-language teaching audit log
    capabilityTests: [],       // Historical benchmark run scores
    versions: [                // Core/model version registry
      { coreVersion: '20261224-1937', modelId: 'builtin-rules-v1', note: 'Phase 1 autonomous baseline', ts: Date.now() }
    ],
  });

  function tokenize(text) {
    const s = String(text || '').toLowerCase();
    const en = s.match(/[a-z0-9_]{2,}/g) || [];
    // Bigram tokens for Chinese keyword matching with zero external NLP dependency
    const zhRuns = s.match(/[\u4e00-\u9fff]+/g) || [];
    const zh = [];
    for (const run of zhRuns) {
      if (run.length === 1) zh.push(run);
      for (let i = 0; i < run.length - 1; i++) zh.push(run.slice(i, i + 2));
    }
    return new Set([...en, ...zh]);
  }

  function similarity(a, b) {
    const ta = tokenize(a);
    const tb = tokenize(b);
    if (!ta.size || !tb.size) return 0;
    let inter = 0;
    for (const tok of ta) if (tb.has(tok)) inter++;
    return inter / Math.max(ta.size, tb.size);
  }

  function storageKey(uid) {
    return uid ? `goldy.jm.learning.v1:${uid}` : 'goldy.jm.learning.v1:guest';
  }

  function createMemoryAdapter() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    };
  }

  function createLearningStore(opts = {}) {
    const storage = opts.storage
      || (typeof window !== 'undefined' && window.localStorage ? window.localStorage : createMemoryAdapter());
    const makeId = opts.makeId || (() => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `jm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`));
    const maxShortTerm = Number.isInteger(opts.maxShortTerm) ? opts.maxShortTerm : 20;

    let currentOwner = opts.owner || null;
    let state = load(currentOwner);

    function load(owner) {
      try {
        const raw = storage.getItem(storageKey(owner));
        if (!raw) return DEFAULT_LAYERS();
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return DEFAULT_LAYERS();
        return { ...DEFAULT_LAYERS(), ...parsed };
      } catch {
        return DEFAULT_LAYERS();
      }
    }

    function persist() {
      try {
        storage.setItem(storageKey(currentOwner), JSON.stringify(state));
        return true;
      } catch {
        return false;
      }
    }

    function switchOwner(owner) {
      currentOwner = owner || null;
      state = load(currentOwner);
      return getSnapshot();
    }

    function getSnapshot() {
      return JSON.parse(JSON.stringify(state));
    }

    function pushShortTerm(role, content, meta = {}) {
      const entry = { id: makeId(), role, content: String(content || ''), meta, ts: Date.now() };
      state.shortTerm.push(entry);
      if (state.shortTerm.length > maxShortTerm) state.shortTerm = state.shortTerm.slice(-maxShortTerm);
      persist();
      return entry;
    }

    function addLongTerm(fact, category = 'general', source = 'user') {
      const entry = { id: makeId(), fact: String(fact || '').trim(), category, source, ts: Date.now() };
      state.longTerm.push(entry);
      persist();
      return entry;
    }

    function teach(payload = {}) {
      const kind = ['knowledge', 'rule', 'skill', 'fact'].includes(payload.kind) ? payload.kind : 'knowledge';
      const content = String(payload.content || (Array.isArray(payload.steps) ? payload.steps.join('\n') : '')).trim();
      const trigger = String(payload.trigger || content).trim();
      if (!content) throw new Error('Teaching content is required');
      const now = Date.now();
      const audit = { id: makeId(), kind, trigger, content, source: payload.source || 'user-natural-language', verified: true, ts: now };
      state.teachingRecords.push(audit);

      let stored;
      if (kind === 'rule') {
        stored = { id: audit.id, trigger, rule: content, active: true, ts: now };
        state.behaviorRules.push(stored);
      } else if (kind === 'skill') {
        stored = {
          id: audit.id,
          name: payload.name || trigger.slice(0, 32),
          trigger,
          steps: Array.isArray(payload.steps) ? payload.steps : [content],
          ts: now,
        };
        state.skills.push(stored);
      } else if (kind === 'fact') {
        stored = { id: audit.id, fact: content, category: payload.category || 'user-taught', source: audit.source, ts: now };
        state.longTerm.push(stored);
      } else {
        stored = { id: audit.id, topic: payload.topic || trigger.slice(0, 32), trigger, content, ts: now };
        state.knowledge.push(stored);
      }
      persist();
      return { kind, entry: stored, auditId: audit.id };
    }

    function recordCorrection({ taskText, wrongOutput, correctMethod, reason = '' }) {
      const correct = String(correctMethod || '').trim();
      if (!correct) throw new Error('correctMethod is required');
      const now = Date.now();
      const entry = {
        id: makeId(),
        taskText: String(taskText || '').trim(),
        wrongOutput: String(wrongOutput || '').trim(),
        correctMethod: correct,
        reason: String(reason || '').trim(),
        confirmedByUser: true,
        appliedCount: 0,
        ts: now,
      };
      state.errorsAndCorrections.push(entry);
      state.teachingRecords.push({
        id: entry.id,
        kind: 'correction',
        trigger: entry.taskText || correct,
        content: correct,
        source: 'user-correction',
        verified: true,
        ts: now,
      });
      persist();
      return entry;
    }

    function recordExperience({ intent, input, action, ok, engine }) {
      const entry = { id: makeId(), intent, input: String(input || ''), action, ok: Boolean(ok), engine, ts: Date.now() };
      state.experience.push(entry);
      if (state.experience.length > 200) state.experience = state.experience.slice(-200);
      persist();
      return entry;
    }

    function recordBenchmark(report) {
      const entry = { id: makeId(), ...report, ts: Date.now() };
      state.capabilityTests.push(entry);
      persist();
      return entry;
    }

    function registerVersion({ coreVersion, modelId, note = '' }) {
      const entry = { coreVersion, modelId, note, ts: Date.now() };
      state.versions.push(entry);
      persist();
      return entry;
    }

    // Retrieve relevant corrections, rules, skills, and knowledge for a new task.
    function retrieveRelevant(query, minScore = 0.2, limit = 5) {
      const scoreList = (items, getText, type) => items
        .map((item) => ({ type, score: similarity(query, getText(item)), item }))
        .filter((x) => x.score >= minScore);

      const matches = [
        ...scoreList(state.errorsAndCorrections, (x) => `${x.taskText} ${x.correctMethod}`, 'correction'),
        ...scoreList(state.behaviorRules.filter((r) => r.active !== false), (x) => `${x.trigger} ${x.rule}`, 'rule'),
        ...scoreList(state.skills, (x) => `${x.name} ${x.trigger} ${(x.steps || []).join(' ')}`, 'skill'),
        ...scoreList(state.knowledge, (x) => `${x.topic} ${x.trigger} ${x.content}`, 'knowledge'),
        ...scoreList(state.longTerm, (x) => x.fact, 'fact'),
      ];

      matches.sort((a, b) => b.score - a.score);
      return matches.slice(0, limit);
    }

    // Export LoRA / SFT training dataset in JSONL format (future weight training hook; no training run here).
    function exportTrainingJSONL() {
      const lines = [];
      for (const c of state.errorsAndCorrections) {
        if (!c.confirmedByUser) continue;
        lines.push(JSON.stringify({
          type: 'correction',
          messages: [
            { role: 'user', content: c.taskText || 'Follow the corrected method' },
            { role: 'assistant', content: c.correctMethod },
          ],
          meta: { id: c.id, ts: c.ts, source: 'jm-learning-store' },
        }));
      }
      for (const k of state.knowledge) {
        lines.push(JSON.stringify({
          type: 'knowledge',
          messages: [
            { role: 'user', content: k.topic || k.trigger },
            { role: 'assistant', content: k.content },
          ],
          meta: { id: k.id, ts: k.ts, source: 'jm-learning-store' },
        }));
      }
      for (const s of state.skills) {
        lines.push(JSON.stringify({
          type: 'skill',
          messages: [
            { role: 'user', content: s.trigger || s.name },
            { role: 'assistant', content: (s.steps || []).join('\n') },
          ],
          meta: { id: s.id, ts: s.ts, source: 'jm-learning-store' },
        }));
      }
      return lines.join('\n');
    }


    // Export full upgrade & diagnostic pack (no API keys, no passwords, no business notes).
    function exportUpgradePack(meta = {}) {
      const snap = getSnapshot();
      const totalCorrections = snap.errorsAndCorrections.length;
      const latestBench = snap.capabilityTests.length ? snap.capabilityTests[snap.capabilityTests.length - 1] : null;
      return {
        schema: 'goldy.jm.upgrade-pack.v1',
        exportedAt: new Date().toISOString(),
        coreVersion: snap.version || '20261224-2027',
        ownerScope: currentOwner ? 'authenticated' : 'guest',
        summary: {
          knowledge: snap.knowledge.length,
          rules: snap.behaviorRules.length,
          skills: snap.skills.length,
          corrections: totalCorrections,
          teachings: snap.teachingRecords.length,
          experiences: snap.experience.length,
          latestPassRate: latestBench ? latestBench.passRate : null,
        },
        weakAreas: snap.errorsAndCorrections.slice(-30).map((c) => ({
          taskText: c.taskText,
          wrongOutput: c.wrongOutput,
          correctMethod: c.correctMethod,
          reason: c.reason,
        })),
        layers: {
          longTerm: snap.longTerm,
          knowledge: snap.knowledge,
          skills: snap.skills,
          behaviorRules: snap.behaviorRules,
          errorsAndCorrections: snap.errorsAndCorrections,
          teachingRecords: snap.teachingRecords,
          capabilityTests: snap.capabilityTests,
          versions: snap.versions,
        },
        meta,
      };
    }

    // Safely merge an upgraded pack into existing learning store WITHOUT overwriting user history.
    function importUpgradePack(pack) {
      if (!pack || typeof pack !== 'object' || pack.schema !== 'goldy.jm.upgrade-pack.v1' || !pack.layers) {
        throw new Error('Invalid upgrade pack schema (expected goldy.jm.upgrade-pack.v1)');
      }
      const mergeById = (existing, incoming) => {
        if (!Array.isArray(incoming)) return 0;
        const seen = new Set(existing.map((x) => x && x.id).filter(Boolean));
        let added = 0;
        for (const item of incoming) {
          if (!item || typeof item !== 'object') continue;
          const id = item.id || makeId();
          if (seen.has(id)) continue;
          seen.add(id);
          existing.push({ ...item, id });
          added++;
        }
        return added;
      };
      const added = {
        longTerm: mergeById(state.longTerm, pack.layers.longTerm),
        knowledge: mergeById(state.knowledge, pack.layers.knowledge),
        skills: mergeById(state.skills, pack.layers.skills),
        behaviorRules: mergeById(state.behaviorRules, pack.layers.behaviorRules),
        errorsAndCorrections: mergeById(state.errorsAndCorrections, pack.layers.errorsAndCorrections),
        teachingRecords: mergeById(state.teachingRecords, pack.layers.teachingRecords),
        capabilityTests: mergeById(state.capabilityTests, pack.layers.capabilityTests),
      };
      if (pack.coreVersion) {
        state.versions.push({
          coreVersion: String(pack.coreVersion),
          modelId: pack.meta?.modelId || 'imported-upgrade-pack',
          note: `Imported upgrade pack (${Object.values(added).reduce((a, b) => a + b, 0)} new items)`,
          ts: Date.now(),
        });
      }
      persist();
      return { ok: true, added, totalAdded: Object.values(added).reduce((a, b) => a + b, 0) };
    }

    return Object.freeze({
      switchOwner,
      getOwner: () => currentOwner,
      getSnapshot,
      pushShortTerm,
      addLongTerm,
      teach,
      recordCorrection,
      recordExperience,
      recordBenchmark,
      registerVersion,
      retrieveRelevant,
      exportTrainingJSONL,
      exportUpgradePack,
      importUpgradePack,
    });
  }

  const api = Object.freeze({ createLearningStore, similarity, tokenize, storageKey });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GoldyJMLearningStore = api;
})(typeof window !== 'undefined' ? window : globalThis);
