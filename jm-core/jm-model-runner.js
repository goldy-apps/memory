/* Goldy AI · Autonomous Core JM V1.0 — Pluggable Open-Weight Model Runner
 * Supports: 'rule-engine' (built-in, zero LLM), 'ollama' (local HTTP), 'llama-cpp' (local OpenAI-compat server),
 * 'mlx' (local Apple Silicon server), 'webllm' (browser WebGPU adapter).
 * STRICTLY forbids fallback to Gemini, ChatGPT, Claude, or any paid third-party API.
 */
(function (root) {
  'use strict';

  const Config = (typeof module !== 'undefined' && module.exports)
    ? require('./jm-config.js')
    : root.GoldyJMConfig;

  function isLocalhostUrl(url) {
    try {
      const u = new URL(url);
      return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname) || u.hostname.endsWith('.local');
    } catch {
      return false;
    }
  }

  function createModelRunner(opts = {}) {
    const fetchFn = opts.fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    let config = {
      runtime: opts.runtime || 'none', // 'none' | 'ollama' | 'llama-cpp' | 'mlx' | 'webllm'
      endpoint: opts.endpoint || '',
      model: opts.model || '',
      timeoutMs: Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : 20000,
      allowPrivateLan: opts.allowPrivateLan === true,
      webllmEngine: opts.webllmEngine || null,
    };

    let lastStatus = {
      runtime: 'rule-engine',
      model: 'builtin-rules-v1',
      llmAvailable: false,
      environment: 'browser-or-node',
      checkedAt: 0,
      reason: 'no_local_model_configured',
    };

    function configure(next = {}) {
      if (next.runtime) Config.assertAllowedEngine(next.runtime);
      if (next.model) Config.assertAllowedEngine(next.model);
      if (next.endpoint) {
        Config.assertAllowedEndpoint(next.endpoint);
        if (!config.allowPrivateLan && !next.allowPrivateLan && !isLocalhostUrl(next.endpoint)) {
          const err = new Error(`Refusing non-local endpoint "${next.endpoint}" without explicit allowPrivateLan=true (zero-paid-API guard)`);
          err.code = 'NON_LOCAL_ENDPOINT_BLOCKED';
          throw err;
        }
      }
      config = { ...config, ...next };
      return getConfig();
    }

    function getConfig() {
      return {
        runtime: config.runtime,
        endpoint: config.endpoint,
        model: config.model,
        timeoutMs: config.timeoutMs,
        allowPrivateLan: config.allowPrivateLan,
      };
    }

    async function probe(signal) {
      const checkedAt = Date.now();
      if (!config.runtime || config.runtime === 'none' || config.runtime === 'rule-engine') {
        lastStatus = {
          runtime: 'rule-engine',
          model: 'builtin-rules-v1',
          llmAvailable: false,
          environment: 'zero-llm-local',
          checkedAt,
          reason: 'no_local_model_configured',
        };
        return lastStatus;
      }

      if (config.runtime === 'webllm') {
        const ok = Boolean(config.webllmEngine && typeof config.webllmEngine.generate === 'function');
        lastStatus = {
          runtime: ok ? 'webllm' : 'rule-engine',
          model: ok ? (config.model || 'webllm-local') : 'builtin-rules-v1',
          llmAvailable: ok,
          environment: 'browser-webgpu',
          checkedAt,
          reason: ok ? 'ready' : 'webllm_engine_not_loaded',
        };
        return lastStatus;
      }

      // HTTP-based local runtimes: ollama / llama-cpp / mlx
      try {
        Config.assertAllowedEndpoint(config.endpoint);
        if (!fetchFn) throw new Error('fetch_unavailable');
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), Math.min(config.timeoutMs, 5000));
        timer?.unref?.();
        const onExtAbort = () => ac.abort();
        signal?.addEventListener?.('abort', onExtAbort, { once: true });
        try {
          const base = config.endpoint.replace(/\/+$/, '');
          const probeUrl = config.runtime === 'ollama' ? `${base}/api/tags` : `${base}/v1/models`;
          const res = await fetchFn(probeUrl, { method: 'GET', signal: ac.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          lastStatus = {
            runtime: config.runtime,
            model: config.model || 'local-open-weight',
            llmAvailable: true,
            environment: isLocalhostUrl(base) ? 'local-device' : 'self-hosted-lan',
            checkedAt,
            reason: 'ready',
          };
          return lastStatus;
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', onExtAbort);
        }
      } catch (err) {
        if (err?.code === 'ZERO_PAID_API_VIOLATION') throw err;
        lastStatus = {
          runtime: 'rule-engine',
          model: 'builtin-rules-v1',
          llmAvailable: false,
          environment: 'fallback-zero-llm',
          checkedAt,
          reason: `local_runtime_unreachable:${err?.message || 'error'}`,
        };
        return lastStatus;
      }
    }

    async function generate({ messages, system, temperature = 0.3, maxTokens = 512, signal }) {
      const status = await probe(signal);
      if (!status.llmAvailable) {
        return {
          ok: false,
          engine: 'rule-engine',
          model: 'builtin-rules-v1',
          isLLM: false,
          reason: status.reason,
          text: '',
        };
      }

      if (config.runtime === 'webllm') {
        const out = await config.webllmEngine.generate({ messages, system, temperature, maxTokens, signal });
        return {
          ok: true,
          engine: 'webllm',
          model: config.model || 'webllm-local',
          isLLM: true,
          text: String(out?.text || out || '').trim(),
        };
      }

      Config.assertAllowedEndpoint(config.endpoint);
      const base = config.endpoint.replace(/\/+$/, '');
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), config.timeoutMs);
      timer?.unref?.();
      const onExtAbort = () => ac.abort();
      signal?.addEventListener?.('abort', onExtAbort, { once: true });

      try {
        if (config.runtime === 'ollama') {
          const chatMsgs = [];
          if (system) chatMsgs.push({ role: 'system', content: system });
          for (const m of (messages || [])) chatMsgs.push({ role: m.role, content: m.content });
          const res = await fetchFn(`${base}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ac.signal,
            body: JSON.stringify({
              model: config.model,
              messages: chatMsgs,
              stream: false,
              options: { temperature, num_predict: maxTokens },
            }),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          const text = String(data?.message?.content || '').trim();
          return { ok: Boolean(text), engine: 'ollama', model: config.model, isLLM: true, text };
        }

        // OpenAI-compatible local server (llama.cpp server / mlx_lm.server)
        const chatMsgs = [];
        if (system) chatMsgs.push({ role: 'system', content: system });
        for (const m of (messages || [])) chatMsgs.push({ role: m.role, content: m.content });
        const res = await fetchFn(`${base}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({
            model: config.model,
            messages: chatMsgs,
            temperature,
            max_tokens: maxTokens,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const text = String(data?.choices?.[0]?.message?.content || '').trim();
        return { ok: Boolean(text), engine: config.runtime, model: config.model, isLLM: true, text };
      } catch (err) {
        if (err?.code === 'ZERO_PAID_API_VIOLATION') throw err;
        // Honest degradation: NEVER fall back to Gemini/ChatGPT/paid API.
        return {
          ok: false,
          engine: 'rule-engine',
          model: 'builtin-rules-v1',
          isLLM: false,
          reason: `local_inference_failed:${err?.message || 'error'}`,
          text: '',
        };
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener?.('abort', onExtAbort);
      }
    }

    function getStatus() {
      return { ...lastStatus };
    }

    return Object.freeze({ configure, getConfig, probe, generate, getStatus });
  }

  const api = Object.freeze({ createModelRunner, isLocalhostUrl });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GoldyJMModelRunner = api;
})(typeof window !== 'undefined' ? window : globalThis);
