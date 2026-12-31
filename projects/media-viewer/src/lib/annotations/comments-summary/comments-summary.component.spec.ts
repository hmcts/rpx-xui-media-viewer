import { RpxTranslationModule } from 'rpx-xui-translation';
import { ComponentFixture, fakeAsync, inject, TestBed, tick } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Store } from '@ngrx/store';
import { provideMockStore } from '@ngrx/store/testing';
import { NgxDatatableModule } from '@swimlane/ngx-datatable';

import { CommentsSummaryComponent } from './comments-summary.component';
import { PrintService } from '../../print.service';
import { ToolbarEventService } from '../../toolbar/toolbar-event.service';
import { MomentDatePipe } from '../pipes/date/date.pipe';
import * as fromAnnoActions from '../../store/actions/annotation.actions';
import { SharedModule } from '../../shared/shared.module';
import { UnsnakePipe } from '../pipes/unsnake/unsnake.pipe';

describe('CommentsSummaryComponent', () => {
  let component: CommentsSummaryComponent;
  let fixture: ComponentFixture<CommentsSummaryComponent>;
  let printService: PrintService;
  const initialState = {
    'media-viewer': {
      tags: {
        tagNameEnt: {
          tag1: ['a'],
          tag2: ['b'],
          tag3: ['c']
        }
      },
      annotations: {
        commentSummaryFilters: { hasFilter: false, filters: {} }
      },
      document: {
        pages: {}
      }
    }
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        NgxDatatableModule,
        ReactiveFormsModule,
        RouterModule,
        SharedModule,
        RpxTranslationModule.forRoot({
          baseUrl: '',
          debounceTimeMs: 300,
          validity: {
            days: 1
          },
          testMode: true
        })
      ],
      declarations: [CommentsSummaryComponent, MomentDatePipe, UnsnakePipe],
      providers: [PrintService, provideMockStore({ initialState }),]
    })
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(CommentsSummaryComponent);
    component = fixture.componentInstance;
    printService = TestBed.inject(PrintService);

    fixture.detectChanges();
  });

  it('should set focus on container', () => {
    spyOn(component.container.nativeElement, 'focus');

    component.ngOnInit();

    expect(component.container.nativeElement.focus).toHaveBeenCalled();
  });

  it('close',
    inject([ToolbarEventService], (toolbarEvents: ToolbarEventService) => {
      spyOn(toolbarEvents, 'toggleCommentsSummary');
      component.onClose();
      expect(toolbarEvents.toggleCommentsSummary).toHaveBeenCalledWith(false);
    })
  );

  it('print', () => {
    const printSpy = spyOn(printService, 'printElementNatively').and.stub();
    component.onPrint();

    expect(printSpy).toHaveBeenCalled();
  });

  it('should set the page if the content type is pdf',
    inject([ToolbarEventService], (toolbarEvents: ToolbarEventService) => {
      spyOn(toolbarEvents, 'setPage');

      component.contentType = 'pdf';
      component.navigateToPage(4);

      expect(toolbarEvents.setPage).toHaveBeenCalledWith(4);
    })
  );

  it('should not set the page if the content type is not pdf',
    inject([ToolbarEventService], (toolbarEvents: ToolbarEventService) => {
      spyOn(toolbarEvents, 'setPage');

      component.contentType = 'image';
      component.navigateToPage(1);

      expect(toolbarEvents.setPage).toHaveBeenCalledTimes(0);
    })
  );

  it('should toggle the display comment summary state',
    inject([ToolbarEventService],
      (toolbarEvents: ToolbarEventService) => {
        spyOn(toolbarEvents, 'setPage');
        spyOn(toolbarEvents, 'toggleCommentsSummary');
        spyOn(toolbarEvents, 'toggleCommentsPanel');
        component.contentType = 'pdf';

        component.navigateToPage(4);

        expect(toolbarEvents.setPage).toHaveBeenCalled();
        expect(toolbarEvents.toggleCommentsSummary).toHaveBeenCalledWith(false);
        expect(toolbarEvents.toggleCommentsPanel).toHaveBeenCalledWith(true);
      })
  );

  it('should dispatch ClearCommentSummaryFilters action and call buildCheckBoxForm when onClearFilters called',
    inject([Store], (store: Store<{}>) => {
      spyOn(store, 'dispatch').and.callThrough();
      spyOn(component, 'buildCheckBoxForm');
      component.filterErrors = [{ inputId: 'dateRangeFrom-day', message: 'Invalid date' }];
      component.fromFilterValid = false;
      component.toFilterValid = false;
      const action = new fromAnnoActions.ClearCommentSummaryFilters();
      component.onClearFilters();

      expect(store.dispatch).toHaveBeenCalledWith(action);
      expect(component.buildCheckBoxForm).toHaveBeenCalled();
      expect(component.filterErrors).toEqual([]);
      expect(component.fromFilterValid).toBeTrue();
      expect(component.toFilterValid).toBeTrue();
    })
  );

  describe('onFilter', () => {
    const mockTags = {
      tag1: false,
      tag2: false,
      tag3: false
    };

    it('shows and focuses an error summary when the date filters are incomplete', fakeAsync(() => {
      component.showFilters = true;
      component.onFilter();
      fixture.detectChanges();

      const errorSummary = fixture.nativeElement.querySelector('.govuk-error-summary') as HTMLElement;
      const errors = errorSummary.querySelectorAll('li');

      expect(errors.length).toBe(2);
      expect(errors[0].textContent.trim()).toBe('Enter a date in the From date field using DD MM YYYY');
      expect(errors[1].textContent.trim()).toBe('Enter a date in the To date field using DD MM YYYY');

      tick();
      expect(document.activeElement).toBe(errorSummary);
    }));

    it('moves focus to the date input linked from the error summary', () => {
      const dateInput = document.createElement('input');
      dateInput.id = 'dateRangeFrom-day';
      document.body.appendChild(dateInput);
      const preventDefault = jasmine.createSpy('preventDefault');

      component.focusDateInput(dateInput.id, { preventDefault } as any);

      expect(preventDefault).toHaveBeenCalled();
      expect(document.activeElement).toBe(dateInput);
      dateInput.remove();
    });

    it('reports impossible calendar dates and does not apply the filter', inject([Store], fakeAsync((store: Store<{}>) => {
      component.showFilters = true;
      component.filtersFg.patchValue({
        dateRangeFrom: { day: 31, month: 2, year: 2021 },
        dateRangeTo: { day: 1, month: 3, year: 2021 }
      });
      spyOn(store, 'dispatch');

      component.onFilter();
      fixture.detectChanges();

      expect(component.filterErrors).toEqual([
        { inputId: 'dateRangeFrom-day', message: 'Enter a valid date in the From date field using DD MM YYYY' }
      ]);
      expect(store.dispatch).not.toHaveBeenCalled();
      tick();
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.govuk-error-summary'));
    })));

    it('should dispatch ApplyCommentSymmaryFilter with no dateRange filters',
      inject([Store], (store: Store<{}>) => {
        spyOn(store, 'dispatch').and.callThrough();
        const action = new fromAnnoActions.ApplyCommentSymmaryFilter({
          dateRangeTo: null,
          dateRangeFrom: null,
          tagFilters: { ...mockTags }
        });
        component.onFilter();

        expect(store.dispatch).not.toHaveBeenCalledWith(action);
      })
    );

    it('should dispatch ApplyCommentSymmaryFilter with dateRangeTo',
      inject([Store], (store: Store<{}>) => {
        const mockDate = { year: 2021, month: 1, day: 20 };
        component.filtersFg.patchValue({
          dateRangeTo: mockDate
        });

        spyOn(store, 'dispatch').and.callThrough();
        const action = new fromAnnoActions.ApplyCommentSymmaryFilter({
          dateRangeTo: new Date('2021-01-20T00:00:00').getTime(),
          dateRangeFrom: null, tagFilters: { ...mockTags }
        });
        component.onFilter();

        expect(store.dispatch).not.toHaveBeenCalledWith(action);
      })
    );

    it('should dispatch ApplyCommentSymmaryFilter with dateRangeFrom',
      inject([Store], (store: Store<{}>) => {
        const mockDate = { year: 2021, month: 1, day: 20 };
        component.filtersFg.patchValue({
          dateRangeFrom: mockDate
        });

        spyOn(store, 'dispatch').and.callThrough();
        const action = new fromAnnoActions.ApplyCommentSymmaryFilter({
          dateRangeFrom: new Date('2021-01-20T00:00:00').getTime(),
          dateRangeTo: null,
          tagFilters: { ...mockTags }
        });
        component.onFilter();

        expect(store.dispatch).not.toHaveBeenCalledWith(action);
      })
    );

    it('should dispatch ApplyCommentSymmaryFilter with dateRangeFrom and dateRangeTo',
      inject([Store], (store: Store<{}>) => {
        const mockDateFrom = { year: 2021, month: 1, day: 20 };
        const mockDateTo = { year: 2021, month: 2, day: 10 };

        component.filtersFg.patchValue({
          dateRangeFrom: mockDateFrom,
          dateRangeTo: mockDateTo
        });

        spyOn(store, 'dispatch').and.callThrough();
        const action = new fromAnnoActions.ApplyCommentSymmaryFilter({
          dateRangeFrom: new Date('2021-01-20T00:00:00').getTime(),
          dateRangeTo: new Date('2021-02-10T00:00:00').getTime(),
          tagFilters: { ...mockTags }
        });
        component.onFilter();

        expect(store.dispatch).toHaveBeenCalledWith(action);
      })
    );
  });

  it('should invert showFilters value when onFiltersToggle', () => {
    component.showFilters = false;
    component.onFiltersToggle();
    expect(component.showFilters).toBeTruthy();
  });

  it('clears date validation when hiding filters', () => {
    component.showFilters = true;
    component.filterErrors = [{ inputId: 'dateRangeFrom-day', message: 'Invalid date' }];
    component.fromFilterValid = false;
    component.toFilterValid = false;

    component.onFiltersToggle();

    expect(component.showFilters).toBeFalse();
    expect(component.filterErrors).toEqual([]);
    expect(component.fromFilterValid).toBeTrue();
    expect(component.toFilterValid).toBeTrue();
  });
});
