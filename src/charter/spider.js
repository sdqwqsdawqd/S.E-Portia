// Паук живёт в самом списке разделов: один код для боковой панели и мобильных вкладок.
// Он ходит между пунктами и оставляет быстро тающие следы лап.
export class SpiderWalker {
  constructor(container, itemSelector) {
    this.container = container;
    this.itemSelector = itemSelector;
    this.doc = container.ownerDocument;
    this.win = this.doc.defaultView;
    this.currentTarget = null;
    this.animationFrame = null;
    this.runId = 0;
    this.lastPrintAt = -Infinity;
    this.printIndex = 0;
    this.legStep = 0;
    this.lastPoint = null;
    this.legOrder = [0, 5, 2, 7, 4, 1, 6, 3];
    this.legDelays = [120, 90, 145, 105, 130, 85, 155, 100];

    this.layer = this.doc.createElement('span');
    this.layer.className = 'spider-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    this.container.appendChild(this.layer);

    this.prints = Array.from({ length: 32 }, () => {
      const print = this.doc.createElement('span');
      print.className = 'spider-print';
      print.appendChild(this.doc.createElement('i'));
      this.layer.appendChild(print);
      return print;
    });

    this.resizeLayer();
    this.onResize = () => {
      this.resizeLayer();
      if (this.currentTarget) this.walkTo(this.currentTarget);
    };
    this.win.addEventListener('resize', this.onResize);
  }

  destroy() {
    this.stop();
    this.win.removeEventListener('resize', this.onResize);
    this.layer.remove();
  }

  resizeLayer() {
    this.layer.style.width = `${Math.max(this.container.scrollWidth, this.container.clientWidth)}px`;
  }

  items() {
    return Array.from(this.container.querySelectorAll(this.itemSelector));
  }

  itemIndex(targetId) {
    return this.items().findIndex((item) => item.dataset.target === targetId);
  }

  wanderPoint(item, progress) {
    const containerRect = this.container.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    const left = rect.left - containerRect.left + this.container.scrollLeft;
    const top = rect.top - containerRect.top + this.container.scrollTop;
    const { width, height } = rect;
    const phase = progress * Math.PI * 2;
    const xRatio = 0.5 + Math.sin(phase * 1.07 + 0.8) * 0.25 + Math.sin(phase * 2.41 + 2.2) * 0.1;
    const yRatio = 0.5 + Math.cos(phase * 1.43 + 1.6) * 0.2 + Math.sin(phase * 3.17 + 0.5) * 0.08;
    const x = left + Math.max(12, width * 0.12)
      + Math.min(Math.max(xRatio, 0.08), 0.92) * Math.max(width - Math.max(24, width * 0.24), 1);
    const y = top + Math.max(7, height * 0.2)
      + Math.min(Math.max(yRatio, 0.1), 0.9) * Math.max(height - Math.max(14, height * 0.4), 1);
    return { x, y };
  }

  legPoint(point, leg) {
    const footprints = [
      { forward: 6, sideways: -10 }, { forward: 6, sideways: 10 },
      { forward: 2, sideways: -7 }, { forward: 2, sideways: 7 },
      { forward: -2, sideways: -7 }, { forward: -2, sideways: 7 },
      { forward: -6, sideways: -10 }, { forward: -6, sideways: 10 },
    ];
    const offset = footprints[leg];
    const heading = ((point.angle || 0) - 90) * (Math.PI / 180);
    const forwardX = Math.cos(heading);
    const forwardY = Math.sin(heading);
    return {
      x: point.x + forwardX * offset.forward - forwardY * offset.sideways,
      y: point.y + forwardY * offset.forward + forwardX * offset.sideways,
      angle: point.angle,
    };
  }

  dropPrint(point, now) {
    // Лапы касаются поверхности по одной, в диагональной последовательности.
    if (now - this.lastPrintAt < this.legDelays[this.legStep]) return;
    this.lastPrintAt = now;
    const leg = this.legOrder[this.legStep];
    this.legStep = (this.legStep + 1) % this.legOrder.length;
    const print = this.prints[this.printIndex];
    this.printIndex = (this.printIndex + 1) % this.prints.length;
    const foot = this.legPoint(point, leg);

    print.classList.remove('is-visible');
    print.style.transition = 'none';
    print.style.transform = `translate(${foot.x}px, ${foot.y}px) rotate(${foot.angle || 0}deg)`;
    void print.offsetWidth;
    print.style.transition = '';
    print.classList.add('is-visible');
  }

  stop() {
    this.runId += 1;
    if (this.animationFrame) this.win.cancelAnimationFrame(this.animationFrame);
    this.animationFrame = null;
  }

  startPatrol(targetId) {
    const item = this.items().find((entry) => entry.dataset.target === targetId);
    if (!item || !this.container.getClientRects().length) return;

    const runId = this.runId;
    const startedAt = this.win.performance.now();
    const patrol = (now) => {
      if (runId !== this.runId) return;
      const point = this.wanderPoint(item, (now - startedAt) / 7800);
      const next = this.wanderPoint(item, (now - startedAt + 40) / 7800);
      point.angle = Math.atan2(next.y - point.y, next.x - point.x) * (180 / Math.PI) + 90;
      this.lastPoint = point;
      this.dropPrint(point, now);
      this.animationFrame = this.win.requestAnimationFrame(patrol);
    };
    this.animationFrame = this.win.requestAnimationFrame(patrol);
  }

  walkTo(targetId) {
    const items = this.items();
    const destination = items.findIndex((item) => item.dataset.target === targetId);
    if (destination === -1) return;

    this.stop();
    this.resizeLayer();

    if (this.currentTarget === null || this.currentTarget === targetId) {
      this.currentTarget = targetId;
      this.lastPoint = this.wanderPoint(items[destination], 0.05);
      this.startPatrol(targetId);
      return;
    }

    const origin = this.itemIndex(this.currentTarget);
    if (origin === -1) {
      this.currentTarget = targetId;
      this.startPatrol(targetId);
      return;
    }

    // Маршрут проходит через каждую кнопку, но не через их центр — похоже на блуждание, а не на линейку.
    const direction = destination > origin ? 1 : -1;
    const route = [this.lastPoint || this.wanderPoint(items[origin], 0.23)];
    let order = 1;
    for (let index = origin + direction; ; index += direction) {
      route.push(this.wanderPoint(items[index], 0.17 + order * 0.19));
      if (index === destination) break;
      order += 1;
    }

    const runId = this.runId;
    const startedAt = this.win.performance.now();
    const duration = Math.max(620, (route.length - 1) * 470);
    const move = (now) => {
      if (runId !== this.runId) return;

      const rawProgress = Math.min((now - startedAt) / duration, 1);
      const progress = rawProgress * rawProgress * (3 - 2 * rawProgress);
      const scaled = progress * (route.length - 1);
      const segment = Math.min(Math.floor(scaled), route.length - 2);
      const localProgress = scaled - segment;
      const from = route[segment];
      const to = route[segment + 1] || from;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.hypot(dx, dy) || 1;
      const curveDirection = (segment % 2 === 0 ? 1 : -1) * direction;
      const curveSize = Math.min(24, Math.max(8, distance * 0.16)) * curveDirection;
      const normalX = -dy / distance;
      const normalY = dx / distance;
      const arc = 4 * localProgress * (1 - localProgress);
      const x = from.x + dx * localProgress + normalX * curveSize * arc;
      const y = from.y + dy * localProgress + normalY * curveSize * arc;
      const tangentX = dx + normalX * curveSize * 4 * (1 - 2 * localProgress);
      const tangentY = dy + normalY * curveSize * 4 * (1 - 2 * localProgress);
      const point = { x, y, angle: Math.atan2(tangentY, tangentX) * (180 / Math.PI) + 90 };

      this.lastPoint = point;
      this.dropPrint(point, now);

      if (progress < 1) {
        this.animationFrame = this.win.requestAnimationFrame(move);
        return;
      }
      this.currentTarget = targetId;
      this.startPatrol(targetId);
    };
    this.animationFrame = this.win.requestAnimationFrame(move);
  }
}
