import type { Game } from './game';
import type { GameNode, Point } from './types';
import type { Renderer } from './renderer';

type Gesture = 'connect' | 'cut';

export class Input {
  private activePointer: number | null = null;
  private gesture: Gesture | null = null;
  private lastPoint: Point | null = null;
  private cutPath: Point[] = [];
  // 手势过程中最后一个仍在画布内的位置：甩动过快时松手可能已经滑出画布。
  private lastInside: Point | null = null;
  // 连线时最后掠过的目标菌球：松手滑出画布也能连上。
  private hoverTargetId: string | null = null;
  // 双击己方菌球触发能量爆发：记住上一次点在哪个菌球、什么时候。
  private lastTap: { id: string; at: number } | null = null;
  // 切割的“后悔药”：离开起点后回到起点圈里松手 = 取消这一刀。
  private cutArmed = false;
  private cutCancel = false;
  onEscape?: () => void;

  // 命中判定在像素空间做，避免宽高比把判定区拉成椭圆。
  private static readonly PICK_PADDING = 14;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly game: Game,
    private readonly renderer: Renderer,
  ) {
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('lostpointercapture', this.onLostCapture);
    // 兜底：指针在画布外抬起时也能结束手势，避免下一次按下被永远挡住。
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
  }

  // 进入关卡时清掉可能残留的手势状态。
  cancelGesture(): void {
    this.finishGesture(this.activePointer ?? -1);
  }

  private cellAt(point: Point): GameNode | undefined {
    const width = this.renderer.width;
    const height = this.renderer.height;
    if (width <= 1 || height <= 1) return this.game.nodeAt(point.x, point.y);
    const reach = Math.min(width, height) * 0.082 + Input.PICK_PADDING;
    let best: GameNode | undefined;
    let bestDistance = Infinity;
    for (const node of this.game.nodes) {
      const distance = Math.hypot((node.x - point.x) * width, (node.y - point.y) * height);
      if (distance > reach || distance >= bestDistance) continue;
      best = node;
      bestDistance = distance;
    }
    return best;
  }

  private beginGesture(event: PointerEvent, point: Point, gesture: Gesture): void {
    this.activePointer = event.pointerId;
    this.gesture = gesture;
    this.lastPoint = point;
    this.lastInside = point;
    this.cutArmed = false;
    this.cutCancel = false;
    this.renderer.gestureMode = gesture;
    this.renderer.gestureStart = point;
    this.renderer.gesturePath = gesture === 'cut' ? this.cutPath : [];
    this.renderer.gestureArmed = false;
    this.renderer.gestureCancel = false;
    this.renderer.dragPoint = point;
    this.canvas.setPointerCapture(event.pointerId);
  }

  /** 取消区半径（像素）：和画布上画出来的那个圈保持一致。 */
  private cancelRadius(): number {
    return Math.min(this.renderer.width, this.renderer.height) * 0.055;
  }

  private onPointerDown = (event: PointerEvent): void => {
    event.preventDefault();
    if (!event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // 上一次手势如果丢了 pointerup（例如在画布外松手），这里顺手清掉，绝不吞掉新的一次按下。
    if (this.activePointer !== null) this.finishGesture(this.activePointer);
    if (this.game.status !== 'running') return;

    const point = this.renderer.clientToBoard(event.clientX, event.clientY);
    const node = this.cellAt(point);
    const from = this.game.selected;
    // 触屏手指比鼠标粗，划线判定放宽一点，松手前的预览用的是同一个范围。
    this.game.cutSlack = event.pointerType === 'touch' ? 1.8 : 1;

    if (node && node.team === 'friendly') {
      // 双击己方菌球 = 能量爆发：付一笔能量换 5 秒加速，不进入连线。
      const now = performance.now();
      if (this.lastTap && this.lastTap.id === node.id && now - this.lastTap.at <= 320) {
        this.lastTap = null;
        if (this.game.burst(node.id)) {
          this.game.selected = node.id;
          this.renderer.dragPoint = null;
          return;
        }
        this.game.onSound?.('blocked');
      } else {
        this.lastTap = { id: node.id, at: now };
      }
      // 已有选择时点另一个己方菌球：能连就直接连，连不上就切换选择。
      if (from && from !== node.id && this.game.connect(from, node.id)) {
        this.finishGesture(event.pointerId);
        return;
      }
      this.cutPath = [];
      this.game.startSelection(node.id);
      this.beginGesture(event, point, 'connect');
      return;
    }

    if (node && from) {
      // 点敌方/中立菌球：被菌核挡住时给出反馈并保留选择，不当成切割起手。
      const source = this.game.nodeById(from);
      if (source && this.game.blocksLine(source, node)) {
        this.game.onSound?.('blocked');
        this.finishGesture(event.pointerId);
        return;
      }
      if (this.game.connect(from, node.id)) {
        this.finishGesture(event.pointerId);
        return;
      }
    }

    // 空白处或连接失败：进入切割，松手时才真正切开。
    this.cutPath = [point];
    this.game.selected = null;
    this.beginGesture(event, point, 'cut');
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointer) return;
    event.preventDefault();
    const point = this.renderer.clientToBoard(event.clientX, event.clientY);
    if (this.isInsideBoard(point)) this.lastInside = point;
    if (this.gesture === 'cut') {
      if (this.lastPoint && this.isInsideBoard(point)
        && Math.hypot(point.x - this.lastPoint.x, point.y - this.lastPoint.y) > 0.003) {
        this.cutPath.push(point);
      }
      // 离开起点一段距离后才“上膛”，避免刚起手就被判成取消。
      const start = this.renderer.gestureStart;
      if (start) {
        const width = this.renderer.width;
        const height = this.renderer.height;
        const radius = this.cancelRadius();
        const distance = Math.hypot((point.x - start.x) * width, (point.y - start.y) * height);
        if (!this.cutArmed && distance > radius * 1.6) this.cutArmed = true;
        this.cutCancel = this.cutArmed && distance <= radius;
        this.renderer.gestureArmed = this.cutArmed;
        this.renderer.gestureCancel = this.cutCancel;
      }
    } else if (this.gesture === 'connect') {
      // 只记住掠过的菌球，移开指针时不清空，供画布外松手时兜底。
      const hit = this.cellAt(point);
      if (hit && hit.id !== this.game.selected) this.hoverTargetId = hit.id;
    }
    this.lastPoint = point;
    this.renderer.dragPoint = this.isInsideBoard(point) ? point : this.lastInside ?? point;
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointer) return;
    event.preventDefault();
    const raw = this.renderer.clientToBoard(event.clientX, event.clientY);
    // 松手时指针滑出画布，就回退到最后一个有效位置，避免整次操作白做。
    const point = this.isInsideBoard(raw) ? raw : this.lastInside ?? raw;
    if (this.gesture === 'connect') {
      const target = this.cellAt(point);
      const from = this.game.selected;
      if (target && from && target.id !== from) {
        this.game.connect(from, target.id);
      } else if (!this.isInsideBoard(raw) && this.hoverTargetId && from) {
        // 甩出画布松手：以拖拽过程中最后掠过的菌球为准。
        this.game.connect(from, this.hoverTargetId);
      }
    } else if (this.gesture === 'cut') {
      // 拖回起点的圈里松手 = 这一刀不算，什么都不切。
      if (this.cutCancel) {
        this.game.onSound?.('retreat');
        this.finishGesture(event.pointerId);
        return;
      }
      if (this.cutPath.length === 0) this.cutPath.push(point);
      else if (Math.hypot(point.x - this.cutPath[this.cutPath.length - 1].x, point.y - this.cutPath[this.cutPath.length - 1].y) > 0.001) {
        this.cutPath.push(point);
      }
      for (let index = 0; index < this.cutPath.length; index += 1) {
        const from = index === 0 ? this.cutPath[0] : this.cutPath[index - 1];
        this.game.cutAlong(from, this.cutPath[index]);
      }
    }
    this.finishGesture(event.pointerId);
  };

  private isInsideBoard(point: Point): boolean {
    return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
  }

  private onPointerCancel = (event: PointerEvent): void => {
    if (event.pointerId === this.activePointer) this.finishGesture(event.pointerId);
  };

  private onLostCapture = (): void => {
    this.finishGesture(this.activePointer ?? -1);
  };

  private finishGesture(pointerId: number): void {
    if (pointerId >= 0 && this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    this.activePointer = null;
    this.gesture = null;
    this.lastPoint = null;
    this.lastInside = null;
    this.hoverTargetId = null;
    this.cutPath = [];
    this.cutArmed = false;
    this.cutCancel = false;
    this.renderer.gestureMode = null;
    this.renderer.gestureStart = null;
    this.renderer.gesturePath = [];
    this.renderer.gestureArmed = false;
    this.renderer.gestureCancel = false;
    this.renderer.dragPoint = null;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLElement && event.target.closest('button, input, select, textarea, a')) return;
    if (event.code === 'KeyR') {
      event.preventDefault();
      this.game.reset();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      // 正在划线切割时，Esc 先撤销这一刀，而不是直接弹出暂停菜单。
      if (this.gesture === 'cut') {
        this.game.onSound?.('retreat');
        this.finishGesture(this.activePointer ?? -1);
        return;
      }
      this.onEscape?.();
    }
  };
}
