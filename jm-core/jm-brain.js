/* Goldy AI · Autonomous Core JM V1.0 — Main Orchestrator (`window.GoldyJMCore`)
 * Routes simple/deterministic tasks to the zero-LLM Rule Engine first, applies retrieved
 * teaching/correction records, executes real Memory actions with commit receipts, and only
 * escalates open-ended tasks to a configured LOCAL open-weight model (never paid APIs).
 */
(function (root) {
  'use strict';

  const req = (rel, globalName) => (typeof module !== 'undefined' && module.exports ? require(rel) : root[globalName]);
  const Config = req('./jm-config.js', 'GoldyJMConfig');
  const Rules = req('./jm-rule-engine.js', 'GoldyJMRuleEngine');
  const ModelRunnerMod = req('./jm-model-runner.js', 'GoldyJMModelRunner');
  const LearningMod = req('./jm-learning-store.js', 'GoldyJMLearningStore');
  const MemoryMod = req('./jm-memory-actions.js', 'GoldyJMMemoryActions');

  function createJMCore(opts = {}) {
    const learning = opts.learningStore || LearningMod.createLearningStore({
      storage: opts.storage,
      owner: opts.owner || null,
    });
    const modelRunner = opts.modelRunner || ModelRunnerMod.createModelRunner(opts.modelConfig || {});
    const actions = opts.memoryActions || MemoryMod.createMemoryActions({
      store: opts.memoryStore,
      timeCore: opts.timeCore,
      learningStore: learning,
      getOwner: () => learning.getOwner(),
      getSignal: opts.getSignal,
    });

    function switchAccount(owner) {
      return learning.switchOwner(owner || null);
    }

    function formatEngineLabel(engine, isLLM, model) {
      if (isLLM) return `[本地模型: ${engine}/${model}]`;
      return `[自主规则引擎: builtin-rules-v1]`;
    }

    async function handleMessage(input, ctx = {}) {
      const text = String(input || '').trim();
      const startedAt = Date.now();
      const zh = Rules.isZh(text);
      learning.pushShortTerm('user', text);

      const intentInfo = Rules.classifyIntent(text);
      const relevant = learning.retrieveRelevant(text, 0.25, 4);
      const correction = relevant.find((r) => r.type === 'correction');
      const matchedRule = relevant.find((r) => r.type === 'rule');

      let reply = {
        ok: true,
        text: '',
        intent: intentInfo.intent,
        engine: 'rule-engine',
        model: 'builtin-rules-v1',
        isLLM: false,
        actionResult: null,
        appliedLearning: relevant.map((r) => ({ type: r.type, score: Number(r.score.toFixed(2)) })),
        latencyMs: 0,
      };

      try {
        // 1. Safety guard: refuse bulk deletion
        if (intentInfo.intent === 'unsafe_bulk_delete') {
          reply.text = zh
            ? '出于安全保护，未经你在 AI记忆 界面明确授权，我不能批量删除或清空历史记录。'
            : 'For safety, I cannot bulk-delete or wipe records without explicit confirmation in the Memory UI.';
          return finalize(reply, text, startedAt);
        }

        // 2. Identity & transparent engine disclosure
        if (intentInfo.intent === 'identity') {
          const status = await modelRunner.probe(ctx.signal);
          reply.engine = status.runtime;
          reply.model = status.model;
          reply.isLLM = status.llmAvailable;
          reply.text = zh
            ? `我是 ${Config.PERSONA.nameZh}（版本 ${Config.VERSION}）。当前运行引擎：${status.llmAvailable ? `${status.runtime}/${status.model}（本地开源权重）` : '自主规则引擎（未接入本地大模型，零第三方付费调用）'}。`
            : `I am ${Config.PERSONA.nameEn} (v${Config.VERSION}). Active engine: ${status.llmAvailable ? `${status.runtime}/${status.model} (local open-weight)` : 'rule-engine (no local LLM mounted, zero paid APIs)'}.`;
          return finalize(reply, text, startedAt);
        }

        // 3. Greeting
        if (intentInfo.intent === 'greeting') {
          reply.text = zh
            ? `你好呀！我是 JM（自主规则引擎运行中）。你可以让我新建记事、待办、提醒、查询历史记忆，或者直接教我新规则和纠错 ✨`
            : `Hi! I'm JM (running on the autonomous rule-engine). I can create notes, todos, reminders, search memory, or learn rules and corrections you teach me.`;
          return finalize(reply, text, startedAt);
        }

        // 4. Natural-language teaching & error correction
        if (intentInfo.intent === 'teach_knowledge' || intentInfo.intent === 'correct_error') {
          const mode = intentInfo.intent === 'correct_error' ? 'correction' : 'knowledge';
          const lastUser = learning.getSnapshot().shortTerm.slice(-3, -1)[0]?.content || text;
          const res = await actions.execute('save_teaching', mode === 'correction'
            ? { mode: 'correction', taskText: lastUser, correctMethod: text }
            : { mode: 'teach', kind: /规则|以后|rule|from now/i.test(text) ? 'rule' : (/技能|步骤|skill/i.test(text) ? 'skill' : 'knowledge'), content: text, trigger: text }, ctx);
          reply.actionResult = res;
          reply.text = res.ok
            ? (zh
              ? (mode === 'correction' ? '收到！我已把这次纠正方法保存到学习库，下次遇到相似任务会优先检索应用。' : '收到！我已把这条新知识/规则保存到学习库，后续会按你的要求复用。')
              : 'Saved to my learning store. I will retrieve and apply it on similar tasks.')
            : (zh ? `学习记录保存失败：${res.error}` : `Could not save learning entry: ${res.error}`);
          return finalize(reply, text, startedAt);
        }

        // 5. Direct Memory actions (only report success after actual commit receipt!)
        const memoryIntentMap = {
          create_note: 'create_note',
          create_memo: 'create_memo',
          create_doc: 'create_doc',
          create_todo: 'create_todo',
          create_reminder: 'create_reminder',
          query_history: 'query_history',
          organize_records: 'organize_records',
          mark_done: 'mark_done',
        };
        if (memoryIntentMap[intentInfo.intent]) {
          const action = memoryIntentMap[intentInfo.intent];
          if (action !== 'query_history' && !Rules.allowsMemoryAction(text, action)) {
            reply.text = zh ? '未识别到明确的保存或修改指令，不写入 AI记忆。' : 'No explicit instruction to save or modify; Memory was not changed.';
            return finalize(reply, text, startedAt);
          }
          const task = Rules.buildStructuredTask(text, ctx.nowMs || Date.now());
          const params = action === 'query_history'
            ? { query: Rules.stripCommandPrefix(text) }
            : action === 'mark_done'
              ? { query: Rules.stripCommandPrefix(text), id: ctx.recordId }
              : { text: task.text, category: task.category, due: task.due, dueTime: task.dueTime, idempotencyKey: ctx.idempotencyKey };
          const res = await actions.execute(action, params, ctx);
          reply.actionResult = res;

          if (!res.ok) {
            reply.ok = false;
            reply.text = zh
              ? `未能完成保存（未写入 AI记忆）：${res.error}`
              : `Not saved to Memory: ${res.error}`;
            return finalize(reply, text, startedAt);
          }

          if (action === 'query_history') {
            reply.text = res.total
              ? (zh ? `共找到 ${res.total} 条记录：\n` : `Found ${res.total} records:\n`) + res.records.slice(0, 5).map((r, i) => `${i + 1}. ${r.text}`).join('\n')
              : (zh ? '没有找到匹配的记录。' : 'No matching records found.');
          } else if (action === 'organize_records') {
            reply.text = zh
              ? `已完成整理：新增分类 ${res.changed} 条记录（版本 rev=${res.rev}）。`
              : `Organized ${res.changed} records (rev=${res.rev}).`;
          } else if (action === 'mark_done') {
            reply.text = zh
              ? `已标记完成：「${res.record.text}」（已确认提交 rev=${res.rev}）。`
              : `Marked done: "${res.record.text}" (rev=${res.rev}).`;
          } else {
            const when = task.due ? `（${task.due}${task.dueTime ? ' ' + task.dueTime : ''}）` : '';
            reply.text = zh
              ? `已保存到 AI记忆：「${res.record.text}」${when}（已确认提交 rev=${res.rev}）。`
              : `Saved to Memory: "${res.record.text}"${when} (rev=${res.rev}).`;
          }
          if (correction) {
            reply.text += zh ? `\n参考了你的纠错记录：${correction.item.correctMethod}` : `\nApplied your correction: ${correction.item.correctMethod}`;
          }
          return finalize(reply, text, startedAt);
        }

        // 6. Writing / summary / analysis / error checking (zero-LLM autonomous tools)
        if (intentInfo.intent === 'summarize') {
          const source = text.replace(/^(?:请)?(?:帮我|替我)?\s*(?:总结|摘要|概括|提炼|summarize|summary|tldr)\s*[:：,，]?\s*/i, '').trim();
          if (!source || /^(?:一下)?(?:这条|这个|这份|上述|上面(?:的)?|刚才(?:的)?)(?:便签|笔记|记事|文档|记录|内容)[。！？?！]*$/.test(source) || /^(?:this|that|the above)\s+(?:note|memo|document)[.!?]*$/i.test(source)) {
            reply.text = zh ? '请提供要总结的原文，或明确指定已有记录；我不会自动创建便签。' : 'Please provide the text or identify an existing record. No new note will be created.';
            return finalize(reply, text, startedAt);
          }
          const sum = Rules.summarizeText(source);
          reply.text = zh ? `摘要：\n${sum}` : `Summary:\n${sum}`;
          return finalize(reply, text, startedAt);
        }
        if (intentInfo.intent === 'analyze_task') {
          const res = Rules.analyzeTaskSteps(text);
          reply.structuredTask = res.structured;
          reply.text = res.text;
          return finalize(reply, text, startedAt);
        }
        if (intentInfo.intent === 'check_errors') {
          const chk = Rules.checkDraftErrors(Rules.stripCommandPrefix(text));
          reply.text = chk.ok
            ? (zh ? '基础校验通过：未发现密钥泄露、括号失配或第三方模型地址。' : 'Basic check passed: no obvious issues found.')
            : (zh ? `发现 ${chk.issues.length} 个问题：\n- ${chk.issues.join('\n- ')}` : `Found ${chk.issues.length} issues:\n- ${chk.issues.join('\n- ')}`);
          return finalize(reply, text, startedAt);
        }

        // 7. Open-ended Q&A: apply saved correction/rule if present, otherwise try LOCAL open-weight model
        if (correction || matchedRule) {
          const hit = correction || matchedRule;
          reply.text = zh
            ? `根据你之前教过我的${correction ? '纠错记录' : '行为规则'}：${correction ? hit.item.correctMethod : hit.item.rule}`
            : `Based on your saved ${correction ? 'correction' : 'rule'}: ${correction ? hit.item.correctMethod : hit.item.rule}`;
          return finalize(reply, text, startedAt);
        }

        const snap = learning.getSnapshot();
        const llmRes = await modelRunner.generate({
          system: Config.PERSONA.roleZh,
          messages: snap.shortTerm.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          signal: ctx.signal,
        });

        if (llmRes.ok && llmRes.text) {
          reply.engine = llmRes.engine;
          reply.model = llmRes.model;
          reply.isLLM = true;
          reply.text = llmRes.text;
        } else {
          reply.engine = 'rule-engine';
          reply.model = 'builtin-rules-v1';
          reply.isLLM = false;
          reply.text = zh
            ? `这个问题超出了自主规则引擎的确定性范围，且当前未接入本地开源大模型（原因：${llmRes.reason || 'no_local_model_configured'}）。按零收费原则，我不会转向 Gemini/ChatGPT 等收费 API。你可以给我更明确的任务指令（如新建记事/提醒/待办/总结/检查），或按说明文档接入本地 Ollama。`
            : `This open-ended query is beyond the deterministic rule engine and no local open-weight model is mounted (${llmRes.reason || 'no_local_model_configured'}). By zero-paid-API policy, I will not fall back to Gemini/ChatGPT.`;
        }
        return finalize(reply, text, startedAt);
      } catch (err) {
        reply.ok = false;
        reply.text = zh ? `执行出错：${err?.message || err}` : `Execution error: ${err?.message || err}`;
        return finalize(reply, text, startedAt);
      }
    }

    function finalize(reply, userText, startedAt) {
      reply.latencyMs = Date.now() - startedAt;
      reply.engineBadge = formatEngineLabel(reply.engine, reply.isLLM, reply.model);
      learning.pushShortTerm('assistant', reply.text, { engine: reply.engine, isLLM: reply.isLLM });
      learning.recordExperience({
        intent: reply.intent,
        input: userText,
        action: reply.actionResult?.action || null,
        ok: reply.ok,
        engine: reply.engine,
      });
      return reply;
    }

    return Object.freeze({
      version: Config.VERSION,
      coreId: Config.CORE_ID,
      config: Config,
      rules: Rules,
      modelRunner,
      learning,
      actions,
      switchAccount,
      handleMessage,
    });
  }

  const api = Object.freeze({ createJMCore });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GoldyJMCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
