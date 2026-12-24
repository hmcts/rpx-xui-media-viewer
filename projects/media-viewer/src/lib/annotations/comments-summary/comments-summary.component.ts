import { Component, Input, ViewChild, ElementRef, OnInit, OnDestroy, inject } from '@angular/core';
import { AbstractControl, FormBuilder, FormControl, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { combineLatest, Observable, Subscription } from 'rxjs';
import { select, Store } from '@ngrx/store';

import { PrintService } from '../../print.service';
import { ToolbarEventService } from '../../toolbar/toolbar-event.service';
import * as fromSelectors from '../../store/selectors/annotation.selectors';
import * as fromStore from '../../store/reducers/reducers';
import * as fromAnnoActions from '../../store/actions/annotation.actions';
import * as fromTagSelectors from '../../store/selectors/tag.selectors';

const calendarDateValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const { day, month, year } = control.value || {};
  if ([day, month, year].some(value => value === '' || value === null || value === undefined)) {
    return null;
  }

  const numericDay = Number(day);
  const numericMonth = Number(month);
  const numericYear = Number(year);
  if (!Number.isInteger(numericDay) || !Number.isInteger(numericMonth) || !Number.isInteger(numericYear) ||
      numericDay < 1 || numericDay > 31 || numericMonth < 1 || numericMonth > 12 ||
      numericYear < 1000 || numericYear > 9999) {
    return { invalidDate: true };
  }

  const date = new Date(numericYear, numericMonth - 1, numericDay);
  return date.getFullYear() === numericYear && date.getMonth() === numericMonth - 1 && date.getDate() === numericDay
    ? null
    : { invalidDate: true };
};

@Component({
    selector: 'mv-comments-summary',
    templateUrl: './comments-summary.component.html',
    standalone: false
})
export class CommentsSummaryComponent implements OnInit, OnDestroy {
  private store = inject<Store<fromStore.AnnotationSetState>>(Store);
  private readonly printService = inject(PrintService);
  private readonly toolbarEvents = inject(ToolbarEventService);
  private fb = inject(FormBuilder);


  @Input() title: string;
  @Input() contentType: string;
  @ViewChild('outerContainer', { static: true }) container: ElementRef;
  @ViewChild('commentContainer', { static: false }) commentsTable: ElementRef;
  @ViewChild('errorSummary', { static: false }) errorSummary: ElementRef<HTMLElement>;
  public comments$: Observable<any>;
  public filtersFg: FormGroup;
  private $subscriptions: Subscription;
  allTags$: Observable<{ key: string; length: number }[]>;
  showFilters = false;
  hasFilter = false;
  fromFilterValid: boolean = true;
  toFilterValid: boolean = true;
  fromFilterError = 'Enter a date in the From field using DD MM YYYY';
  toFilterError = 'Enter a date in the To field using DD MM YYYY';
  filterErrors: { inputId: string; message: string }[] = [];

  ngOnInit(): void {
    this.filtersFg = this.fb.group({
      dateRangeFrom: new FormGroup({
        day: new FormControl('', [Validators.required]),
        month: new FormControl('', [Validators.required]),
        year: new FormControl('', [Validators.required])
      }, calendarDateValidator),
      dateRangeTo: new FormGroup({
        day: new FormControl('', [Validators.required]),
        month: new FormControl('', [Validators.required]),
        year: new FormControl('', [Validators.required])
      }, calendarDateValidator),
      tagFilters: this.fb.group({}),
    });
    this.comments$ = this.store.pipe(select(fromSelectors.getCommentSummary));
    this.buildCheckBoxForm();
    this.container.nativeElement.focus();
  }

  buildCheckBoxForm() {
    this.filtersFg.reset();
    const checkboxes = <FormGroup>this.filtersFg.get('tagFilters');
    const filters$ = this.store.pipe(select(fromSelectors.getCommentSummaryFilters));
    this.allTags$ = this.store.pipe(select(fromTagSelectors.getAllTagsArr));
    this.$subscriptions = combineLatest([this.allTags$, filters$]).subscribe(([tags, filters]) => {
      this.hasFilter = filters.hasFilter;
      tags.forEach((val) => {
        const checkBoxValue = (filters.filters.tagFilters &&
          filters.filters.tagFilters.hasOwnProperty(val.key)) ?
          filters.filters.tagFilters[val.key] : false;
        checkboxes.addControl(val.key, new FormControl(checkBoxValue));
      });
      this.filtersFg.updateValueAndValidity();
    });
  }

  onClearFilters() {
    this.store.dispatch(new fromAnnoActions.ClearCommentSummaryFilters());
    this.clearFilterValidation();
    this.buildCheckBoxForm();
  }

  private clearFilterValidation(): void {
    this.filterErrors = [];
    this.fromFilterValid = true;
    this.toFilterValid = true;
  }

  onFilter() {
    const { value } = this.filtersFg;

    const fromDateGroup = this.filtersFg.controls['dateRangeFrom'];
    const toDateGroup = this.filtersFg.controls['dateRangeTo'];
    const dateRangeFrom = fromDateGroup.valid ?
      new Date(value.dateRangeFrom.year, value.dateRangeFrom.month - 1, value.dateRangeFrom.day).getTime() : null;
    const dateRangeTo = toDateGroup.valid ?
      new Date(value.dateRangeTo.year, value.dateRangeTo.month - 1, value.dateRangeTo.day).getTime() : null;

    this.fromFilterValid = fromDateGroup.valid;
    this.toFilterValid = toDateGroup.valid;
    this.fromFilterError = this.getDateErrorMessage(value.dateRangeFrom, 'From date', fromDateGroup.hasError('invalidDate'));
    this.toFilterError = this.getDateErrorMessage(value.dateRangeTo, 'To date', toDateGroup.hasError('invalidDate'));

    if (this.filtersFg.valid) {
      this.filterErrors = [];
      this.store.dispatch(new fromAnnoActions.ApplyCommentSymmaryFilter({ ...value, dateRangeFrom, dateRangeTo }));
    } else {
      this.filterErrors = [];
      if (!this.fromFilterValid) {
        this.filterErrors.push({ inputId: 'dateRangeFrom-day', message: this.fromFilterError });
      }
      if (!this.toFilterValid) {
        this.filterErrors.push({ inputId: 'dateRangeTo-day', message: this.toFilterError });
      }
      setTimeout(() => this.errorSummary?.nativeElement.focus());
    }
  }

  private hasCompleteDate(value: { day: unknown; month: unknown; year: unknown }): boolean {
    return [value.day, value.month, value.year].every(part => part !== '' && part !== null && part !== undefined);
  }

  private getDateErrorMessage(
    value: { day: unknown; month: unknown; year: unknown },
    label: string,
    hasInvalidCalendarDate: boolean
  ): string {
    const isComplete = this.hasCompleteDate(value);
    return isComplete && hasInvalidCalendarDate
      ? `Enter a valid date in the ${label} field using DD MM YYYY`
      : `Enter a date in the ${label} field using DD MM YYYY`;
  }

  focusDateInput(inputId: string, event: Event): void {
    event.preventDefault();
    document.getElementById(inputId)?.focus();
  }

  onFiltersToggle() {
    this.showFilters = !this.showFilters;
    if (!this.showFilters) {
      this.clearFilterValidation();
    }
  }

  public onClose(): void {
    this.toolbarEvents.toggleCommentsSummary(false);
  }

  public onPrint(): void {
    this.printService.printElementNatively(this.commentsTable.nativeElement, 1000, 900);
  }

  navigateToPage(pageNumber: number) {
    if (this.contentType === 'pdf') {
      this.toolbarEvents.setPage(pageNumber);
    }
    this.toolbarEvents.toggleCommentsSummary(false);
    this.toolbarEvents.toggleCommentsPanel(true);
  }

  ngOnDestroy(): void {
    this.$subscriptions.unsubscribe();
  }
}
