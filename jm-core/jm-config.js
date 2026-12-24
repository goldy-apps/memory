/* Goldy AI · Autonomous Core JM V1.0 — Config, Identity & Zero-Paid-API Policy Guard */
(function (root) {
  'use strict';

  const VERSION = '20261224-2121';
  const CORE_ID = 'goldy-jm-autonomous-v1';

  // Hard security gate: strictly block all paid third-party LLM endpoints/providers.
  const FORBIDDEN_HOST_PATTERNS = Object.freeze([
    /generativelanguage\.googleapis\.com/i,
    /aiplatform\.googleapis\.com/i,
    /api\.openai\.com/i,
    /api\.anthropic\.com/i,
    /api\.cohere\.ai/i,
    /api\.mistral\.ai/i,
    /openrouter\.ai/i,
    /api\.together\.xyz/i,
    /api\.groq\.com/i,
    /dashscope\.aliyuncs\.com/i,
    /api\.deepseek\.com/i,
    /ark\.cn-beijing\.volces\.com/i,
    /aip\.baidubce\.com/i,
  ]);

  const FORBIDDEN_ENGINE_IDS = Object.freeze([
    'gemini', 'chatgpt', 'openai', 'claude', 'anthropic', 'paid-api', 'third-party-paid'
  ]);

  const PERSONA = Object.freeze({
    nameZh: 'JM（金耀自主智能）',
    nameEn: 'JM (Goldy Autonomous Core)',
    brand: 'Goldy AI · 金耀智能',
    roleZh: 'AI记忆的自主智能伙伴：先用自主规则与记忆库精准办事，可选接入本地开源模型，绝不偷调任何收费第三方大模型。',
    roleEn: 'Autonomous companion for Goldy Memory: executes structured tasks with deterministic local rules and memory, optionally escalating to a local open-weight model, never calling paid third-party APIs.',
    traits: Object.freeze(['honest', 'transparent-engine', 'fail-closed', 'teachable', 'privacy-first']),
  });

  // Curated open-weight model evaluation catalog (reference metadata; no weights bundled).
  const MODEL_CATALOG = Object.freeze([
    {
      id: 'qwen2.5:3b-instruct',
      family: 'Qwen 2.5',
      params: '3B',
      license: 'Apache-2.0',
      chineseStrength: 'high',
      minRamGb: 4,
      diskGb: 2.0,
      recommendedRuntime: 'ollama',
      bestFor: 'Low-RAM laptops / desktop local runtime; solid ZH/EN instruction following & JSON tool calls.'
    },
    {
      id: 'qwen2.5:7b-instruct',
      family: 'Qwen 2.5',
      params: '7B',
      license: 'Apache-2.0',
      chineseStrength: 'very-high',
      minRamGb: 8,
      diskGb: 4.7,
      recommendedRuntime: 'ollama',
      bestFor: 'Best Phase 1 balance for desktop/home server when 8-16GB RAM is available.'
    },
    {
      id: 'deepseek-r1:1.5b',
      family: 'DeepSeek-R1-Distill-Qwen',
      params: '1.5B',
      license: 'MIT',
      chineseStrength: 'medium-high',
      minRamGb: 3,
      diskGb: 1.1,
      recommendedRuntime: 'ollama',
      bestFor: 'Lightweight step-by-step reasoning experiments on constrained hardware.'
    },
    {
      id: 'qwen2.5:1.5b-instruct-q4',
      family: 'Qwen 2.5 (quantized WebGPU)',
      params: '1.5B-Q4',
      license: 'Apache-2.0',
      chineseStrength: 'medium',
      minRamGb: 4,
      diskGb: 1.0,
      recommendedRuntime: 'webllm',
      bestFor: 'Optional browser-side WebGPU test only; slow cold download, not recommended for mobile Safari.'
    }
  ]);

  function isForbiddenEndpoint(url) {
    const s = String(url || '').trim();
    if (!s) return false;
    return FORBIDDEN_HOST_PATTERNS.some((re) => re.test(s));
  }

  function isForbiddenEngine(id) {
    const s = String(id || '').trim().toLowerCase();
    if (!s) return false;
    return FORBIDDEN_ENGINE_IDS.some((bad) => s === bad || s.includes(bad));
  }

  function assertAllowedEndpoint(url) {
    if (isForbiddenEndpoint(url)) {
      const err = new Error(`Blocked by zero-paid-API policy: forbidden endpoint "${url}"`);
      err.code = 'ZERO_PAID_API_VIOLATION';
      throw err;
    }
    return true;
  }

  function assertAllowedEngine(engineId) {
    if (isForbiddenEngine(engineId)) {
      const err = new Error(`Blocked by zero-paid-API policy: forbidden engine "${engineId}"`);
      err.code = 'ZERO_PAID_API_VIOLATION';
      throw err;
    }
    return true;
  }

  const api = Object.freeze({
    VERSION,
    CORE_ID,
    PERSONA,
    MODEL_CATALOG,
    FORBIDDEN_HOST_PATTERNS,
    FORBIDDEN_ENGINE_IDS,
    isForbiddenEndpoint,
    isForbiddenEngine,
    assertAllowedEndpoint,
    assertAllowedEngine,
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GoldyJMConfig = api;
})(typeof window !== 'undefined' ? window : globalThis);
