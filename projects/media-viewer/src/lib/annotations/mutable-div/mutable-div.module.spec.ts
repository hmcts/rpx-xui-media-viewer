import { Component } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { KeyboardBoxMoveDirective } from '../annotation-set/annotation-view/rectangle/keyboard-box-move.directive';
import { MutableDivModule } from './mutable-div.module';

@Component({
  standalone: false,
  template: `
    <div style="position:relative;width:300px;height:200px">
      <div mvMutableRectangle mvKeyboardBoxMove
           [movementBounds]="{ containerWidth: 300, containerHeight: 200 }"
           style="position:absolute;left:40px;top:30px;width:80px;height:60px"
           (stopped)="save()"><mv-resize-handles></mv-resize-handles></div>
    </div>`
})
class GestureHost {
  save = jasmine.createSpy('save');
}

describe('Media Viewer annotation gestures', () => {
  let fixture: ComponentFixture<GestureHost>;
  let box: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [GestureHost, KeyboardBoxMoveDirective],
      imports: [MutableDivModule]
    });
    fixture = TestBed.createComponent(GestureHost);
    fixture.detectChanges();
    box = fixture.nativeElement.querySelector('[mvMutableRectangle]');
    // Synthetic pointer IDs cannot be captured by the browser.
    spyOn(box, 'setPointerCapture');
  });

  afterEach(() => fixture.destroy());

  function pointer(target: HTMLElement, type: string, x: number, y: number, options: PointerEventInit = {}): void {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, isPrimary: true, pointerId: 1,
      pointerType: 'mouse', clientX: x, clientY: y, button: 0,
      buttons: type === 'pointerup' ? 0 : 1, ...options
    }));
  }

  it('saves a dragged box and a later keyboard move through the same binding', fakeAsync(() => {
    pointer(box, 'pointerdown', 50, 40);
    pointer(box, 'pointermove', 70, 50);
    pointer(box, 'pointerup', 70, 50);

    expect([box.offsetLeft, box.offsetTop]).toEqual([60, 40]);
    expect(fixture.componentInstance.save).toHaveBeenCalledTimes(1);

    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    tick(500);
    expect(box.offsetLeft).toBe(59);
    expect(fixture.componentInstance.save).toHaveBeenCalledTimes(2);
  }));

  it('keeps the entire rectangle inside the page when dragged past its edge', () => {
    pointer(box, 'pointerdown', 50, 40);
    pointer(box, 'pointermove', 600, 600);
    pointer(box, 'pointerup', 600, 600);

    expect([box.offsetLeft, box.offsetTop]).toEqual([220, 140]);
    expect(fixture.componentInstance.save).toHaveBeenCalledTimes(1);
  });

  it('resizes by the corner without also dragging the rectangle', () => {
    const corner = box.querySelector<HTMLElement>('.BOTTOM-RIGHT');
    expect(corner).withContext('selected rectangle has a resize handle').toBeTruthy();
    pointer(corner, 'pointerdown', 120, 90);
    pointer(box, 'pointermove', 140, 100);
    pointer(box, 'pointerup', 140, 100);

    expect([box.offsetWidth, box.offsetHeight]).toEqual([100, 70]);
    expect([box.offsetLeft, box.offsetTop]).toEqual([40, 30]);
    expect(fixture.componentInstance.save).toHaveBeenCalledTimes(1);
  });

  const resizeCases: { handle: string; expected: number[] }[] = [
    { handle: 'TOP-LEFT', expected: [50, 45, 70, 45] },
    { handle: 'TOP-RIGHT', expected: [40, 45, 90, 45] },
    { handle: 'BOTTOM-RIGHT', expected: [40, 30, 90, 75] },
    { handle: 'BOTTOM-LEFT', expected: [50, 30, 70, 75] },
  ];

  for (const { handle, expected } of resizeCases) {
    it(`resizes only the edges controlled by the ${handle} handle`, () => {
      pointer(box.querySelector<HTMLElement>(`.${handle}`), 'pointerdown', 50, 50);
      pointer(box, 'pointermove', 60, 65);
      pointer(box, 'pointerup', 60, 65);

      expect([box.offsetLeft, box.offsetTop, box.offsetWidth, box.offsetHeight]).toEqual(expected);
      expect(fixture.componentInstance.save).toHaveBeenCalledTimes(1);
    });
  }

  it('ignores secondary buttons and non-primary pointers', () => {
    pointer(box, 'pointerdown', 50, 40, { button: 2 });
    pointer(box, 'pointerdown', 50, 40, { isPrimary: false });
    pointer(box, 'pointermove', 70, 50);
    pointer(box, 'pointerup', 70, 50);

    expect(box.setPointerCapture).not.toHaveBeenCalled();
    expect([box.offsetLeft, box.offsetTop]).toEqual([40, 30]);
    expect(fixture.componentInstance.save).not.toHaveBeenCalled();
  });

  it('ignores another pointer during the active gesture', () => {
    pointer(box, 'pointerdown', 50, 40);
    pointer(box, 'pointermove', 100, 100, { pointerId: 2 });
    pointer(box, 'pointerup', 100, 100, { pointerId: 2 });
    expect([box.offsetLeft, box.offsetTop]).toEqual([40, 30]);
    expect(fixture.componentInstance.save).not.toHaveBeenCalled();

    pointer(box, 'pointermove', 70, 50);
    pointer(box, 'pointerup', 70, 50);
    expect([box.offsetLeft, box.offsetTop]).toEqual([60, 40]);
    expect(fixture.componentInstance.save).toHaveBeenCalledTimes(1);
  });

  it('rolls a resize back to its exact inline geometry when capture is lost', () => {
    Object.assign(box.style, { left: '40.25px', top: '30.5px', width: '80.75px', height: '60.25px' });
    pointer(box.querySelector<HTMLElement>('.TOP-LEFT'), 'pointerdown', 40, 30);
    pointer(box, 'pointermove', 50, 50);
    pointer(box, 'lostpointercapture', 50, 50);
    pointer(box, 'pointerup', 50, 50);

    const { left, top, width, height } = box.style;
    expect([left, top, width, height]).toEqual(['40.25px', '30.5px', '80.75px', '60.25px']);
    expect(fixture.componentInstance.save).not.toHaveBeenCalled();
  });

  it('does not save a pointer preview when a pending keyboard move is followed by cancellation', fakeAsync(() => {
    const savedLeft: number[] = [];
    fixture.componentInstance.save.and.callFake(() => savedLeft.push(box.offsetLeft));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    pointer(box, 'pointerdown', 50, 40);
    pointer(box, 'pointermove', 80, 40);
    tick(500);
    pointer(box, 'pointercancel', 80, 40);

    expect(savedLeft).toEqual([39]);
    expect(box.offsetLeft).toBe(39);
  }));

  it('keeps arrow keys from editing an active pointer preview', fakeAsync(() => {
    pointer(box, 'pointerdown', 50, 40);
    pointer(box, 'pointermove', 70, 40);
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    tick(500);
    expect(box.offsetLeft).toBe(60);
    expect(fixture.componentInstance.save).not.toHaveBeenCalled();

    pointer(box, 'pointerup', 70, 40);
    expect(fixture.componentInstance.save).toHaveBeenCalledTimes(1);
  }));

  it('commits the combined keyboard and pointer edit once', fakeAsync(() => {
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    pointer(box, 'pointerdown', 50, 40);
    pointer(box, 'pointermove', 70, 50);
    pointer(box, 'pointerup', 70, 50);
    tick(500);

    expect([box.offsetLeft, box.offsetTop]).toEqual([59, 40]);
    expect(fixture.componentInstance.save).toHaveBeenCalledTimes(1);
  }));

  it('keeps the opposite edges anchored when shrinking to the minimum size', () => {
    pointer(box.querySelector<HTMLElement>('.TOP-LEFT'), 'pointerdown', 40, 30);
    pointer(box, 'pointermove', 250, 160);
    pointer(box, 'pointerup', 250, 160);

    expect([box.offsetLeft, box.offsetTop, box.offsetWidth, box.offsetHeight]).toEqual([100, 70, 20, 20]);
  });

  it('can grow an existing sub-minimum rectangle without changing the untouched axis', () => {
    Object.assign(box.style, { width: '10px', height: '8px' });
    pointer(box.querySelector<HTMLElement>('.BOTTOM-RIGHT'), 'pointerdown', 50, 35);
    pointer(box, 'pointermove', 55, 35);
    pointer(box, 'pointerup', 55, 35);

    expect([box.offsetWidth, box.offsetHeight]).toEqual([15, 8]);
  });

  it('restores the original position and skips saving a cancelled gesture', () => {
    pointer(box, 'pointerdown', 50, 40);
    pointer(box, 'pointermove', 70, 50);
    expect(box.offsetLeft).toBe(60);
    pointer(box, 'pointercancel', 70, 50);

    expect([box.offsetLeft, box.offsetTop]).toEqual([40, 30]);
    expect(fixture.componentInstance.save).not.toHaveBeenCalled();
  });
});
