import { Component, Directive, ElementRef, HostListener, Input, NgModule, OnDestroy, inject } from '@angular/core';
import { BoxMovementBounds, KeyboardBoxMoveDirective } from '../annotation-set/annotation-view/rectangle/keyboard-box-move.directive';

const MINIMUM_RESIZE_SIZE = 20;

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  left: number;
  top: number;
  width: number;
  height: number;
  handle: string;
  original: Pick<CSSStyleDeclaration, 'left' | 'top' | 'width' | 'height'>;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function resizeAxis(start: number, size: number, delta: number, limit: number, moveStart: boolean): [number, number] {
  const end = start + size;
  const fixed = clamp(moveStart ? end : start, 0, limit);
  const available = moveStart ? fixed : limit - fixed;
  // Keep existing small rectangles editable and fit them into the available space.
  const minimum = Math.min(size, MINIMUM_RESIZE_SIZE, available);

  if (moveStart) {
    const nextStart = clamp(start + delta, 0, fixed - minimum);
    return [nextStart, fixed - nextStart];
  }

  const nextEnd = clamp(end + delta, fixed + minimum, limit);
  return [fixed, nextEnd - fixed];
}

@Component({
  selector: 'mv-resize-handles',
  standalone: false,
  template: `
    @for (handle of handles; track handle) {
      <span aria-hidden="true" [class]="handle" [attr.data-handle]="handle"></span>
    }
  `,
  styleUrls: ['./mutable-rectangle.component.scss']
})
export class ResizeHandlesComponent {
  readonly handles = ['TOP-LEFT', 'TOP-RIGHT', 'BOTTOM-RIGHT', 'BOTTOM-LEFT'];
}

@Directive({
  selector: '[mvMutableRectangle]',
  standalone: false,
  host: { style: 'touch-action: none; user-select: none' }
})
export class MutableRectangleDirective implements OnDestroy {
  @Input() movementBounds?: BoxMovementBounds;

  private gesture?: Gesture;
  private readonly keyboard = inject(KeyboardBoxMoveDirective, { optional: true, self: true });

  constructor(private readonly element: ElementRef<HTMLElement>) {}

  @HostListener('pointerdown', ['$event'])
  start(event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary || this.gesture || !Number.isFinite(event.clientX)) {
      return;
    }

    const host = this.element.nativeElement;
    host.setPointerCapture(event.pointerId);
    const { left, top, width, height } = host.style;
    this.gesture = {
      original: { left, top, width, height },
      pointer: event.pointerId, x: event.clientX, y: event.clientY,
      left: parseFloat(left) || host.offsetLeft, top: parseFloat(top) || host.offsetTop,
      width: parseFloat(width) || host.offsetWidth, height: parseFloat(height) || host.offsetHeight,
      handle: (event.target as HTMLElement).dataset.handle || ''
    };
    this.keyboard?.beginPointerEdit();
  }

  @HostListener('pointermove', ['$event'])
  move(event: PointerEvent): void {
    const start = this.gesture;
    if (!start || event.pointerId !== start.pointer) {
      return;
    }

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const maxX = this.movementBounds?.containerWidth ?? Infinity;
    const maxY = this.movementBounds?.containerHeight ?? Infinity;
    const style = this.element.nativeElement.style;

    if (!start.handle) {
      style.left = clamp(start.left + dx, 0, maxX - start.width) + 'px';
      style.top = clamp(start.top + dy, 0, maxY - start.height) + 'px';
      return;
    }

    const [left, width] = resizeAxis(start.left, start.width, dx, maxX, start.handle.includes('LEFT'));
    const [top, height] = resizeAxis(start.top, start.height, dy, maxY, start.handle.includes('TOP'));
    style.left = left + 'px';
    style.width = width + 'px';
    style.top = top + 'px';
    style.height = height + 'px';
  }

  @HostListener('pointerup', ['$event'])
  finish(event: PointerEvent): void {
    if (!this.gesture || event.pointerId !== this.gesture.pointer) {
      return;
    }
    this.release();
    this.keyboard?.endPointerEdit(false);
    const host = this.element.nativeElement;
    host.dispatchEvent(new CustomEvent('stopped', { bubbles: true, detail: host }));
  }

  @HostListener('lostpointercapture', ['$event'])
  @HostListener('pointercancel', ['$event'])
  cancel(event: PointerEvent): void {
    const start = this.gesture;
    if (start && event.pointerId === start.pointer) {
      this.restorePreview();
      this.keyboard?.endPointerEdit(true);
    }
  }

  abortPreview({ left, top, width, height }: Pick<Gesture, 'left' | 'top' | 'width' | 'height'>): void {
    if (this.gesture) {
      Object.assign(this.element.nativeElement.style, {
        left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px'
      });
      this.release();
      this.keyboard?.endPointerEdit(false);
    }
  }

  private restorePreview(): void {
    Object.assign(this.element.nativeElement.style, this.gesture.original);
    this.release();
  }

  ngOnDestroy(): void {
    this.release();
  }

  private release(): void {
    const pointer = this.gesture?.pointer;
    this.gesture = undefined;
    const host = this.element.nativeElement;
    if (pointer !== undefined && host.hasPointerCapture(pointer)) {
      host.releasePointerCapture(pointer);
    }
  }
}

@NgModule({
  declarations: [MutableRectangleDirective, ResizeHandlesComponent],
  exports: [MutableRectangleDirective, ResizeHandlesComponent]
})
export class MutableDivModule {}
