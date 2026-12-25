/* Goldy AI · Autonomous Core JM V1.0 — Zero-LLM Bilingual Rule Engine
 * Handles deterministic ZH/EN intent recognition, slot extraction (date/time/category),
 * basic chat/Q&A, logic checks, writing/summary/doc templates, structured task JSON,
 * and basic error/consistency checks — always transparently labeled `engine: 'rule-engine'`.
 */
(function (root) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');
  const isZh = (s) => /[\u4e00-\u9fff]/.test(String(s || ''));

  function formatDate(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function extractDateTime(text, nowMs = Date.now()) {
    const s = String(text || '');
    const now = new Date(nowMs);
    let due = null;
    let dueTime = null;

    // Explicit YYYY-MM-DD
    const iso = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (iso) {
      due = `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`;
    } else if (/大后天/.test(s)) {
      const d = new Date(now); d.setDate(d.getDate() + 3); due = formatDate(d);
    } else if (/后天|day after tomorrow/i.test(s)) {
      const d = new Date(now); d.setDate(d.getDate() + 2); due = formatDate(d);
    } else if (/明天|tomorrow/i.test(s)) {
      const d = new Date(now); d.setDate(d.getDate() + 1); due = formatDate(d);
    } else if (/今天|今日|today/i.test(s)) {
      due = formatDate(now);
    } else if (/昨天|yesterday/i.test(s)) {
      const d = new Date(now); d.setDate(d.getDate() - 1); due = formatDate(d);
    } else {
      const md = s.match(/(\d{1,2})月(\d{1,2})[日号]/);
      if (md) due = `${now.getFullYear()}-${pad(md[1])}-${pad(md[2])}`;
    }

    // Explicit HH:MM
    const hm = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (hm) {
      dueTime = `${pad(hm[1])}:${hm[2]}`;
    } else {
      const zhT = s.match(/(上午|早上|中午|下午|晚上|凌晨)?\s*(\d{1,2})[点时](半|([0-5]?\d)分?)?/);
      if (zhT) {
        let h = Number(zhT[2]);
        const period = zhT[1] || '';
        const m = zhT[3] === '半' ? 30 : (zhT[4] ? Number(zhT[4]) : 0);
        if ((period === '下午' || period === '晚上') && h < 12) h += 12;
        if (period === '中午' && h < 11) h += 12;
        if (period === '凌晨' && h === 12) h = 0;
        if (h >= 0 && h <= 23 && m >= 0 && m <= 59) dueTime = `${pad(h)}:${pad(m)}`;
      }
    }

    return { due, dueTime };
  }

  function extractCategory(text) {
    const s = String(text || '');
    if (/提醒|remind|闹钟|alarm/i.test(s)) return 'reminder';
    if (/待办|todo|任务|task|完成/i.test(s)) return 'todo';
    if (/文档|doc|报告|方案|report|plan/i.test(s)) return 'doc';
    if (/便签|memo|灵感|idea|随手记/i.test(s)) return 'memo';
    if (/工作|work|会议|meeting|项目|project/i.test(s)) return 'work';
    if (/学习|study|课程|笔记|英语|english/i.test(s)) return 'study';
    if (/购物|买|buy|shop|清单/i.test(s)) return 'shopping';
    return 'note';
  }

  function stripCommandPrefix(text) {
    return String(text || '')
      .trim()
      .replace(/^(请)?(帮我|替我|给我|麻烦)?\s*(新建|创建|添加|记一下|记录一下|记下|写一篇|写个|写一份|生成|建一个|建个|加一条|加个|查找一下|查找|搜索|找一下|标记)?\s*(提醒|待办|任务|备忘|记事|便签|文档|记录|笔记)?\s*(我)?[：:，,\s]*/i, '')
      .replace(/\s*(已完成|完成了|做完了)$/i, '')
      .replace(/^(please\s+)?(create|add|save|make|new|remind me to|write)\s+(a\s+)?(note|memo|todo|task|reminder|doc|document)?\s*[:,-]?\s*/i, '')
      .trim();
  }

  // Fail closed: only an affirmative, anchored command can grant business mutation.
  // A colon separates the command from literal content. Words inside payload are not intent.
  const MUTATIONS = Object.freeze(['create_note','create_memo','create_doc','create_todo','create_reminder','mark_done','organize_records','update_record','delete_record']);
  function explicitMemoryCommand(input) {
    const s = String(input || '').trim();
    const no = { action: null, content: '', reason: 'explicit_command_required' };
    if (!s || /删除全部|清空所有|批量删除|删除所有|delete all|wipe all|erase all/i.test(s)) return no;
    const command = s.replace(/^(?:(?:JM|珍宝|杰米娜|杰米|Gemini|Gem)[,，、\s]+)?(?:(?:请|麻烦)\s*)?(?:(?:帮我|替我|给我)\s*)?/i,'').replace(/^please\s+/i,'');
    let m, action, rest;
    const patterns = [
      ['create_reminder', /^(?:提醒我|(?:新建|创建|添加|设置|设个|定个|加个|保存|写|记|建)(?:一个|一条|个|条)?提醒|(?:create|add|set|save)\s+(?:a\s+)?reminder\b|remind\s+me(?:\s+to)?\b)/i],
      ['create_todo', /^(?:(?:新建|创建|添加|保存|增加|建个|加个|加一条|建一个|写(?:个|一条|一份)?)(?:一个|一条)?(?:待办(?:事项)?|任务)|(?:create|add|save|make)\s+(?:a\s+)?(?:to[- ]?do|task)\b)/i],
      ['create_memo', /^(?:(?:新建|创建|添加|保存|写(?:个|一张|一条|一份)?|建个|加个)(?:一张|一条|一个)?(?:便签|备忘录)|(?:create|add|save|write)\s+(?:a\s+)?memo\b)/i],
      ['create_doc', /^(?:(?:新建|创建|保存|添加)(?:一份|一个)?文档|(?:create|save|add)\s+(?:a\s+)?(?:document|doc)\b)/i],
      ['create_note', /^(?:记一下|记录一下|记下|(?:新建|创建|添加|保存|加条|写)(?:一条|一个|一份|条|个)?(?:记事|笔记|备忘|记录|记忆)|(?:save|create|add)\s+(?:a\s+)?note\b|remember\s+that\b)/i],
      ['mark_done', /^(?:标记|将|mark\s+)(?=.{1,150}(?:完成|done|complete))/i],
      ['organize_records', /^(?:整理分类一下记事|整理(?:一下)?(?:记事|便签|待办|记忆)|分类(?:一下)?(?:记事|便签|待办|记忆)|归类(?:一下)?(?:记事|便签|待办|记忆)|organize\s+(?:my\s+)?notes\b)/i],
      ['update_record', /^(?:(?:修改|更新|编辑)(?:这条|原|已有)?(?:记事|便签|待办|提醒|记录|记忆)|(?:update|edit|change)\s+(?:the\s+)?note\b)/i],
      ['delete_record', /^(?:(?:删除|移除)(?:这条|一条|原)?(?:记事|便签|待办|提醒|记录|记忆)|delete\s+(?:the\s+)?(?:note|memo|reminder)\b)/i],
    ];
    for (const [a,re] of patterns) { m=command.match(re); if(m){action=a;rest=command.slice(m[0].length);break;} }
    if (!action) {
      // Also accept an explicitly dated reminder with the command after the date.
      m=command.match(/^((?:明天|后天|大后天|今天|今日|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}月\d{1,2}[日号])(?:\s*(?:早上|上午|中午|下午|晚上|凌晨)?\s*\d{1,2}(?:点(?:半|\d{1,2}分?)?|:\d{2}))?)\s*提醒我\s*/);
      if(m){action='create_reminder';rest=command.slice(m[0].length);}
    }
    if (!action) return no;
    const separated = /^\s*[：:]/.test(rest);
    let content = rest.replace(/^\s*[：:，,\s]+/,'').trim();
    if(action==='create_reminder'&&!separated)content=content.replace(/^(?:再)?(?:写|记|创建)(?:一个|一条|一张|个)?便签(?:说|内容是|[：:，,])?\s*/,'');
    if(action==='create_memo'&&!separated)content=content.replace(/^(?:说|内容是)[：:，,\s]*/,'');
    // Meta questions and conditional/negative requests must not become actions.
    // A literal payload after ':' can mention questions/negations without changing the command.
    if (!separated && (
      /[?？]/.test(s) ||
      /^(?:的(?:意思|含义|功能|方法|步骤|流程|例子|示例|区别|格式|操作|内容|写法|说明|定义|好处|目的)|(?:之前|以后|的时候|前(?:的|要|需)|后(?:的|要|需)|时(?:的|要|需)|会|能|可以|应该|需要|可能|如果|假如|是否|是不是|是(?:什么|什么意思|指什么|不是))|怎么|如何|为何|为什么|是否|能否|可以吗|好吗|教程|示例|例子|有什么|什么意思|这个功能|功能|模式|方法|步骤|流程|只是|仅是|例如|比如|演示|教学|吗(?:[。！!]|$)|呢(?:[。！!]|$))/i.test(content) ||
      /(?:是什么意思|怎么操作|怎么做|如何操作|有什么区别|有没有必要|是否需要|吗|么|呢)\s*[。！!]?$/i.test(content) ||
      /^(?:how\b|what\b|why\b|whether\b|example\b|instructions?\b|tutorial\b|is\b|can\b|should\b)/i.test(content)
    )) return no;
    // Explicit cancellation appended to an otherwise affirmative command is not authorization.
    if (/(?:[，,。；;\n]|但是|不过|然后)\s*(?:先|暂时|现在)?(?:不要|别|不用|不必|无需|取消|不|暂不)\s*(?:保存|创建|新建|添加|写入|记录|提醒|修改|标记|执行)|(?:[,;.]|but)\s*(?:do not|don't|never|cancel)\s+(?:save|create|add|set|write|execute)/i.test(content)) return no;
    if (/^create_/.test(action) && (!content||/^[。！!，,\s]*$/.test(content)||/^(?:这个|这个内容|刚才(?:的内容)?|上面(?:的内容)?|上述(?:内容)?)[。！!]*$/.test(content))) return {action:null,requestedAction:action,content:'',reason:'missing_content'};
    // A bare label, an indistinct completion target, or an empty update is not a write.
    if (['mark_done','update_record','delete_record'].includes(action)&&!content) return no;
    return {action,content,reason:'explicit_command'};
  }

  function allowsMemoryAction(input, action) {
    // Even a model-generated structured tool call must match the original user's explicit action.
    return MUTATIONS.includes(action) && explicitMemoryCommand(input).action === action;
  }

  // Only a directly preceding user message that is itself an explicit write with content
  // may supply missing content; arbitrary chat is never silently written.
  function resolveMemoryRequest(input, recent = []) {
    const s=String(input||'').trim(), command=explicitMemoryCommand(s);
    const last=recent.at(-1);
    if(command.requestedAction){
      const prior=[...recent].reverse().find(m=>m.kind==='user');
      const parsed=explicitMemoryCommand(prior?.text);
      if(parsed.action?.startsWith('create_')&&parsed.content&&last?.kind==='assistant'&&/未写入|未能完成|没有保存|没能完成|Not saved/i.test(last.text)){
        const names={create_note:'记忆',create_memo:'便签',create_todo:'待办',create_reminder:'提醒',create_doc:'文档'};
        return '创建'+names[command.requestedAction]+'：'+parsed.content;
      }
    }
    if(!command.action&&!command.requestedAction&&last?.kind==='assistant'&&last.pendingAction&&recent.at(-2)?.kind==='user'&&explicitMemoryCommand(recent.at(-2).text).requestedAction===last.pendingAction){
      const names={create_note:'记忆',create_memo:'便签',create_todo:'待办',create_reminder:'提醒',create_doc:'文档'};
      if(names[last.pendingAction]&&s&&!/[?？]|^(?:取消|不用|不要|不写|不保存|算了|谢谢|你好|好的|是的|不是|不需要|怎么|如何|你是谁)/.test(s)&&classifyIntent(s).intent==='general_qa') return '创建'+names[last.pendingAction]+'：'+s;
    }
    return s;
  }

  function classifyIntent(text) {
    const s = String(text || '').trim();
    if (!s) return { intent: 'empty', confidence: 1.0 };
    const result=(intent,confidence=.9)=>({intent,confidence});
    const explicit=explicitMemoryCommand(s);
    if (explicit.action) return result(explicit.action,.95);
    if (explicit.requestedAction) return result('memory_clarify',.95);
    // All other text is non-mutating with respect to the business memory list.
    if (/(删除全部|清空所有|批量删除|delete all|wipe all|erase all|rm -rf)/i.test(s)) return result('unsafe_bulk_delete',.96);
    if (/^(?:不对[，,]|你错了|正确做法是|正确的应该是|the correct way is|you were wrong)/i.test(s)) return result('correct_error',.92);
    if (/^(?:记住这个规则|以后(?:请记住|都要)|下次遇到|我教你|学一下|teach you|remember this rule|from now on)/i.test(s)) return result('teach_knowledge');
    if (/^(?:请)?(?:帮我|替我)?\s*(?:总结|摘要|概括|提炼|summarize\b|summary\b|tldr\b)/i.test(s)) return result('summarize',.86);
    if (/^(?:请)?(?:帮我|替我)?\s*(?:拆解任务|任务清单|步骤|analyze task|break down|checklist)/i.test(s)) return result('analyze_task',.84);
    if (/^(?:请)?(?:帮我|替我)?\s*(?:检查错误|校验|check error|validate|review)/i.test(s)) return result('check_errors',.84);
    if (/^(?:请)?(?:帮我|替我)?\s*(?:查找|查询|搜索|找一下|看看我之前|历史记忆|有什么记事|search|find note|query memory|show my notes|what did i save)/i.test(s)) return result('query_history');
    if (/(你是谁|什么模型|哪个ai|用的什么引擎|who are you|what model|which engine)/i.test(s)) return result('identity',.95);
    if (/^(?:(?:你好(?:呀|啊)?|hi|hello)[，, ]+)?(?:你叫什么(?:名字)?|你的名字是什么|你是\s*(?:Gem|杰米)\s*还是\s*Gemini|你是\s*Gemini\s*还是\s*(?:Gem|杰米)|are you gem or gemini|are you gemini or gem|what(?:'|’)?s your name|what is your name|what should (?:i|we) call you)[。！？!?.,，\s]*$/i.test(s)) return result('identity',.95);
    if (/^(?:你好|嗨|哈喽|早上好|下午好|晚上好|hello\b|hi\b|hey\b|good morning|good evening)/i.test(s)) return result('greeting',.95);
    return result('general_qa',.45);
  }

  function summarizeText(text, maxSentences = 3) {
    const clean = String(text || '').trim();
    const parts = clean.split(/[。！？!?\n]+/).map((x) => x.trim()).filter(Boolean);
    if (!parts.length) return '';
    return parts.slice(0, maxSentences).join('；') + (parts.length > maxSentences ? '…' : '');
  }

  function checkDraftErrors(text) {
    const s = String(text || '');
    const issues = [];
    if (!s.trim()) issues.push('内容为空 / Empty text');
    if (/(sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,})/.test(s)) {
      issues.push('检测到疑似 API 密钥，请勿保存到普通记事或发回聊天窗口');
    }
    const openParens = (s.match(/[（(]/g) || []).length;
    const closeParens = (s.match(/[）)]/g) || []).length;
    if (openParens !== closeParens) issues.push('括号未成对闭合');
    if (/\s{4,}/.test(s)) issues.push('存在连续多余空格');
    const urls = s.match(/https?:\/\/[^\s]+/g) || [];
    for (const u of urls) {
      if (/(generativelanguage|openai|anthropic)/i.test(u)) {
        issues.push(`检测到第三方模型 API 地址：${u}`);
      }
    }
    return { ok: issues.length === 0, issues };
  }

  function buildStructuredTask(text, nowMs = Date.now()) {
    const intent = classifyIntent(text);
    const { due, dueTime } = extractDateTime(text, nowMs);
    const category = extractCategory(text);
    const command = explicitMemoryCommand(text);
    const content = command.action ? command.content : (stripCommandPrefix(text) || String(text || '').trim());
    return {
      schema: 'goldy.jm.task.v1',
      intent: intent.intent,
      confidence: intent.confidence,
      category,
      task: category === 'todo' || intent.intent === 'create_todo' || intent.intent === 'create_reminder',
      text: content,
      due,
      dueTime,
      createdAt: nowMs,
      sourceEngine: 'rule-engine',
    };
  }

  function analyzeTaskSteps(text) {
    const zh = isZh(text);
    const task = buildStructuredTask(text);
    const steps = zh ? [
      `1. 明确目标：${task.text}`,
      `2. 确认时间与分类：${task.due ? task.due + (task.dueTime ? ' ' + task.dueTime : '') : '未指定日期'} · 分类 ${task.category}`,
      '3. 执行与校验：仅在你另行明确要求保存时，才写入 AI记忆。',
      '4. 复盘：按需检查结果；当前仅提供步骤，不保存。'
    ] : [
      `1. Clarify goal: ${task.text}`,
      `2. Confirm schedule & category: ${task.due ? task.due + (task.dueTime ? ' ' + task.dueTime : '') : 'no date specified'} · ${task.category}`,
      '3. Execute & verify: save only on an explicit later request.',
      '4. Review: this is a plan, not a saved record.'
    ];
    return { structured: task, steps, text: steps.join('\n') };
  }

  const api = Object.freeze({
    isZh,
    extractDateTime,
    extractCategory,
    stripCommandPrefix,
    classifyIntent,
    explicitMemoryCommand,
    resolveMemoryRequest,
    allowsMemoryAction,
    summarizeText,
    checkDraftErrors,
    buildStructuredTask,
    analyzeTaskSteps,
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GoldyJMRuleEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
