import type { Game } from './game';
import type { Point } from './types';
import type { Renderer } from './renderer';

type Gesture = 'connect' | 'cut';

export class Input {
  private activePointer: number | null = null;
  private gesture: Gesture | null = null;
  private lastPoint: Point | null = null;
  private cutPath: Point[] = [];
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
    window.addEventListener('keydown', this.onKeyDown);
  }

  private onPointerDown = (event: PointerEvent): void => {
    event.preventDefault();
    if (this.activePointer !== null || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (this.game.status !== 'running') return;

    const point = this.renderer.clientToBoard(event.clientX, event.clientY);
    const node = this.game.nodeAt(point.x, point.y);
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
    if (this.gesture === 'cut' && this.lastPoint
      && Math.hypot(point.x - this.lastPoint.x, point.y - this.lastPoint.y) > 0.003) {
      this.cutPath.push(point);
    }
    this.lastPoint = point;
    this.renderer.dragPoint = point;
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointer) return;
    event.preventDefault();
    const point = this.renderer.clientToBoard(event.clientX, event.clientY);
    if (this.gesture === 'connect') this.game.releaseAt(point.x, point.y);
    else if (this.gesture === 'cut') {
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
