import { mediaAssets } from './mediaAssets';
import type { AnnotationSetFixture } from './mediaViewerComments';

const annotationSetId = 'pw-rectangle-gesture-set';
const annotationId = 'pw-rectangle-gesture-annotation';

export const offPageRectangle = { id: 'pw-first-rectangle', annotationId, x: -20, y: 120, width: 70, height: 36 };

export function rectangleGestureAnnotationSet(rectangles: (typeof offPageRectangle)[]): AnnotationSetFixture {
  return {
    id: annotationSetId,
    documentId: mediaAssets.pdf.url,
    annotations: [{
      id: annotationId,
      annotationSetId,
      page: 1,
      type: 'highlight',
      color: 'FFFF00',
      tags: [],
      rectangles,
      comments: [],
    }],
  };
}
