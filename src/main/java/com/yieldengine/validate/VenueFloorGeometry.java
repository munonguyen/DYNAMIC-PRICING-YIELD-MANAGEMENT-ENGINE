package com.yieldengine.validate;

import java.util.List;

/** Rotated rectangles in the plan's centimetre coordinates (x right, y down). */
public final class VenueFloorGeometry {
    private static final double EPSILON_CM = 0.000001;

    private VenueFloorGeometry() {}

    public record Point(double x, double y) {
        double dot(Point other) {
            return x * other.x + y * other.y;
        }
    }

    public record Rectangle(double x, double y, double width, double length, double rotation) {
        Point center() {
            return new Point(x + width / 2, y + length / 2);
        }

        List<Point> axes() {
            double angle = Math.toRadians(rotation);
            double sin = Math.sin(angle);
            double cos = Math.cos(angle);
            return List.of(new Point(cos, sin), new Point(-sin, cos));
        }

        double radius(Point direction, List<Point> axes) {
            return Math.abs(axes.get(0).dot(direction)) * width / 2
                    + Math.abs(axes.get(1).dot(direction)) * length / 2;
        }
    }

    public static boolean inside(Rectangle rectangle, double width, double length) {
        var axes = rectangle.axes();
        Point center = rectangle.center();
        double radiusX = rectangle.radius(new Point(1, 0), axes);
        double radiusY = rectangle.radius(new Point(0, 1), axes);
        return center.x() - radiusX >= -EPSILON_CM && center.x() + radiusX <= width + EPSILON_CM
                && center.y() - radiusY >= -EPSILON_CM && center.y() + radiusY <= length + EPSILON_CM;
    }

    public static boolean overlaps(Rectangle first, Rectangle second) {
        var firstAxes = first.axes();
        var secondAxes = second.axes();
        var delta = new Point(second.center().x() - first.center().x(), second.center().y() - first.center().y());
        return intersectsOnAxes(first, second, delta, firstAxes, secondAxes)
                && intersectsOnAxes(second, first, delta, secondAxes, firstAxes);
    }

    private static boolean intersectsOnAxes(Rectangle first, Rectangle second, Point delta,
                                            List<Point> firstAxes, List<Point> secondAxes) {
        return firstAxes.stream().allMatch(axis -> Math.abs(delta.dot(axis))
                < first.radius(axis, firstAxes) + second.radius(axis, secondAxes) - EPSILON_CM);
    }
}
