package com.yieldengine.security.turnstile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.exception.AppException;
import org.junit.jupiter.api.*;
import java.net.*;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import static org.junit.jupiter.api.Assertions.*;

class TurnstileVerifierTest {
    HttpServer server;
    TurnstileVerifier verifier;
    final AtomicReference<String> response = new AtomicReference<>();
    final AtomicInteger status = new AtomicInteger(200), calls = new AtomicInteger();
    final AtomicReference<String> submitted = new AtomicReference<>();
    final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    TurnstileProperties props;

    static TurnstileProperties properties(String mode) {
        return new TurnstileProperties(true, "fixture-public-sitekey", "fixture-server-secret",
                "arenapulse.online,www.arenapulse.online", "https://arenapulse.online", 1000, mode);
    }
    @BeforeEach void setup() throws Exception {
        props=properties("memory");
        server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/siteverify", exchange -> {
            calls.incrementAndGet(); submitted.set(new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
            byte[] body=response.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type","application/json");
            exchange.sendResponseHeaders(status.get(),body.length); exchange.getResponseBody().write(body); exchange.close();
        });
        server.start(); valid("login",null);
        verifier=new TurnstileVerifier(props,json,new TurnstileStateStore(props,null,json),HttpClient.newHttpClient(),
                URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/siteverify"));
    }
    @AfterEach void cleanup(){server.stop(0);}
    void valid(String action,String cdata) throws Exception {
        Map<String,Object> body=new HashMap<>();body.put("success",true);body.put("hostname","arenapulse.online");
        body.put("action",action);body.put("challenge_ts",Instant.now().toString());if(cdata!=null)body.put("cdata",cdata);
        response.set(json.writeValueAsString(body));
    }
    void code(String expected,Runnable r){assertEquals(expected,assertThrows(AppException.class,r::run).getErrorCode());}

    @Test void validatesUsingServerSecretAndRejectsReplayLocally() {
        verifier.verify("fresh-token","login",null);
        assertTrue(submitted.get().contains("secret=fixture-server-secret"));
        assertTrue(submitted.get().contains("response=fresh-token"));
        code("AUTH_TURNSTILE_INVALID",()->verifier.verify("fresh-token","login",null));
    }
    @Test void missingBlankAndOversizedTokensNeverCallProvider(){
        code("AUTH_TURNSTILE_REQUIRED",()->verifier.verify(null,"login",null));
        code("AUTH_TURNSTILE_REQUIRED",()->verifier.verify(" ","login",null));
        code("AUTH_TURNSTILE_INVALID",()->verifier.verify("a".repeat(2049),"login",null));assertEquals(0,calls.get());
    }
    @Test void rejectsFalseAndNonBooleanSuccess(){
        response.set("{\"success\":false,\"error-codes\":[\"timeout-or-duplicate\"]}");
        code("AUTH_TURNSTILE_INVALID",()->verifier.verify("token-a","login",null));
        response.set("{\"success\":\"true\",\"hostname\":\"arenapulse.online\",\"action\":\"login\"}");
        code("AUTH_TURNSTILE_INVALID",()->verifier.verify("token-b","login",null));
    }
    @Test void rejectsWrongHostnameActionAndNativeBinding() throws Exception {
        response.set(response.get().replace("arenapulse.online","attacker.example"));code("AUTH_TURNSTILE_INVALID",()->verifier.verify("a","login",null));
        valid("other_action",null);code("AUTH_TURNSTILE_INVALID",()->verifier.verify("b","login",null));
        valid("login_native","other-id");code("AUTH_TURNSTILE_INVALID",()->verifier.verify("c","login_native","expected-id"));
        valid("login_native","expected-id");verifier.verify("d","login_native","expected-id");
    }
    @Test void rejectsExpiredFutureAndMissingTimestamp() throws Exception {
        response.set(response.get().replaceAll("\"challenge_ts\":\"[^\"]+\"","\"challenge_ts\":\""+Instant.now().minusSeconds(301)+"\""));
        code("AUTH_TURNSTILE_INVALID",()->verifier.verify("a","login",null));
        valid("login",null);response.set(response.get().replaceAll("\"challenge_ts\":\"[^\"]+\"","\"challenge_ts\":\""+Instant.now().plusSeconds(90)+"\""));
        code("AUTH_TURNSTILE_INVALID",()->verifier.verify("b","login",null));
        response.set("{\"success\":true,\"hostname\":\"arenapulse.online\",\"action\":\"login\"}");
        code("AUTH_TURNSTILE_INVALID",()->verifier.verify("c","login",null));
    }
    @Test void upstreamErrorsAndMalformedJsonFailClosed(){
        status.set(503);code("AUTH_TURNSTILE_UNAVAILABLE",()->verifier.verify("a","login",null));
        status.set(200);response.set("not-json");code("AUTH_TURNSTILE_UNAVAILABLE",()->verifier.verify("b","login",null));
        response.set("[]");code("AUTH_TURNSTILE_UNAVAILABLE",()->verifier.verify("c","login",null));
    }
    @Test void connectionFailureAndInterruptedThreadFailClosed(){
        server.stop(0);code("AUTH_TURNSTILE_UNAVAILABLE",()->verifier.verify("a","login",null));
        Thread.currentThread().interrupt();
        try{code("AUTH_TURNSTILE_UNAVAILABLE",()->verifier.verify("b","login",null));assertTrue(Thread.currentThread().isInterrupted());}
        finally{Thread.interrupted();}
    }
    @Test void concurrentValidationsOfSameProviderTokenAllowExactlyOneLogin() throws Exception {
        ExecutorService pool=Executors.newFixedThreadPool(6);
        try{
            List<Callable<Boolean>> jobs=new ArrayList<>();
            for(int i=0;i<6;i++)jobs.add(()->{try{verifier.verify("one-real-provider-token","login",null);return true;}catch(AppException e){assertEquals("AUTH_TURNSTILE_INVALID",e.getErrorCode());return false;}});
            int accepted=0;for(Future<Boolean> f:pool.invokeAll(jobs))if(f.get())accepted++;assertEquals(1,accepted);
        }finally{pool.shutdownNow();}
    }
}
