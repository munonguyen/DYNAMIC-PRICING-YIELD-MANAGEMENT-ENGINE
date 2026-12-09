package com.yieldengine.service;

import com.yieldengine.record.discovery.GeoSearchArea;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class GeoSearchAreaTest {
    @Test void rejectsNonFiniteCoordinatesAndUnboundedRadius() {
        for(double n:new double[]{Double.NaN,Double.POSITIVE_INFINITY,Double.NEGATIVE_INFINITY}) {
            assertThrows(IllegalArgumentException.class,()->new GeoSearchArea(n,0,5));
            assertThrows(IllegalArgumentException.class,()->new GeoSearchArea(0,n,5));
            assertThrows(IllegalArgumentException.class,()->new GeoSearchArea(0,0,n));
        }
        assertThrows(IllegalArgumentException.class,()->new GeoSearchArea(90.01,0,5));
        assertThrows(IllegalArgumentException.class,()->new GeoSearchArea(0,-180.01,5));
        for(double r:new double[]{-1,0,0.99,50.01,100000})
            assertThrows(IllegalArgumentException.class,()->new GeoSearchArea(0,0,r));
    }
    @Test void zeroIsAValidCoordinateAndTheBoundingBoxContainsTheCircle() {
        var a=new GeoSearchArea(0,0,50);
        assertTrue(a.minLatitude() < -0.449);assertTrue(a.maxLatitude() > 0.449);
        assertTrue(a.minLongitude() < -0.449);assertTrue(a.maxLongitude() > 0.449);
        assertFalse(a.allLongitudes());assertFalse(a.crossesAntimeridian());
    }
    @Test void locationRecordsDoNotRevealCoordinatesInDiagnosticStrings() {
        var area=new GeoSearchArea(10.123456,106.654321,5);
        assertEquals("GeoSearchArea[location=REDACTED]",area.toString());
        var request=new com.yieldengine.record.discovery.NearbyCourtSearchRequest(10.123456,106.654321,5.0,
                null,null,null,null,null,null,null,null);
        assertEquals("NearbyCourtSearchRequest[location=REDACTED]",request.toString());
    }
    @Test void supportsBothPolesAndBothSidesOfTheAntimeridian() {
        assertTrue(new GeoSearchArea(90,0,1).allLongitudes());
        assertTrue(new GeoSearchArea(-89.99,100,50).allLongitudes());
        assertTrue(new GeoSearchArea(0,179.99,5).crossesAntimeridian());
        assertTrue(new GeoSearchArea(0,-179.99,5).crossesAntimeridian());
        var high=new GeoSearchArea(89,0,50);
        assertFalse(high.allLongitudes());assertTrue(high.maxLongitude()>26);
    }
}
