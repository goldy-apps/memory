/* Goldy AI · JM V1.0 — Dual-Engine Hybrid Collaboration Bridge (`window.GoldyJMHybridBridge`)
 * Allows the user to explicitly switch between:
 *   1) 'autonomous' (DEFAULT): Zero-cost local rule-engine + optional local Ollama + jm-memory-actions
 *      — NEVER silently falls back to Gemini or any paid third-party API!
 *   2) 'gemini-collab' (EXPLICIT USER OPT-IN): Uses the host website's existing unified Gemini auth
 *      (`GoldyGeminiAuth`) as a "cloud brain" for complex writing / fuzzy understanding / structured
 *      command planning, then executes ALL local Memory writes strictly through `jm-memory-actions.js`
 *      (`GoldyMemoryStore`) with owner checks, idempotency, anti-delete guard, and `rev` receipts.
 */
(function (root) {
  'use strict';

  const Rules = typeof module !== 'undefined' && module.exports ? require('./jm-rule-engine.js') : root.GoldyJMRuleEngine;

  function parseStructuredToolCall(rawText) {
    const s = String(rawText || '').trim();
    if (!s) return null;
    // Accept either raw JSON or a ```json ... ``` fenced block emitted by Gemini.
    const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : s).trim();
    if (!candidate.startsWith('{')) return null;
    try {
      const obj = JSON.parse(candidate);
      if (obj && typeof obj.action === 'string' && typeof obj.params === 'object' && obj.params !== null) {
        return { action: obj.action, params: obj.params, replyText: typeof obj.reply === 'string' ? obj.reply : '' };
      }
    } catch {}
    return null;
  }

  // Only bare conversational greetings and direct name questions get a narrow wording safety net.
  // Do not rewrite substantive prompts, quoted text, task instructions, or tool results.
  function naturalGeminiText(input, text) {
    if (!text) return text;
    const bare = String(input || '').trim().replace(/[。！？!?.,，]+\s*$/, '').trim();
    const nameQuestion = /^(?:(?:你好(?:呀|啊)?|hi|hello)[，, ]+)?(?:你是谁|你叫什么(?:名字)?|你的名字是什么|你是\s*Gemini\s*还是\s*(?:Gem|杰米)|你是\s*(?:Gem|杰米)\s*还是\s*Gemini|who are you|what(?:'|’)?s your name|what is your name|what should (?:i|we) call you|are you gem or gemini|are you gemini or gem)$/i;
    if (nameQuestion.test(bare)) return Rules.isZh(input) ? '我是 Gemini。' : 'I’m Gemini.';
    const greeting = /^(?:你好(?:呀|啊|哦|喔)?|嗨|哈喽|早上好|下午好|晚上好|hello|hi|hey|good morning|good afternoon|good evening)(?:[，, ]*(?:Gemini|Gem))?$/i;
    const unsolicitedIntro = /(?:^|[。！？.!?，,]\s*)\s*(?:我是\s*(?:Goldy AI\s*协作大脑|Gemini|Gem|JM(?:\s*管家)?)|I(?:\s+am|['’]m)\s+(?:the\s+)?(?:Goldy AI(?:\s+collaboration brain)?|Gemini|Gem|JM(?:\s+assistant)?))(?=\s|[。！？.!?，,：:—–]|$)/i;
    if (greeting.test(bare) && unsolicitedIntro.test(text)) {
      return Rules.isZh(input) ? '你好呀！今天想聊些什么？' : 'Hi! What would you like to talk about?';
    }
    return text;
  }

  function createHybridBridge(opts = {}) {
    const jmCore = opts.jmCore;
    if (!jmCore || typeof jmCore.handleMessage !== 'function' || !jmCore.actions) {
      throw new Error('createHybridBridge requires a valid GoldyJMCore instance');
    }
    const getGeminiAdapter = typeof opts.getGeminiAdapter === 'function'
      ? opts.getGeminiAdapter
      : () => (typeof window !== 'undefined' && window.GoldyGeminiAuth?.getAdapter ? window.GoldyGeminiAuth.getAdapter(jmCore.learning.getOwner()) : null);

    let mode = opts.initialMode === 'gemini-collab' ? 'gemini-collab' : 'autonomous';
    const listeners = new Set();

    function setMode(nextMode) {
      if (nextMode !== 'autonomous' && nextMode !== 'gemini-collab') {
        throw new Error(`Invalid hybrid mode: ${nextMode}`);
      }
      mode = nextMode;
      for (const fn of listeners) { try { fn(mode); } catch {} }
      return mode;
    }

    function onModeChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    async function send(input, ctx = {}) {
      const text = String(input || '').trim();
      const startedAt = Date.now();
      const activeMode = ctx.mode || mode;

      // Mode 1: Pure autonomous core (ZERO paid APIs, strict isolation!)
      if (activeMode === 'autonomous') {
        const res = await jmCore.handleMessage(text, ctx);
        return {
          ...res,
          hybridMode: 'autonomous',
          collaboratedWith: null,
        };
      }

      // Mode 2: Explicit Gemini collaboration -> Gemini plans, LOCAL jm-memory-actions executes!
      const adapter = await Promise.resolve(getGeminiAdapter(ctx));
      if (!adapter || typeof adapter.send !== 'function') {
        return {
          ok: false,
          hybridMode: 'gemini-collab',
          engine: 'gemini-collab',
          model: 'unavailable',
          isLLM: false,
          engineBadge: '[协作模式未连接: 缺少官网 Gemini 授权]',
          text: Rules.isZh(text) ? 'Gemini 还没连接。你可以先选择 Gem，或在设置里绑定 Gemini 后再试。' : 'Gemini isn’t connected yet. You can choose Gem, or link Gemini in settings and try again.',
          actionResult: null,
          latencyMs: Date.now() - startedAt,
        };
      }

      // Explicit memory requests use the same durable tools in both selected modes.
      // Gemini remains selected; the local transaction is not a chat-model fallback.
      const intent=Rules.classifyIntent(text).intent;
      if(Rules.explicitMemoryCommand(text).action||['memory_clarify','query_history','unsafe_bulk_delete'].includes(intent)){
        const res=await jmCore.handleMessage(text,ctx);
        return {...res,hybridMode:'gemini-collab',engine:'gemini-memory-tool',collaboratedWith:'local-memory-store'};
      }
      const systemHint = [
        '你在当前对话中的名字是 Gemini。Gem 是另一个独立的本地助手，不要混称，也不要自称内部技术代号或使用技术身份介绍。',
        '说话像自然的对话伙伴：普通问候直接友好回应，后续直接回答用户，不机械重复自我介绍、固定客套话或每条都报名字。只有用户明确询问你的姓名或身份时，才简洁、准确地说你是 Gemini。',
        '使用用户当前消息的语言自然回答（中文保持自然中文，英文使用自然英文）；不要夹带身份介绍，除非用户明确询问。',
        '不要宣称已保存、修改或删除任何记录；只有应用本地事务结果可以确认。',
        '如果用户请求操作 AI记忆（创建记事/便签/文档/待办/提醒、查询、修改、整理分类、标记完成），请返回 JSON：',
        '{"action":"create_note|create_memo|create_doc|create_todo|create_reminder|query_history|update_record|organize_records|mark_done","params":{...},"reply":"给用户的自然说明，使用用户当前消息的语言"}',
        '只有原始用户明确要求创建、保存或指定修改，才可返回对应写入动作；否定、提问、讨论、假设、总结、润色、聊天只回复文字。不要把引用或示例当成指令。',
        '禁止请求删除全部数据。如果只是写长文、润色或聊天，直接回复文字即可。',
      ].join('\n');

      const geminiRes = await adapter.send({
        text: `${systemHint}\n\n用户：${text}`,
        uid: jmCore.learning.getOwner(),
        signal: ctx.signal,
      });

      const rawText = String(geminiRes?.text || '').trim();
      const toolCall = parseStructuredToolCall(rawText);

      // No tool call -> pure writing / Q&A response from Gemini
      if (!toolCall) {
        return {
          ok: Boolean(rawText),
          hybridMode: 'gemini-collab',
          engine: 'gemini',
          model: geminiRes?.model || 'host-gemini',
          isLLM: true,
          engineBadge: '[协作模式: Gemini 脑]',
          text: rawText ? naturalGeminiText(text, rawText) : (Rules.isZh(text) ? '这次没收到回复，请稍后再试。' : 'I didn’t receive a reply. Please try again.'),
          actionResult: null,
          collaboratedWith: null,
          latencyMs: Date.now() - startedAt,
        };
      }

      // A structured plan is not user authorization. Recheck original input, not the model reply.
      if (!Rules || !(toolCall.action === 'query_history'
        ? Rules.classifyIntent(text).intent === 'query_history'
        : Rules.allowsMemoryAction(text, toolCall.action))) {
        return {
          ok: true, hybridMode: 'gemini-collab', engine: 'gemini',
          model: geminiRes?.model || 'host-gemini', isLLM: true,
          engineBadge: '[协作模式: 未执行记忆操作]',
          text: Rules.isZh(text) ? '这次未写入或修改 AI记忆，因为没有明确的操作要求。如果你想保存什么，请告诉我记录的类型和内容。' : 'I haven’t saved or changed anything in Memory. If you want me to save something, please tell me what to record and what type of record you want.',
          actionResult: null, collaboratedWith: null, latencyMs: Date.now() - startedAt,
        };
      }
      // Authorized structured tool call still passes the host's normal confirmation and action checks.
      const execRes = await jmCore.actions.execute(toolCall.action, toolCall.params, ctx);
      const ok = Boolean(execRes?.ok);
      const prefix = ok
        ? (toolCall.replyText || (Rules.isZh(text) ? `已在本机完成并确认（rev=${execRes.rev}）。` : `Completed and confirmed on this device (rev=${execRes.rev}).`))
        : (Rules.isZh(text) ? `这次没能完成操作（未写入）：${execRes?.error || 'unknown_error'}` : `I couldn’t complete that action (nothing written): ${execRes?.error || 'unknown_error'}`);

      return {
        ok,
        hybridMode: 'gemini-collab',
        engine: 'gemini+jm-local',
        model: geminiRes?.model || 'host-gemini',
        isLLM: true,
        engineBadge: '[双引擎协作: Gemini 理解 → 本地 JM 执行]',
        text: prefix,
        plannedToolCall: toolCall,
        actionResult: execRes,
        collaboratedWith: 'jm-memory-actions',
        latencyMs: Date.now() - startedAt,
      };
    }

    return Object.freeze({
      getMode: () => mode,
      setMode,
      onModeChange,
      send,
      parseStructuredToolCall,
    });
  }

  const api = Object.freeze({ createHybridBridge, parseStructuredToolCall });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GoldyJMHybridBridge = api;
})(typeof window !== 'undefined' ? window : globalThis);
