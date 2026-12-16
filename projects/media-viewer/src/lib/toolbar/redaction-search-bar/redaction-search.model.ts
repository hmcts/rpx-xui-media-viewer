import { Rectangle } from '../../annotations/annotation-set/annotation-view/rectangle/rectangle.model';

export interface RedactionSearch {
  searchTerm: string;
  page?: number;
  matchedIndex?: number;
  matchesCount?: number;
}

export interface RedactRectangle {
  page?: number;
  matchedIndex?: number;
  rectangles?: Rectangle[];
}
