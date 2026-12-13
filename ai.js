/* Claude 연동: Claude 앱 안에서는 키 없이, 일반 브라우저에서는 내 API 키로 직접 호출 */
window.AI = (function () {
  const K = 'toeic-lt-ai';
  const MODELS = [['claude-haiku-5-5', 'Haiku 5.5 (빠름·저렴)'], ['claude-sonnet-5-5', 'Sonnet 5.5 (더 정확)']];
  const cfg = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } };
  const set = c => { try { localStorage.setItem(K, JSON.stringify(c)); } catch (e) {} };
  const mode = () => (window.claude && typeof window.claude.complete === 'function') ? 'claude' : cfg().key ? 'key' : 'none';
  async function ask(prompt, system, max) {
    const m = mode();
    if (m === 'claude') return String(await window.claude.complete((system ? system + '\n\n' : '') + prompt));
    const c = cfg(), headers = { 'content-type': 'application/json' };
    if (m === 'key') Object.assign(headers, { 'x-api-key': c.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });
    let r;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers,
        body: JSON.stringify({ model: c.model || MODELS[0][0], max_tokens: max || 1000, system: system || undefined, messages: [{ role: 'user', content: prompt }] }) });
    } catch (e) { throw new Error('AI에 연결하지 못했습니다. 인터넷과 "AI 연동" 설정을 확인하세요.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(m === 'none' ? 'AI가 연결되지 않았습니다. 상단 "AI 연동"에서 API 키를 넣어 주세요.' : (j.error && j.error.message) || ('요청 실패 (' + r.status + ')'));
    return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  }
  async function json(prompt, system) {
    const t = await ask(prompt + '\n\n설명 없이 JSON만 출력하세요.', system, 1500);
    const m = t.match(/[\[{][\s\S]*[\]}]/);
    if (!m) throw new Error('AI 응답을 읽지 못했습니다. 다시 시도해 주세요.');
    return JSON.parse(m[0]);
  }
  return { cfg, set, mode, ask, json, MODELS };
})();
