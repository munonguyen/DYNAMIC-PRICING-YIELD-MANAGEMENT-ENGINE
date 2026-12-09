package com.yieldengine.service;

import com.yieldengine.exception.ErrorCode;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.record.discovery.*;
import com.yieldengine.repository.CourtDiscoveryRepository;
import com.yieldengine.security.RbacGuard;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import java.text.Normalizer;
import java.util.*;

@Service
public class CourtDiscoveryService {
    private final CourtDiscoveryRepository repository;
    private final RbacGuard guard;
    private final ObjectMapper json;
    private final CourtFormatCatalogue catalogue;
    private final Map<String,CourtFormatOption> formats;
    public CourtDiscoveryService(CourtDiscoveryRepository repository,RbacGuard guard,ObjectMapper json) {
        this.repository=repository;this.guard=guard;this.json=json;
        try(var stream=new ClassPathResource("catalogue/court-formats.json").getInputStream()) {
            catalogue=json.readValue(stream,CourtFormatCatalogue.class);
            var index=new LinkedHashMap<String,CourtFormatOption>();
            for(var f:catalogue.formats()) {
                if(f.playersPerSide()<1||f.simultaneousPlayers()!=2*f.playersPerSide()||index.put(f.code(),f)!=null)
                    throw new IllegalStateException("Invalid court-format catalogue.");
            }
            formats=Collections.unmodifiableMap(index);
        } catch(java.io.IOException e){throw new IllegalStateException("Court-format catalogue cannot be loaded.",e);}
    }
    public CourtFormatCatalogue catalogue(){return catalogue;}
    @Transactional(readOnly=true)
    public List<CourtPlayProfileResponse> profiles(List<UUID> ids) {
        if(ids==null||ids.isEmpty())return List.of();
        if(ids.size()>100)throw new IllegalArgumentException("At most 100 court IDs may be requested.");
        return repository.visibleProfiles(ids.stream().distinct().toList()).stream().map(this::profile).toList();
    }
    @Transactional(readOnly=true)
    public CourtPlayProfileResponse ownerProfile(UUID id) {
        guard.requireAuthenticated();var row=repository.ownedGroup(id,false);
        guard.requireTenantRoleOrAdmin(row.tenantId(),"MANAGER");return profile(row);
    }
    @Transactional
    public CourtPlayProfileResponse save(UUID id,CourtPlayProfileRequest request) {
        guard.requireAuthenticated();var row=repository.ownedGroup(id,true);
        var actor=guard.requireTenantRoleOrAdmin(row.tenantId(),"MANAGER");
        if(request.formatCodes()==null||request.formatCodes().size()>8||request.expectedVersion()==null||request.expectedVersion()<0)
            throw new IllegalArgumentException("Invalid court-format declaration.");
        var chosen=new LinkedHashSet<String>();
        for(String raw:request.formatCodes()) {
            String code=raw==null?"":raw.strip().toUpperCase(Locale.ROOT);var f=formats.get(code);
            if(f==null||!f.sportCode().equals(row.sportCode()))throw new IllegalArgumentException("The selected court format does not belong to this sport.");
            if(!chosen.add(code))throw new IllegalArgumentException("Duplicate court format.");
        }
        var codes=formats.keySet().stream().filter(chosen::contains).toList();
        String encoded;try{encoded=json.writeValueAsString(codes);}catch(java.io.IOException e){throw new IllegalStateException(e);}
        if(repository.save(id,actor.userId(),encoded,request.expectedVersion())!=1)
            throw new BusinessConflictException(ErrorCode.COURT_PROFILE_VERSION_CONFLICT);
        return profile(repository.ownedGroup(id,false));
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public CourtDiscoverySearchResponse search(String query,String sport,UUID tenant,String formatCode,Integer players,
            String rentalMode,int limit,int offset) {
        long start=System.nanoTime();
        var f=filters(query,sport,formatCode,players,rentalMode,limit,offset);
        var result=repository.search(f.q(),f.sport(),tenant,f.mode(),f.matching(),f.requireFormats(),f.queryFormats(),limit,offset);
        return new CourtDiscoverySearchResponse("POSTGRESQL_DB",elapsed(start),result.total(),
                result.rows().stream().map(this::hit).toList());
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public NearbyCourtSearchResponse searchNearby(NearbyCourtSearchRequest request) {
        var area=request.area();
        int limit=request.limit()==null?100:request.limit(),offset=request.offset()==null?0:request.offset();
        long start=System.nanoTime();
        var f=filters(request.q(),request.sport(),request.formatCode(),request.players(),request.rentalMode(),limit,offset);
        var result=repository.searchNearby(f.q(),f.sport(),request.tenantId(),f.mode(),f.matching(),
                f.requireFormats(),f.queryFormats(),area,limit,offset);
        return new NearbyCourtSearchResponse("POSTGRESQL_DB",elapsed(start),result.total(),result.missingCoordinates(),limit,offset,
                result.rows().stream().map(r->new NearbyCourtSearchResponse.Hit(hit(r.court()),r.latitude(),r.longitude(),r.distanceMeters())).toList());
    }
    private CourtDiscoverySearchResponse.Hit hit(CourtDiscoveryRepository.Row r) {
        return new CourtDiscoverySearchResponse.Hit(r.groupId(),r.groupCode(),r.groupName(),r.tenantId(),r.venueName(),
                r.venueAddress(),r.sportCode(),r.sportName(),r.basePrice(),r.minPrice(),r.maxPrice(),r.depositPercent(),
                r.slotMinutes(),1.0,r.rentalMode(),profile(r));
    }
    private record Filters(String q,String sport,String mode,List<String> matching,boolean requireFormats,List<String> queryFormats) {}
    private Filters filters(String query,String sport,String formatCode,Integer players,String rentalMode,int limit,int offset) {
        String q=query==null?"":query.strip();
        if(q.length()>200||limit<1||limit>100||offset<0||offset>100000)throw new IllegalArgumentException("Invalid search bounds.");
        String cleanSport=clean(sport),mode=clean(rentalMode),code=clean(formatCode);
        if(cleanSport!=null&&!cleanSport.matches("[A-Z0-9_]{1,40}"))throw new IllegalArgumentException("Invalid sport code.");
        if(mode!=null&&!Set.of("FIXED_SLOT","METERED").contains(mode))throw new IllegalArgumentException("Invalid rental mode.");
        if(players!=null&&(players<1||players>100))throw new IllegalArgumentException("Invalid simultaneous-player count.");
        var selected=code==null?null:formats.get(code);
        if(code!=null&&(selected==null||(cleanSport!=null&&!selected.sportCode().equals(cleanSport))
                ||(players!=null&&players!=selected.simultaneousPlayers())))throw new IllegalArgumentException("Court-format filters are inconsistent.");
        var matching=formats.values().stream().filter(f->(code==null||f.code().equals(code))
                &&(players==null||f.simultaneousPlayers()==players)&&(cleanSport==null||f.sportCode().equals(cleanSport)))
                .map(CourtFormatOption::code).toList();
        String normalized=fold(q);
        var queryFormats=q.isBlank()?List.<String>of():formats.values().stream().filter(f->
                fold(f.labelVi()).contains(normalized)||fold(f.labelEn()).contains(normalized)
                ||f.aliases().stream().anyMatch(a->fold(a).contains(normalized))).map(CourtFormatOption::code).toList();
        return new Filters(q,cleanSport,mode,matching,code!=null||players!=null,queryFormats);
    }
    private static long elapsed(long start){return Math.max(1,(System.nanoTime()-start)/1_000_000);}
    private CourtPlayProfileResponse profile(CourtDiscoveryRepository.Row row) {
        List<String> declared;
        try{declared=json.readValue(row.formatCodes(),new TypeReference<List<String>>(){});}
        catch(java.io.IOException e){throw new IllegalStateException("Invalid stored court format profile.");}
        var valid=declared.stream().filter(c->formats.containsKey(c)&&formats.get(c).sportCode().equals(row.sportCode())).distinct().toList();
        var options=valid.stream().map(formats::get).toList();
        return new CourtPlayProfileResponse(row.groupId(),row.sportCode(),row.version(),!options.isEmpty(),valid,options,
                options.stream().map(CourtFormatOption::simultaneousPlayers).distinct().sorted().toList());
    }
    private static String clean(String s){return s==null||s.isBlank()||"ALL".equalsIgnoreCase(s.strip())?null:s.strip().toUpperCase(Locale.ROOT);}
    private static String fold(String s){return Normalizer.normalize(s.toLowerCase(Locale.ROOT).replace('đ','d'),Normalizer.Form.NFD).replaceAll("\\p{M}+","");}
}
