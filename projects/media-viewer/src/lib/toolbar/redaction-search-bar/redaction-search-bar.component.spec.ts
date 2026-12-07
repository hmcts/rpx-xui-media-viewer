import { RpxTranslationModule } from 'rpx-xui-translation';

import { ComponentFixture, TestBed, fakeAsync, tick, flush, inject } from '@angular/core/testing';
import { RedactionSearchBarComponent } from './redaction-search-bar.component';
import { HighlightCreateService } from '../../annotations/annotation-set/annotation-create/highlight-create/highlight-create.service';
import { SearchMode, SearchResultsCount, SearchType, ToolbarEventService } from '../toolbar-event.service';
import { ToolbarButtonVisibilityService } from '../toolbar-button-visibility.service';
import { Subject, of, BehaviorSubject } from 'rxjs';
import { RedactionSearch } from './redaction-search.model';
import { Store, StoreModule } from '@ngrx/store';
import { reducers } from '../../store/reducers/reducers';
import { Rectangle } from '../../annotations/annotation-set/annotation-view/rectangle/rectangle.model';
import { ElementRef } from '@angular/core';
import { FormsModule } from '@angular/forms';

describe('RedactionSearchBarComponent', () => {
  let component: RedactionSearchBarComponent;
  let fixture: ComponentFixture<RedactionSearchBarComponent>;
  const redactionSerachSubject: Subject<RedactionSearch> = new Subject<RedactionSearch>();
  const searchResultsCountSubject: Subject<SearchResultsCount> = new Subject<SearchResultsCount>();
  const openRedactionSearch: BehaviorSubject<SearchMode | null> = new BehaviorSubject<SearchMode | null>(null);
  const bulkRedactionSaveFailed = new Subject<string>();
  const redactAllInProgress = new BehaviorSubject(false);
  const documentId = new BehaviorSubject('documentId');
  const mockHighlightService = { saveAnnotationSet: () => { }, applyRotation: () => { } };
  const mockStore = {
    select: () => of([{
      styles: { height: 100, width: 100 },
      scaleRotation: { scale: 1, rotation: 0 }
    }]),
    dispatch: (actualAction) => { },
    pipe: () => of({})
  } as any;
  let nativeElement, searchInput;


  beforeEach(() => {
    documentId.next('documentId');
    redactAllInProgress.next(false);
    spyOn(mockStore, 'pipe').and.returnValues(documentId.asObservable(), of({}));
    TestBed.configureTestingModule({
      declarations: [RedactionSearchBarComponent],
      imports: [
        StoreModule.forRoot({}),
        StoreModule.forFeature('media-viewer', reducers),
        FormsModule,
        RpxTranslationModule.forRoot({
          baseUrl: '',
          debounceTimeMs: 300,
          validity: {
            days: 1
          },
          testMode: true
        })
      ],
      providers: [
        {
          provide: HighlightCreateService,
          useValue: mockHighlightService
        },
        {
          provide: ToolbarEventService, useValue: {
            redactionSerachSubject: redactionSerachSubject.asObservable(),
            searchResultsCountSubject: searchResultsCountSubject.asObservable(),
            openRedactionSearch: openRedactionSearch.asObservable(),
            bulkRedactionSaveFailed: bulkRedactionSaveFailed.asObservable(),
            redactAllInProgressSubject: redactAllInProgress,
            searchBarHidden: { next: () => { } },
            search: () => { },
          }
        },
        ToolbarButtonVisibilityService,
        { provide: Store, useValue: mockStore }
      ]
    })
      .compileComponents();
    fixture = TestBed.createComponent(RedactionSearchBarComponent);
    component = fixture.componentInstance;
    openRedactionSearch.next({ modeType: SearchType.Redact, isOpen: true } as SearchMode);
    fixture.detectChanges();
    component.allPages = {
      2: {
        numberOfPages: 2,
        styles: { left: '100', height: '100', width: '100' },
        scaleRotation: { scale: '100', rotation: '100' },
        viewportScale: 1
      }
    };
    nativeElement = fixture.debugElement.nativeElement;


    fixture.detectChanges();
  });


  it('shows a failed bulk save only for the current document', () => {
    bulkRedactionSaveFailed.next('anotherDocument');
    fixture.detectChanges();
    expect(nativeElement.querySelector('[role="alert"]')).toBeNull();

    bulkRedactionSaveFailed.next('documentId');
    fixture.detectChanges();
    expect(nativeElement.querySelector('[role="alert"]').textContent).toContain('Redactions could not be saved');

    documentId.next('anotherDocument');
    fixture.detectChanges();
    expect(nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('should search with reset set to true', inject([Store], (store) => {
    spyOn(component.toolbarEvents, 'search');
    spyOn(store, 'dispatch');
    component.search(true);
    expect(component.toolbarEvents.search).toHaveBeenCalledTimes(1);
    expect(component.redactAll).toBeFalse();
  }));

  it('should search with reset set false', inject([Store], (store) => {
    spyOn(component.toolbarEvents, 'search');
    spyOn(component.toolbarEvents.redactAllInProgressSubject, 'next');
    component.search(false);
    expect(component.toolbarEvents.search).toHaveBeenCalledTimes(1);
    expect(component.redactAll).toBeTrue();
    expect(component.redactElements).toEqual([]);
  }));

  it('clears the results and disables the all-results button when the search input is emptied', fakeAsync(() => {
    const input = nativeElement.querySelector('#search_input') as HTMLInputElement;
    const redactAllButton = nativeElement.querySelector('#mvRedactAllBtn') as HTMLButtonElement;

    input.value = 'example';
    input.dispatchEvent(new Event('input'));
    tick();
    component.search();
    searchResultsCountSubject.next({ searchTerm: 'example', total: 2 } as SearchResultsCount);
    fixture.detectChanges();
    expect(redactAllButton.disabled).toBeFalse();
    expect(component.resultsText).toContain('2 results');

    input.value = '';
    input.dispatchEvent(new Event('input'));
    tick();
    fixture.detectChanges();
    expect(redactAllButton.disabled).toBeTrue();
    expect(component.resultCount).toBe(0);
    expect(component.resultsText).toBe('');
  }));

  it('requires a fresh search after editing the term following a failed save', fakeAsync(() => {
    const input = nativeElement.querySelector('#search_input') as HTMLInputElement;
    const searchButton = nativeElement.querySelector('#mvSearchAllBtn') as HTMLButtonElement;
    const redactAllButton = nativeElement.querySelector('#mvRedactAllBtn') as HTMLButtonElement;

    input.value = 'first';
    input.dispatchEvent(new Event('input'));
    searchButton.click();
    searchResultsCountSubject.next({ searchTerm: 'first', current: 1, total: 2, isPrevious: false });
    component.redactElements = [{ page: 1, matchedIndex: 0, rectangles: [] }];
    bulkRedactionSaveFailed.next('documentId');
    fixture.detectChanges();
    expect(redactAllButton.disabled).toBeFalse();

    input.value = 'different';
    input.dispatchEvent(new Event('input'));
    tick();
    fixture.detectChanges();
    expect(redactAllButton.disabled).toBeTrue();
    expect(component.redactElements).toEqual([]);
    expect(component.resultsText).toBe('');

    searchButton.click();
    searchResultsCountSubject.next({ searchTerm: 'first', current: 1, total: 2, isPrevious: false });
    redactionSerachSubject.next({ searchTerm: 'first', page: 1, matchesCount: 2 });
    tick(100);
    fixture.detectChanges();
    expect(redactAllButton.disabled).toBeTrue();
    expect(component.redactElements).toEqual([]);

    searchResultsCountSubject.next({ searchTerm: 'different', current: 1, total: 1, isPrevious: false });
    fixture.detectChanges();
    expect(redactAllButton.disabled).toBeFalse();
  }));

  it('cancels bulk collection on document change and lets a dispatched save clear its own busy state', () => {
    component.searchText = 'example';
    component.search();
    component.search(false);
    fixture.detectChanges();
    expect(component.redactAllInProgress).toBeTrue();
    expect((nativeElement.querySelector('#search_input') as HTMLInputElement).readOnly).toBeTrue();

    documentId.next('replacement');
    fixture.detectChanges();
    expect(component.redactAll).toBeFalse();
    expect(component.redactAllInProgress).toBeFalse();
    expect((nativeElement.querySelector('#search_input') as HTMLInputElement).readOnly).toBeFalse();

    redactAllInProgress.next(true);
    documentId.next('anotherReplacement');
    expect(component.redactAllInProgress).toBeTrue();
  });

  it('should redact all search text', inject([Store], fakeAsync((store) => {
    const redactionSearch: RedactionSearch = {
      searchTerm: 'example',
      matchedIndex: 1,
      matchesCount: 1,
      page: 1
    };
    component.searchText = 'example';
    component.search();
    component.redactAll = true;
    const htmlElement = jasmine.createSpyObj<HTMLElement>('HTMLElement', ['getBoundingClientRect'], { parentElement: null });
    const htmlElement2 = jasmine.createSpyObj<HTMLElement>('HTMLElement', ['getBoundingClientRect'], { parentElement: htmlElement });
    const element = jasmine.createSpyObj<Element>('Element', ['getBoundingClientRect'], { parentElement: htmlElement2 });
    spyOn(document, 'getElementsByClassName').withArgs('highlight selected').and.returnValue([element] as any);
    const range = jasmine.createSpyObj<Range>('Range', ['setStart', 'setEnd', 'getBoundingClientRect', 'cloneRange', 'selectNodeContents']);
    spyOn(document, 'createRange').and.returnValue(range);
    const selection = jasmine.createSpyObj<Selection>('Selection', ['addRange', 'getRangeAt', 'removeAllRanges'],
      { rangeCount: 1, isCollapsed: false });

    const range2 = jasmine.createSpyObj<Range>('Range', ['setStart', 'setEnd', 'getBoundingClientRect', 'cloneRange', 'selectNodeContents', 'getClientRects']);
    selection.getRangeAt.and.returnValue(range2);
    range2.cloneRange.and.returnValue(range2);
    const domRect = jasmine.createSpyObj<DOMRect>('DOMRect', [], { x: 100, y: 100, height: 100, width: 100 });
    range2.getClientRects.and.returnValue([domRect] as any);
    htmlElement.getBoundingClientRect.and.returnValue(domRect);
    spyOn(window, 'getSelection').and.returnValue(selection);

    spyOn(mockHighlightService, 'applyRotation').and.returnValue({ x: 100, y: 100, height: 100, width: 100 } as any);
    spyOn(store, 'dispatch').and.callThrough();


    redactionSerachSubject.next(redactionSearch);
    tick(100);


    expect(component.redactAllText).toBeNull();
    expect(component.redactAll).toBeFalse();
    expect(store.dispatch).toHaveBeenCalledTimes(1);
  })));


  it('should highlight all search text', inject([Store], fakeAsync((store) => {
    openRedactionSearch.next({ modeType: SearchType.Highlight, isOpen: true } as SearchMode);
    const redactionSearch: RedactionSearch = {
      searchTerm: 'example',
      matchedIndex: 1,
      matchesCount: 1,
      page: 1
    };
    component.searchText = 'example';
    component.search();
    component.redactAll = true;
    const htmlElement = jasmine.createSpyObj<HTMLElement>('HTMLElement', ['getBoundingClientRect'], { parentElement: null });
    const htmlElement2 = jasmine.createSpyObj<HTMLElement>('HTMLElement', ['getBoundingClientRect'], { parentElement: htmlElement });
    const element = jasmine.createSpyObj<Element>('Element', ['getBoundingClientRect'], { parentElement: htmlElement2 });
    spyOn(document, 'getElementsByClassName').withArgs('highlight selected').and.returnValue([element] as any);
    const range = jasmine.createSpyObj<Range>('Range', ['setStart', 'setEnd', 'getBoundingClientRect', 'cloneRange', 'selectNodeContents']);
    spyOn(document, 'createRange').and.returnValue(range);
    const selection = jasmine.createSpyObj<Selection>('Selection', ['addRange', 'getRangeAt', 'removeAllRanges'],
      { rangeCount: 1, isCollapsed: false });

    const range2 = jasmine.createSpyObj<Range>('Range', ['setStart', 'setEnd', 'getBoundingClientRect', 'cloneRange', 'selectNodeContents', 'getClientRects']);
    selection.getRangeAt.and.returnValue(range2);
    range2.cloneRange.and.returnValue(range2);
    const domRect = jasmine.createSpyObj<DOMRect>('DOMRect', [], { x: 100, y: 100, height: 100, width: 100 });
    range2.getClientRects.and.returnValue([domRect] as any);
    htmlElement.getBoundingClientRect.and.returnValue(domRect);
    spyOn(window, 'getSelection').and.returnValue(selection);

    spyOn(mockHighlightService, 'applyRotation').and.returnValue({ x: 100, y: 100, height: 100, width: 100 } as any);
    spyOn(mockHighlightService, 'saveAnnotationSet').and.callThrough();


    redactionSerachSubject.next(redactionSearch);
    tick(100);


    expect(component.redactAllText).toBeNull();
    expect(component.redactAll).toBeFalse();
    expect(mockHighlightService.saveAnnotationSet).toHaveBeenCalledTimes(1);
  })));

  it('should redact search text if does not already exists', inject([Store], fakeAsync((store) => {
    const redactionSearch: RedactionSearch = {
      searchTerm: 'example',
      matchedIndex: 1,
      matchesCount: 1,
      page: 1
    };
    component.searchText = 'example';
    component.search();
    component.redactAll = true;

    component.redactElements = [{
      page: 2,
      matchedIndex: 1,
      rectangles: [{ x: 100, y: 100, height: 100, width: 100, annotationId: 'annotationId' } as Rectangle]
    }];
    const htmlElement = jasmine.createSpyObj<HTMLElement>('HTMLElement', ['getBoundingClientRect'], { parentElement: null });
    const htmlElement2 = jasmine.createSpyObj<HTMLElement>('HTMLElement', ['getBoundingClientRect'], { parentElement: htmlElement });
    const element = jasmine.createSpyObj<Element>('Element', ['getBoundingClientRect'], { parentElement: htmlElement2 });
    spyOn(document, 'getElementsByClassName').withArgs('highlight selected').and.returnValue([element] as any);
    const range = jasmine.createSpyObj<Range>('Range', ['setStart', 'setEnd', 'getBoundingClientRect', 'cloneRange', 'selectNodeContents']);
    spyOn(document, 'createRange').and.returnValue(range);
    const selection = jasmine.createSpyObj<Selection>('Selection', ['addRange', 'getRangeAt', 'removeAllRanges'],
      { rangeCount: 1, isCollapsed: false });

    const range2 = jasmine.createSpyObj<Range>('Range', ['setStart', 'setEnd', 'getBoundingClientRect', 'cloneRange', 'selectNodeContents', 'getClientRects']);
    selection.getRangeAt.and.returnValue(range2);
    range2.cloneRange.and.returnValue(range2);
    const domRect = jasmine.createSpyObj<DOMRect>('DOMRect', [], { x: 100, y: 100, height: 100, width: 100 });
    range2.getClientRects.and.returnValue([domRect] as any);
    htmlElement.getBoundingClientRect.and.returnValue(domRect);
    spyOn(window, 'getSelection').and.returnValue(selection);

    spyOn(mockHighlightService, 'applyRotation').and.returnValue({ x: 100, y: 100, height: 100, width: 100 } as any);
    spyOn(store, 'dispatch').and.callThrough();


    redactionSerachSubject.next(redactionSearch);
    tick(100);


    expect(component.redactAllText).toBeNull();
    expect(component.redactAll).toBeFalse();
    expect(store.dispatch).toHaveBeenCalledTimes(1);
  })));

  it('should close the searchbar on escape', fakeAsync(() => {

    component.toolbarEvents.searchBarHidden.next(true);
    tick(200);
    component.findInput = jasmine.createSpyObj<ElementRef>('ElementRef', ['nativeElement']);
    component.findInput.nativeElement = jasmine.createSpyObj<HTMLInputElement>('HTMLInputElement', ['focus', 'dispatchEvent']);
    searchInput = component.findInput.nativeElement;
    fixture.detectChanges();

    const searchbar = nativeElement.querySelector('.searchbar');
    expect(searchbar.getAttribute('hidden')).toBeNull();

    const event = new KeyboardEvent('keydown', { 'key': 'Escape' });
    searchInput.dispatchEvent(event);
    fixture.detectChanges();

    expect(searchbar.getAttribute('hidden')).toBeDefined();
  }));

  it('searchbar on F3', fakeAsync(() => {

    const searchBarHiddenSpy = spyOn(component.toolbarEvents.searchBarHidden, 'next').and.callThrough();

    component.findInput = jasmine.createSpyObj<ElementRef>('ElementRef', ['nativeElement']);
    component.findInput.nativeElement = jasmine.createSpyObj<HTMLInputElement>('HTMLInputElement', ['focus', 'dispatchEvent']);
    searchInput = component.findInput.nativeElement;
    fixture.detectChanges();
    const searchbar = nativeElement.querySelector('.searchbar');
    expect(searchbar.getAttribute('hidden')).toBeNull();

    const event = new KeyboardEvent('keydown', { code: 'F3' });
    tick(200);
    component.onWindowKeyDown(event);
    fixture.detectChanges();

    expect(searchBarHiddenSpy).toHaveBeenCalled();
    flush();
  }));

  it('should show search results count', fakeAsync(() => {

    component.searchText = 'example';
    component.search();
    const searchResultsCount = { searchTerm: 'example', current: 1, total: 1, isPrevious: false };
    searchResultsCountSubject.next(searchResultsCount);
    fixture.detectChanges();

    expect(component.resultCount).toEqual(searchResultsCount.total);
    expect(component.resultsText).toEqual(`${searchResultsCount.total} results founds`);
  }));

  it('should set highlight text', fakeAsync(() => {
    component.inProgressText = '';
    component.titleText = '';
    component.searchType = SearchType.Highlight;
    component.modeText();
    expect(component.inProgressText).toEqual('Highlighting');
    expect(component.titleText).toEqual('Highlight');
  }));

  it('should set redact text', fakeAsync(() => {
    component.inProgressText = '';
    component.titleText = '';
    component.searchType = SearchType.Redact;
    component.modeText();
    expect(component.inProgressText).toEqual('Redacting');
    expect(component.titleText).toEqual('Redact');
  }));
});
