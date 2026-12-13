/* 받아쓰기 채점: 대소문자·문장부호를 무시하고 단어 단위로 정렬 비교 */
(function (root) {
  const NUM = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', fifteen: '15', thirty: '30' };
  const norm = w => {
    const s = w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/:00\b/g, '').replace(/[^a-z0-9]/g, '');
    return NUM[s] || s;
  };
  const tokens = text => text.split(/\s+/).map(raw => ({ raw, key: norm(raw) })).filter(t => t.key);

  function prepare(input, answer) {
    let s = input;
    // off-site 를 off site 로 써도 정답
    (answer.match(/\b\w+-\w+\b/g) || []).forEach(h => {
      s = s.replace(new RegExp('\\b' + h.replace('-', '[\\s-]+') + '\\b', 'gi'), h);
    });
    // $15 를 15 dollars 로 써도 정답
    (answer.match(/\$\d+/g) || []).forEach(m => {
      s = s.replace(new RegExp('\\b(' + m.slice(1) + ')\\s+dollars\\b', 'gi'), '$1');
    });
    return s.replace(/\b([ap])\.\s*m\b\.?/gi, '$1m');
  }

  function compare(answer, input) {
    const a = tokens(answer), b = tokens(prepare(input, answer));
    const n = a.length, m = b.length;
    // 편집 횟수 최소 → 맞은 단어 최대 → 비슷한 단어끼리 짝짓기 순으로 정렬
    const EDIT = 100000;
    const alike = (x, y) => { let k = 0; while (k < 9 && x[k] && x[k] === y[k]) k++; return k; };
    const cost = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 1; i <= n; i++) cost[i][0] = i * EDIT;
    for (let j = 1; j <= m; j++) cost[0][j] = j * EDIT;
    const diag = (i, j) => cost[i - 1][j - 1] + (a[i - 1].key === b[j - 1].key ? -1000 : EDIT - alike(a[i - 1].key, b[j - 1].key));
    for (let i = 1; i <= n; i++)
      for (let j = 1; j <= m; j++)
        cost[i][j] = Math.min(diag(i, j), cost[i - 1][j] + EDIT, cost[i][j - 1] + EDIT);
    const ops = [];
    let i = n, j = m;
    while (i || j) {
      if (i && j && cost[i][j] === diag(i, j)) {
        ops.push({ type: a[i - 1].key === b[j - 1].key ? 'ok' : 'wrong', ref: a[i - 1].raw, typed: b[j - 1].raw }); i--; j--;
      } else if (i && cost[i][j] === cost[i - 1][j] + EDIT) { ops.push({ type: 'missing', ref: a[i - 1].raw }); i--; }
      else { ops.push({ type: 'extra', typed: b[j - 1].raw }); j--; }
    }
    ops.reverse();
    const correct = ops.filter(o => o.type === 'ok').length;
    const total = n + ops.filter(o => o.type === 'extra').length;
    return { ops, correct, total, accuracy: total ? Math.floor(correct / total * 100) : 0 };
  }
  root.Score = { compare };
  if (typeof module !== 'undefined') module.exports = { compare };
})(typeof window !== 'undefined' ? window : globalThis);
