import i18n from '@shared/i18n';
import type { VenueFloorPlan, VenueFloorRect } from '@shared/types/marketplace';

type Rectangle = VenueFloorRect & { rotationDeg?: number };
type Vector = readonly [number, number];
const epsilon = 0.000001;

function frame(rectangle: Rectangle) {
  const angle = (rectangle.rotationDeg ?? 0) * Math.PI / 180;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const axes: [Vector, Vector] = [[cos, sin], [-sin, cos]];
  return {
    center: [rectangle.xCm + rectangle.widthCm / 2, rectangle.yCm + rectangle.lengthCm / 2] as Vector,
    axes,
    radius: (axis: Vector) => Math.abs(dot(axes[0], axis)) * rectangle.widthCm / 2
      + Math.abs(dot(axes[1], axis)) * rectangle.lengthCm / 2,
  };
}

function dot(first: Vector, second: Vector) {
  return first[0] * second[0] + first[1] * second[1];
}

function overlaps(first: ReturnType<typeof frame>, second: ReturnType<typeof frame>) {
  const delta: Vector = [second.center[0] - first.center[0], second.center[1] - first.center[1]];
  return [...first.axes, ...second.axes].every(axis =>
    Math.abs(dot(delta, axis)) < first.radius(axis) + second.radius(axis) - epsilon);
}

export function rotatedRectRadius(rect: Rectangle): readonly [number, number] {
  const shape = frame(rect);
  return [shape.radius([1, 0]), shape.radius([0, 1])];
}

export function isRotatedRectInside(rect: Rectangle, widthCm: number, lengthCm: number): boolean {
  const candidate = frame(rect);
  const radiusX = candidate.radius([1, 0]);
  const radiusY = candidate.radius([0, 1]);
  const [x, y] = candidate.center;
  return (
    x - radiusX >= -epsilon &&
    x + radiusX <= widthCm + epsilon &&
    y - radiusY >= -epsilon &&
    y + radiusY <= lengthCm + epsilon
  );
}

export function rotatedRectsOverlap(first: Rectangle, second: Rectangle): boolean {
  return overlaps(frame(first), frame(second));
}

export function canPlaceRectangle(plan: VenueFloorPlan, rect: Rectangle) {
  return (
    isRotatedRectInside(rect, plan.widthCm, plan.lengthCm) &&
    [...plan.placements, ...plan.landmarks].every(other => !rotatedRectsOverlap(rect, other))
  );
}

export function getVenueGeometryIssues(plan: VenueFloorPlan) {
  const issues = new Map<string, string>();
  const landmarks = plan.landmarks.map(item => ({ item, shape: frame(item) }));
  const courts = plan.placements.map(item => ({ item, shape: frame(item) }));
  for (const { item, shape } of [...landmarks, ...courts]) {
    const rx = shape.radius([1, 0]);
    const ry = shape.radius([0, 1]);
    const [x, y] = shape.center;
    if (x - rx < -epsilon || y - ry < -epsilon || x + rx > plan.widthCm + epsilon || y + ry > plan.lengthCm + epsilon) {
      issues.set(
        'id' in item ? item.id : item.unitId,
        i18n.t('sharedExtra.venueFloor.outOfBounds', { label: item.label }),
      );
    }
  }
  courts.forEach(({ item, shape }, index) => {
    for (const other of courts.slice(0, index)) {
      if (overlaps(shape, other.shape)) {
        issues.set(
          item.unitId,
          i18n.t('sharedExtra.venueFloor.overlaps', { first: item.label, second: other.item.label }),
        );
        issues.set(
          other.item.unitId,
          i18n.t('sharedExtra.venueFloor.overlaps', { first: other.item.label, second: item.label }),
        );
      }
    }
    for (const landmark of landmarks) {
      if (overlaps(shape, landmark.shape)) {
        issues.set(
          item.unitId,
          i18n.t('sharedExtra.venueFloor.overlaps', { first: item.label, second: landmark.item.label }),
        );
        issues.set(
          landmark.item.id,
          i18n.t('sharedExtra.venueFloor.overlaps', { first: landmark.item.label, second: item.label }),
        );
      }
    }
  });
  return issues;
}
