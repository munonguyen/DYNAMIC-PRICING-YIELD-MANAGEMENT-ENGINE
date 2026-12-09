package com.yieldengine.service.eotp;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.yieldengine.config.EotpProperties;
import org.junit.jupiter.api.*;
import java.net.*;
import java.net.http.HttpClient;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.jupiter.api.Assertions.*;

class EotpClientTest {
    static final String PHONE="+84912345678", ID="a".repeat(32);
    final ObjectMapper json=new ObjectMapper();
    HttpServer server;EotpClient client;String body;int status;String requestBody;String path;AtomicInteger calls;
    @BeforeEach void setup() throws Exception {
        calls=new AtomicInteger();status=200;
        server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/",x->{calls.incrementAndGet();path=x.getRequestURI().toString();
            assertEquals("eo_live_"+"k".repeat(16),x.getRequestHeaders().getFirst("X-Api-Key"));
            assertEquals("eo_sec_"+"s".repeat(32),x.getRequestHeaders().getFirst("X-Api-Secret"));
            assertTrue(x.getRequestHeaders().getFirst("X-Request-Id").matches("[a-f0-9-]{36}"));
            requestBody=new String(x.getRequestBody().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
            byte[] data=body.getBytes(java.nio.charset.StandardCharsets.UTF_8);x.sendResponseHeaders(status,data.length);x.getResponseBody().write(data);x.close();});
        server.start();client=new EotpClient(new EotpProperties("EOTP",true,"eo_live_"+"k".repeat(16),"eo_sec_"+"s".repeat(32),"",""),json,
                HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build(),URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/"));
    }
    @AfterEach void cleanup(){server.stop(0);}
    String queued(){return "{\"ok\":true,\"request_id\":\""+ID+"\",\"status\":\"queued\",\"expires_in\":300,\"phone_e164\":\""+PHONE+"\",\"code_type\":\"digits\"}";}
    @Test void sendsExplicitSmsAndAcceptsDocumentedQueuedAndSynchronousResponses() throws Exception {
        body=queued();var sent=client.send(PHONE);assertEquals("queued",sent.status());assertEquals(ID,sent.requestId());
        var req=json.readTree(requestBody);assertEquals("sms",req.path("channel").asText());assertEquals(PHONE,req.path("phone").asText());assertFalse(req.has("code"));
        body=queued().replace("\"status\":\"queued\",","\"sent_channels\":[\"sms\"],");assertEquals("sent",client.send(PHONE).status());
        body=queued().replace("300","900");assertEquals(300,client.send(PHONE).expiresIn());
        body=queued().replace("300","45");assertEquals(45,client.send(PHONE).expiresIn());
    }
    @Test void malformedOrSandboxResponsesNeverProduceAcceptedChallenge() {
        for(String invalid:List.of("{}","not json",queued().replace(PHONE,"+84987654321"),queued().replace("digits","alnum"),
                queued().replace("300","0"),queued().replace("\"ok\":true","\"ok\":true,\"test_mode\":true"),
                queued().replace("\"ok\":true","\"ok\":true,\"esms_code\":\"test\""),queued().replace("\"ok\":true","\"ok\":true,\"channel\":\"zalo\""))) {
            body=invalid;assertThrows(EotpClient.Failure.class,()->client.send(PHONE));
        }
        int before=calls.get();assertThrows(EotpClient.Failure.class,()->client.send("+84901888484"));assertEquals(before,calls.get());
    }
    @Test void providerErrorsAndOversizeBodiesAreSanitizedAndNeverRetried() {
        for(int http:List.of(400,401,402,429,502,503,302)) {
            status=http;body="{\"ok\":false,\"error\":\"insufficient_balance\",\"message\":\"PRIVATE_PROVIDER_BODY\"}";
            int before=calls.get();var e=assertThrows(EotpClient.Failure.class,()->client.send(PHONE));
            assertEquals(before+1,calls.get());assertFalse(e.toString().contains("PRIVATE_PROVIDER_BODY"));
        }
        status=200;body=" ".repeat(17000);assertThrows(EotpClient.Failure.class,()->client.send(PHONE));
    }
    @Test void verifiesStoredRequestAndExactPhoneAndRejectsUnverifiedOrTestResponses() throws Exception {
        body="{\"ok\":true,\"verified\":true}";client.verify(ID,PHONE,"123456");
        var req=json.readTree(requestBody);assertEquals(ID,req.path("request_id").asText());assertEquals(PHONE,req.path("phone").asText());assertEquals("123456",req.path("code").asText());
        for(String invalid:List.of("{\"ok\":true}","{\"ok\":true,\"verified\":false}","{\"ok\":true,\"verified\":true,\"test_mode\":true}")) {
            body=invalid;assertThrows(EotpClient.Failure.class,()->client.verify(ID,PHONE,"123456"));
        }
    }
    @Test void statusRequiresSameProviderRequestAndKnownDeliveryState() {
        for(String state:List.of("queued","sending","sent","failed","expired")) {
            body="{\"ok\":true,\"request_id\":\""+ID+"\",\"status\":\""+state+"\",\"channel\":\"sms\"}";
            assertEquals(state,client.status(ID).status());assertTrue(path.endsWith("request_id="+ID));
        }
        body="{\"ok\":true,\"request_id\":\""+"b".repeat(32)+"\",\"status\":\"sent\"}";
        assertThrows(EotpClient.Failure.class,()->client.status(ID));
    }
    @Test void zaloSendsExactlyOneExplicitChannelAndAcceptsQueuedOrSingleChannelDelivery() throws Exception {
        body=queued();var sent=client.send(PHONE,"zalo");assertEquals("zalo",sent.channel());
        assertEquals("zalo",json.readTree(requestBody).path("channel").asText());assertEquals(1,calls.get());
        body=queued().replace("\"status\":\"queued\",","\"sent_channels\":[\"zalo\"],");
        assertEquals("sent",client.send(PHONE,"zalo").status());assertEquals(2,calls.get());
        for(String route:List.of("sms","both","zalo_then_sms")) {
            body=queued().replace("\"ok\":true","\"ok\":true,\"channel\":\""+route+"\"");
            assertThrows(EotpClient.Failure.class,()->client.send(PHONE,"zalo"));
        }
        body=queued().replace("\"status\":\"queued\",","\"sent_channels\":[\"zalo\",\"sms\"],");
        assertThrows(EotpClient.Failure.class,()->client.send(PHONE,"zalo"));
    }
    @Test void unsupportedRoutesAndForeignZaloAreRejectedBeforeNetwork() {
        body=queued();
        for(String route:List.of("both","zalo_then_sms","email","ZALO",""))
            assertThrows(EotpClient.Failure.class,()->client.send(PHONE,route));
        assertThrows(EotpClient.Failure.class,()->client.send("+14155552671","zalo"));assertEquals(0,calls.get());
    }
    @Test void statusCannotSubstituteSmsForStoredZaloChannel() {
        body="{\"ok\":true,\"request_id\":\""+ID+"\",\"status\":\"sent\",\"channel\":\"zalo\"}";
        assertEquals("zalo",client.status(ID,"zalo").channel());
        body=body.replace("zalo","sms");assertThrows(EotpClient.Failure.class,()->client.status(ID,"zalo"));
    }

}
