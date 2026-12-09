import type { Game } from './game';
import type { Point } from './types';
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

  private static readonly GRAB_RADIUS = 0.075;
  private static readonly DROP_RADIUS = 0.07;
  onEscape?: () => void;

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

  private onPointerDown = (event: PointerEvent): void => {
    event.preventDefault();
    if (!event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // 上一次手势如果丢了 pointerup（例如在画布外松手），这里顺手清掉，绝不吞掉新的一次按下。
    if (this.activePointer !== null) this.finishGesture(this.activePointer);
    if (this.game.status !== 'running') return;

    const point = this.renderer.clientToBoard(event.clientX, event.clientY);
    const node = this.game.nodeAt(point.x, point.y, Input.GRAB_RADIUS);
    if (node?.team === 'friendly') {
      this.gesture = 'connect';
      this.game.startSelection(node.id);
    } else {
      this.gesture = 'cut';
      this.game.selected = null;
      // 先记录完整划线轨迹，松手时才真正切割。
      this.cutPath = [point];
    }

    this.activePointer = event.pointerId;
    this.lastPoint = point;
    this.lastInside = point;
    this.renderer.gestureMode = this.gesture;
    this.renderer.gestureStart = point;
    this.renderer.gesturePath = this.gesture === 'cut' ? this.cutPath : [];
    this.renderer.dragPoint = point;
    this.canvas.setPointerCapture(event.pointerId);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointer) return;
    event.preventDefault();
    const point = this.renderer.clientToBoard(event.clientX, event.clientY);
    if (this.isInsideBoard(point)) this.lastInside = point;
    if (this.gesture === 'cut' && this.lastPoint && this.isInsideBoard(point)
      && Math.hypot(point.x - this.lastPoint.x, point.y - this.lastPoint.y) > 0.003) {
      this.cutPath.push(point);
    } else if (this.gesture === 'connect') {
      // 只记住掠过的菌球，移开指针时不清空，供画布外松手时兜底。
      const hit = this.game.nodeAt(point.x, point.y, Input.DROP_RADIUS);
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
      const connected = this.game.releaseAt(point.x, point.y, Input.DROP_RADIUS);
      // 甩出画布松手：以拖拽过程中最后掠过的菌球为准。
      if (!connected && !this.isInsideBoard(raw) && this.hoverTargetId && this.game.selected) {
        this.game.connect(this.game.selected, this.hoverTargetId);
        this.game.selected = null;
      }
    } else if (this.gesture === 'cut') {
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
    this.renderer.gestureMode = null;
    this.renderer.gestureStart = null;
    this.renderer.gesturePath = [];
    this.renderer.dragPoint = null;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLElement && event.target.closest('button, input, select, textarea, a')) return;
    if (event.code === 'KeyR') {
      event.preventDefault();
      this.game.reset();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.onEscape?.();
    }
  };
}
