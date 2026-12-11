import { Directive, ElementRef, EventEmitter, HostListener, Input, OnDestroy, Output, inject } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';

export interface BoxMovementBounds {
  containerWidth: number;
  containerHeight: number;
}

@Directive({
  selector: '[mvKeyboardBoxMove]',
  standalone: false
})
export class KeyboardBoxMoveDirective implements OnDestroy {
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);


  @Input() enabled = true;
  @Input() incrementSmall = 1;
  @Input() incrementLarge = 10;
  @Input() movementBounds: BoxMovementBounds;

  @Output() keyboardMovingChange = new EventEmitter<boolean>();
  @Output() boxDelete = new EventEmitter<void>();

  private moveSubject = new Subject<void>();
  private moveSubscription: Subscription;
  private isMoving = false;
  private pointerActive = false;

  constructor() {
    this.moveSubscription = this.moveSubject
      .pipe(debounceTime(500))
      .subscribe(() => {
        if (!this.pointerActive && this.isMoving) {
          this.setMoving(false);
          this.emitStoppedEvent();
        }
      });
  }

  beginPointerEdit(): void {
    this.pointerActive = true;
  }

  endPointerEdit(cancelled: boolean): void {
    this.pointerActive = false;
    if (this.isMoving) {
      this.setMoving(false);
      if (cancelled) {
        this.emitStoppedEvent();
      }
    }
  }

  ngOnDestroy(): void {
    if (this.moveSubscription) {
      this.moveSubscription.unsubscribe();
    }
    this.moveSubject.complete();
  }

  @HostListener('keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      if (!this.pointerActive) {
        this.boxDelete.emit();
      }
      return;
    }

    if (!this.enabled) {
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (!this.pointerActive) {
        this.moveBox(event);
      }
    }
  }

  private moveBox(event: KeyboardEvent): void {
    const element = this.elementRef.nativeElement;
    const increment = event.shiftKey ? this.incrementLarge : this.incrementSmall;

    if (!this.isMoving) {
      this.setMoving(true);
    }

    // TODO STYLE: Replace inline styles with CSS classes
    const currentTop = parseFloat(element.style.top) || 0;
    const currentLeft = parseFloat(element.style.left) || 0;
    const currentWidth = element.offsetWidth;
    const currentHeight = element.offsetHeight;

    let newTop = currentTop;
    let newLeft = currentLeft;

    switch (event.key) {
      case 'ArrowUp':
        newTop = currentTop - increment;
        break;
      case 'ArrowDown':
        newTop = currentTop + increment;
        break;
      case 'ArrowLeft':
        newLeft = currentLeft - increment;
        break;
      case 'ArrowRight':
        newLeft = currentLeft + increment;
        break;
    }

    if (this.movementBounds) {
      newTop = Math.max(0, Math.min(newTop, this.movementBounds.containerHeight - currentHeight));
      newLeft = Math.max(0, Math.min(newLeft, this.movementBounds.containerWidth - currentWidth));
    }

    element.style.top = `${newTop}px`;
    element.style.left = `${newLeft}px`;

    this.moveSubject.next();
  }

  private setMoving(moving: boolean): void {
    if (this.isMoving !== moving) {
      this.isMoving = moving;
      this.keyboardMovingChange.emit(moving);
    }
  }

  private emitStoppedEvent(): void {
    const element = this.elementRef.nativeElement;

    const wasFocused = document.activeElement === element;

    const stoppedEvent = new CustomEvent('stopped', {
      detail: element,
      bubbles: true
    });
    element.dispatchEvent(stoppedEvent);

    if (wasFocused) {
      setTimeout(() => {
        try {
          element.focus({ preventScroll: true });
        } catch {
          element.focus();
        }
      }, 50);
    }
  }
}
