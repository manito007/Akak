/* 음성 재생: 온라인 AI 음성(Google 번역 읽어주기, 키 불필요, 비공식 주소)과 기기 음성 합성.
 * 기기 음성의
 * 일시정지는 pause()를 쓰지 않고 cancel 후 남은 부분을 다시 읽는다 (Android Chrome, iOS 에서 pause()가 불안정). */
(function () {
  const synth = window.speechSynthesis;
  const supported = !!(synth && window.SpeechSynthesisUtterance);
  const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph|Grandma|Grandpa|Eddy|Flo|Reed|Rocko|Sandy|Shelley)\b/;
  const PREFERRED = [/natural/i, /premium/i, /enhanced/i, /^Ava/, /^Samantha/, /Google US English/, /Aria|Jenny/];

  let voices = [], voiceURI = '', rate = 1, accent = 'en-US', onlineLive = false, onlinePaused = false;
  const player = window.Audio ? new Audio() : null;
  // 발음은 접속하는 Google 도메인으로 고른다
  const HOSTS = { 'en-US': 'translate.google.us', 'en-GB': 'translate.google.co.uk', 'en-AU': 'translate.google.com.au' };
  const onlineURL = text => `https://${HOSTS[accent]}/translate_tts?ie=UTF-8&client=tw-ob&tl=${accent}&total=1&idx=0&textlen=${text.length}&q=${encodeURIComponent(text)}`;
  const isOnline = () => voiceURI === 'online' && !!player;
  /* 온라인 음성은 한 번에 200자 미만만 받는다 */
  function shortChunks(text) {
    return chunks(text).flatMap(s => {
      const out = [];
      while (s.length > 180) { let k = s.lastIndexOf(' ', 180); if (k < 1) k = 180; out.push(s.slice(0, k)); s = s.slice(k).trim(); }
      out.push(s);
      return out;
    });
  }
  let state = 'idle', token = 0, job = null, timer = null, watchdog = null, current = null;
  const listeners = { state: () => {}, error: () => {}, voices: () => {} };

  const langOf = v => v.lang.replace('_', '-').toLowerCase();
  const rank = v => {
    const i = PREFERRED.findIndex(r => r.test(v.name));
    return (langOf(v) === 'en-us' ? 0 : 100) + (i < 0 ? PREFERRED.length : i);
  };
  function loadVoices() {
    if (!supported) return;
    let all = [];
    try { all = synth.getVoices() || []; } catch (e) { return; }
    const list = all.filter(v => langOf(v).startsWith('en') && !NOVELTY.test(v.name) && !/undefined/.test(v.name)).sort((a, b) => rank(a) - rank(b));
    if (list.length) { voices = list; listeners.voices(voices); }
  }
  if (supported) {
    loadVoices();
    try { synth.addEventListener('voiceschanged', loadVoices); } catch (e) { synth.onvoiceschanged = loadVoices; }
    [250, 1000, 3000].forEach(t => setTimeout(loadVoices, t));
  }

  /* 긴 문장은 문장 단위로 나눠 Chrome의 긴 발화 끊김을 피한다 */
  function chunks(text) {
    const marked = text.replace(/([.?!])\s+(?=[A-Z])/g, (m, p, i) =>
      /\b(Mr|Mrs|Ms|Dr)$/.test(text.slice(0, i)) ? m : p + '\n');
    return marked.split('\n').flatMap(s => s.length > 150 ? s.split(/(?<=,)\s+(?=and |but |so )/) : [s]);
  }

  function setState(s) { state = s; listeners.state(s); }
  function clearTimers() { clearTimeout(timer); clearInterval(watchdog); timer = watchdog = null; }
  function silence() {
    clearTimers(); current = null; onlineLive = onlinePaused = false;
    if (player) { player.onended = player.onerror = player.onplaying = null; try { player.pause(); } catch (e) {} }
    if (supported) { try { synth.cancel(); } catch (e) {} }
  }

  function fail(message) {
    token++; silence();
    const j = job; job = null;
    setState('idle');
    listeners.error(message);
    if (j && j.onError) j.onError();
  }

  function advance() {
    const prev = job.segments[job.pos];
    job.pos++; job.offset = 0;
    const next = job.segments[job.pos];
    timer = setTimeout(speakNext, next && next.line !== prev.line ? 600 : 60);
  }

  function speakOnline(seg, my) {
    const fallback = () => {
      if (my !== token || !job) return;
      clearTimers(); onlineLive = false;
      player.onended = player.onerror = player.onplaying = null;
      try { player.pause(); } catch (e) {}
      if (!supported) return fail('온라인 음성에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.');
      listeners.error('온라인 AI 음성에 연결하지 못해 기기 음성으로 재생합니다.');
      job.noOnline = true; speakNext();
    };
    player.onplaying = () => { if (my === token) clearTimeout(watchdog); };
    player.onended = () => { if (my === token) { clearTimers(); onlineLive = false; advance(); } };
    player.onerror = fallback;
    player.src = onlineURL(seg.text);
    player.defaultPlaybackRate = player.playbackRate = rate;
    player.preservesPitch = player.webkitPreservesPitch = true;
    onlineLive = true;
    if (job.onLine) job.onLine(seg.line);
    watchdog = setTimeout(fallback, 8000);
    const started = player.play(); // 터치 이벤트 안에서 바로 호출 (iOS Safari)
    if (started) started.catch(e => {
      if (my !== token || e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError') fail('브라우저가 자동 재생을 막았습니다. 재생 버튼을 눌러 주세요.');
      else fallback();
    });
  }

  function speakNext() {
    if (!job) return;
    const seg = job.segments[job.pos];
    if (!seg) {
      const done = job.onDone; job = null; token++;
      setState('idle');
      if (done) done();
      return;
    }
    const my = ++token;
    if (isOnline() && !job.noOnline) return speakOnline(seg, my);
    if (!supported) return fail('이 브라우저는 기기 음성을 지원하지 않습니다.');
    const text = seg.text.slice(job.offset);
    const base = job.offset;
    let u;
    try {
      u = new SpeechSynthesisUtterance(text);
      const same = voices.filter(v => langOf(v) === accent.toLowerCase());
      const voice = same.find(v => v.voiceURI === voiceURI) || same[0];
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = accent;
      u.rate = rate;
    } catch (e) { return fail('음성을 준비하지 못했습니다. 다른 음성을 선택해 보세요.'); }

    let started = false, quiet = 0, waited = 0, finished = false;
    const finish = () => {
      if (my !== token || finished) return;
      finished = true; clearTimers(); current = null;
      advance();
    };
    u.onstart = () => { if (my === token) started = true; };
    u.onboundary = e => { if (my === token && e.charIndex >= 0) { started = true; job.offset = base + e.charIndex; } };
    u.onend = finish;
    u.onerror = e => {
      if (my !== token || e.error === 'canceled' || e.error === 'interrupted') return;
      fail(e.error === 'not-allowed' ? '브라우저가 자동 재생을 막았습니다. 재생 버튼을 눌러 주세요.'
        : '음성 재생에 실패했습니다. 다시 누르거나 다른 음성을 선택해 보세요.');
    };
    current = u; // 참조를 잡아 두지 않으면 onend 가 오지 않는 브라우저가 있다
    if (job.onLine) job.onLine(seg.line);
    try { synth.resume(); synth.speak(u); } catch (e) { return fail('음성 재생에 실패했습니다.'); }

    watchdog = setInterval(() => {
      if (my !== token) return;
      waited += 500;
      if (synth.speaking || synth.pending) { quiet = 0; if (synth.speaking) started = true; }
      else quiet += 500;
      if (!started && waited >= 6000) fail('음성이 시작되지 않았습니다. 기기 음량과 영어 음성 설치를 확인해 주세요.');
      else if (started && quiet >= 1500) finish(); // onend 누락 대비
    }, 500);
  }

  window.Speech = {
    supported,
    on(name, fn) { listeners[name] = fn; if (name === 'voices' && voices.length) fn(voices); },
    get state() { return state; },
    setVoice(v) { voiceURI = v; },
    setAccent(a) { accent = a; },
    setRate(r) { rate = r; },
    /* lines: [{text, line}] */
    play(lines, opts = {}) {
      token++; silence(); job = null;
      if (!supported && !isOnline()) {
        setState('idle');
        listeners.error('이 브라우저는 음성 합성을 지원하지 않습니다. Safari 또는 Chrome에서 열어 주세요.');
        if (opts.onError) opts.onError();
        return;
      }
      const segments = lines.flatMap(l => (isOnline() ? shortChunks(l.text) : chunks(l.text)).map(text => ({ text, line: l.line })));
      job = { segments, pos: 0, offset: 0, ...opts };
      setState('playing');
      speakNext(); // 사용자 터치 이벤트 안에서 동기 호출 (iOS Safari 필수 조건)
    },
    pause() {
      if (state !== 'playing') return;
      if (onlineLive) { onlinePaused = true; clearTimers(); player.pause(); } else { token++; silence(); }
      setState('paused');
    },
    resume() {
      if (state !== 'paused' || !job) return;
      setState('playing');
      if (onlinePaused) { onlinePaused = false; player.play().catch(() => fail('이어 듣기에 실패했습니다. 다시 듣기를 눌러 주세요.')); }
      else speakNext();
    },
    stop() { token++; silence(); job = null; setState('idle'); },
  };
  window.addEventListener('pagehide', () => window.Speech.stop());
})();
