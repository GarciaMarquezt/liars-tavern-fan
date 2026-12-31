// 独立计时器：页面切到后台时，尽量保持房主牌局、AI 回合与心跳按时推进。
let timer = null;

self.onmessage = (event) => {
  const data = event.data || {};
  if (data.cmd === 'start') {
    if (timer) clearInterval(timer);
    timer = setInterval(() => self.postMessage({ type: 'tick' }), Math.max(100, Number(data.ms) || 300));
  } else if (data.cmd === 'stop') {
    if (timer) clearInterval(timer);
    timer = null;
  }
};
