package com.yieldengine.repository;

import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.discovery.GeoSearchArea;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import java.util.*;

@Repository
public class CourtDiscoveryRepository {
    private final JdbcTemplate jdbc;
    public CourtDiscoveryRepository(JdbcTemplate jdbc) { this.jdbc=jdbc; }
    public record Row(UUID groupId, UUID tenantId, String groupCode, String groupName, String venueName,
            String venueAddress, String sportCode, String sportName, long basePrice, long minPrice, long maxPrice,
            short depositPercent, int slotMinutes, String rentalMode, String formatCodes, long version) {}
    public record SearchRows(long total, List<Row> rows) {}
    private static final String FROM="""
        FROM resource_groups rg JOIN tenants t ON t.id=rg.tenant_id
        JOIN sport_types st ON st.id=rg.sport_type_id
        LEFT JOIN court_play_profiles cp ON cp.group_id=rg.id
        """;
    private static final String VISIBLE="rg.publish_status='PUBLISHED' AND rg.status='ACTIVE' AND rg.deleted_at IS NULL AND t.status='ACTIVE'";
    private static final String SELECT="""
        SELECT rg.id,rg.tenant_id,rg.code,rg.name,t.name AS venue_name,coalesce(t.address,'') AS venue_address,
        st.code AS sport_code,st.name AS sport_name,rg.base_price,rg.min_price,rg.max_price,rg.deposit_percent,
        rg.slot_minutes,rg.rental_mode,coalesce(cp.format_codes,'[]'::jsonb)::text AS format_codes,
        coalesce(cp.version,0) AS version
        """;
    private static final RowMapper<Row> MAPPER=(rs,n)->new Row(rs.getObject("id",UUID.class),rs.getObject("tenant_id",UUID.class),
        rs.getString("code"),rs.getString("name"),rs.getString("venue_name"),rs.getString("venue_address"),
        rs.getString("sport_code"),rs.getString("sport_name"),rs.getLong("base_price"),rs.getLong("min_price"),
        rs.getLong("max_price"),rs.getShort("deposit_percent"),rs.getInt("slot_minutes"),rs.getString("rental_mode"),
        rs.getString("format_codes"),rs.getLong("version"));

    public Row ownedGroup(UUID id, boolean lock) {
        var rows=jdbc.query(SELECT+FROM+" WHERE rg.id=? "+(lock?"FOR UPDATE OF rg":""),MAPPER,id);
        if(rows.isEmpty()) throw new ResourceNotFoundException("Court group not found.");
        return rows.get(0);
    }
    public List<Row> visibleProfiles(List<UUID> ids) {
        if(ids.isEmpty())return List.of();
        return jdbc.query(SELECT+FROM+" WHERE "+VISIBLE+" AND rg.id IN ("+marks(ids.size())+") ORDER BY rg.id",MAPPER,ids.toArray());
    }
    public int save(UUID groupId, UUID actor, String codes, long expectedVersion) {
        if(expectedVersion==0) return jdbc.update("INSERT INTO court_play_profiles(group_id,format_codes,updated_by) VALUES (?,?::jsonb,?) ON CONFLICT(group_id) DO NOTHING",groupId,codes,actor);
        return jdbc.update("UPDATE court_play_profiles SET format_codes=?::jsonb,version=version+1,updated_by=?,updated_at=now() WHERE group_id=? AND version=?",codes,actor,groupId,expectedVersion);
    }
    public SearchRows search(String query,String sport,UUID tenant,String rentalMode,List<String> matchingFormats,
            boolean requireFormats,List<String> queryFormats,int limit,int offset) {
        var filter=filter(query,sport,tenant,rentalMode,matchingFormats,requireFormats,queryFormats);
        var where=filter.sql();var p=filter.parameters();
        Long total=jdbc.queryForObject("SELECT count(*) "+FROM+where,Long.class,p.toArray());
        var page=new ArrayList<>(p);page.add(limit);page.add(offset);
        var rows=jdbc.query(SELECT+FROM+where+" ORDER BY rg.name,rg.id LIMIT ? OFFSET ?",MAPPER,page.toArray());
        return new SearchRows(total==null?0:total,rows);
    }
    public record NearbyRow(Row court,double latitude,double longitude,double distanceMeters) {}
    public record NearbyRows(long total,long missingCoordinates,List<NearbyRow> rows) {}
    private record Filter(String sql,List<Object> parameters) {}
    private static final String VALID_COORDINATES="t.latitude IS NOT NULL AND t.longitude IS NOT NULL "
            +"AND t.latitude BETWEEN -90 AND 90 AND t.longitude BETWEEN -180 AND 180";

    public NearbyRows searchNearby(String query,String sport,UUID tenant,String rentalMode,List<String> matchingFormats,
            boolean requireFormats,List<String> queryFormats,GeoSearchArea area,int limit,int offset) {
        var filter=filter(query,sport,tenant,rentalMode,matchingFormats,requireFormats,queryFormats);
        Long missing=jdbc.queryForObject("SELECT count(*) "+FROM+filter.sql()+" AND NOT ("+VALID_COORDINATES+")",
                Long.class,filter.parameters().toArray());
        var where=new StringBuilder(filter.sql()).append(" AND ").append(VALID_COORDINATES)
                .append(" AND t.latitude BETWEEN ? AND ?");
        var p=new ArrayList<Object>();
        // SELECT placeholders precede WHERE placeholders. Clamp the Haversine argument against round-off.
        p.add(area.latitude());p.add(area.latitude());p.add(area.longitude());p.addAll(filter.parameters());
        p.add(area.minLatitude());p.add(area.maxLatitude());
        if(!area.allLongitudes()) {
            where.append(area.crossesAntimeridian()?" AND (t.longitude >= ? OR t.longitude <= ?)":" AND t.longitude BETWEEN ? AND ?");
            p.add(area.minLongitude());p.add(area.maxLongitude());
        }
        String distance="2 * "+GeoSearchArea.EARTH_RADIUS_METERS+" * asin(sqrt(least(1.0,greatest(0.0,"
                +"power(sin(radians(t.latitude::double precision - ?)/2),2) + cos(radians(?)) * "
                +"cos(radians(t.latitude::double precision)) * power(sin(radians(t.longitude::double precision - ?)/2),2)))))";
        String cte="WITH distances AS ("+SELECT+",t.latitude,t.longitude,"+distance+" AS distance_meters "+FROM+where+") ";
        p.add(area.radiusMeters());
        String within=" FROM distances WHERE distance_meters <= ?";
        Long total=jdbc.queryForObject(cte+"SELECT count(*)"+within,Long.class,p.toArray());
        p.add(limit);p.add(offset);
        var rows=jdbc.query(cte+"SELECT *"+within+" ORDER BY distance_meters,id LIMIT ? OFFSET ?",
                (rs,n)->new NearbyRow(MAPPER.mapRow(rs,n),rs.getDouble("latitude"),rs.getDouble("longitude"),rs.getDouble("distance_meters")),p.toArray());
        return new NearbyRows(total==null?0:total,missing==null?0:missing,rows);
    }
    private Filter filter(String query,String sport,UUID tenant,String rentalMode,List<String> matchingFormats,
            boolean requireFormats,List<String> queryFormats) {
        var where=new StringBuilder(" WHERE "+VISIBLE);var p=new ArrayList<Object>();
        if(sport!=null){where.append(" AND st.code=?");p.add(sport);}
        if(tenant!=null){where.append(" AND rg.tenant_id=?");p.add(tenant);}
        if(rentalMode!=null){where.append(" AND rg.rental_mode=?");p.add(rentalMode);}
        if(requireFormats){
            if(matchingFormats.isEmpty())where.append(" AND false");
            else {where.append(" AND "+hasAnyFormats(matchingFormats.size()));p.addAll(matchingFormats);}
        }
        if(!query.isBlank()) {
            String like="%"+query.toLowerCase(Locale.ROOT).replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%";
            where.append(" AND (LOWER(rg.name) LIKE ? ESCAPE '\\' OR LOWER(t.name) LIKE ? ESCAPE '\\' OR LOWER(coalesce(t.address,'')) LIKE ? ESCAPE '\\' OR LOWER(st.name) LIKE ? ESCAPE '\\'");
            p.add(like);p.add(like);p.add(like);p.add(like);
            if(!queryFormats.isEmpty()){where.append(" OR "+hasAnyFormats(queryFormats.size()));p.addAll(queryFormats);}
            where.append(")");
        }
        return new Filter(where.toString(),p);
    }
    private static String hasAnyFormats(int count) {
        return "("+String.join(" OR ",Collections.nCopies(count,"jsonb_exists(coalesce(cp.format_codes,'[]'::jsonb),?)"))+")";
    }
    private static String marks(int count){return String.join(",",Collections.nCopies(count,"?"));}
}
