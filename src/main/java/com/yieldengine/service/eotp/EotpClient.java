package com.yieldengine.service.eotp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.EotpProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;

/** Fixed vendor origin, bounded responses and no automatic retries (send is not idempotent). */
@Component
public class EotpClient {
    private final EotpProperties config;
    private final ObjectMapper json;
    private final HttpClient http;
    private final URI base;
    private static final Set<String> STATUSES = Set.of("queued", "sending", "sent", "failed", "expired");

    @Autowired
    public EotpClient(EotpProperties config, ObjectMapper json) {
        this(config, json, HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER).build(), URI.create("https://eotp.com.vn/api/v1/"));
    }
    EotpClient(EotpProperties config, ObjectMapper json, HttpClient http, URI base) {
        this.config=config; this.json=json; this.http=http; this.base=base;
    }
    public record Sent(String requestId, String status, int expiresIn, String channel) {
        public Sent(String requestId,String status,int expiresIn) { this(requestId,status,expiresIn,"sms"); }
    }
    public record Delivery(String requestId, String status, String channel) {
        public Delivery(String requestId,String status) { this(requestId,status,"sms"); }
    }
    public static class Failure extends RuntimeException {
        private final String code;
        public Failure(String code) { super("eOTP request failed"); this.code=code; }
        public String code() { return code; }
    }

    public Sent send(String phone) {
        return send(phone,"sms");
    }
    public Sent send(String phone,String channel) {
        requireChannel(channel);
        if("zalo".equals(channel) && (phone==null || !phone.matches("\\+84[0-9]{9,10}")))throw new Failure("country_not_supported");
        if (config.isTestPhone(phone)) throw new Failure("test_mode");
        Map<String,Object> body=new HashMap<>(Map.of("phone",phone,"channel",channel));
        if (!config.callbackUrl().isBlank()) body.put("callback_url",config.callbackUrl());
        JsonNode data=call("otp/send",body,40);
        rejectSandbox(data);
        String id=data.path("request_id").asText("");
        String status=data.path("status").asText("");
        if (!data.path("phone_e164").asText("").equals(phone)
                || !id.matches("[a-f0-9]{32}") || !data.path("expires_in").canConvertToInt()
                || data.path("expires_in").asInt()<1 || data.path("expires_in").asInt()>900
                || (data.has("code_type") && !"digits".equals(data.path("code_type").asText()))
                || (data.has("channel") && !channel.equals(data.path("channel").asText()))) throw new Failure("invalid_response");
        if (status.isEmpty()) {
            JsonNode channels=data.path("sent_channels");
            if (!channels.isArray() || channels.size()!=1 || !channel.equals(channels.get(0).asText()))
                throw new Failure("invalid_response");
            status="sent";
        }
        if (!Set.of("queued","sent").contains(status)) throw new Failure("invalid_response");
        return new Sent(id,status,Math.min(300,data.path("expires_in").asInt()),channel);
    }
    public Delivery status(String id) {
        return status(id,"sms");
    }
    public Delivery status(String id,String channel) {
        requireChannel(channel);
        requireId(id);
        JsonNode data=call("otp/status?request_id="+id,null,8);
        rejectSandbox(data);
        String status=data.path("status").asText("");
        if (!id.equals(data.path("request_id").asText()) || !STATUSES.contains(status)
                || (data.has("channel") && !channel.equals(data.path("channel").asText()))) throw new Failure("invalid_response");
        return new Delivery(id,status,channel);
    }
    public void verify(String id, String phone, String code) {
        requireId(id);
        if (config.isTestPhone(phone)) throw new Failure("test_mode");
        JsonNode data=call("otp/verify",Map.of("request_id",id,"phone",phone,"code",code),10);
        rejectSandbox(data);
        if (!data.path("verified").isBoolean() || !data.path("verified").booleanValue()) throw new Failure("invalid_response");
    }
    private static void requireId(String id) {
        if (id==null || !id.matches("[a-f0-9]{32}")) throw new Failure("invalid_response");
    }
    private static void requireChannel(String channel) {
        if(!Set.of("sms","zalo").contains(channel))throw new Failure("invalid_channel");
    }
    private static void rejectSandbox(JsonNode data) {
        if (data.path("test_mode").asBoolean(false) || data.path("sandbox").asBoolean(false)
                || "test".equals(data.path("esms_code").asText())) throw new Failure("test_mode");
    }
    private JsonNode call(String path, Map<String,Object> body, int timeout) {
        if (!config.available()) throw new Failure("not_configured");
        try {
            HttpRequest.Builder builder=HttpRequest.newBuilder(base.resolve(path)).timeout(Duration.ofSeconds(timeout))
                    .header("X-Api-Key",config.key()).header("X-Api-Secret",config.secret())
                    .header("X-Request-Id",UUID.randomUUID().toString()).header("Accept","application/json");
            if(body==null) builder.GET();
            else builder.header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body),StandardCharsets.UTF_8));
            var pending=http.sendAsync(builder.build(), info->new LimitedBody());
            HttpResponse<byte[]> response;
            try { response=pending.get(timeout,TimeUnit.SECONDS); }
            catch(Exception e) { pending.cancel(true); throw e; }
            byte[] bytes=response.body();
            JsonNode data=json.readTree(bytes);
            if(data==null || !data.isObject()) throw new Failure("invalid_response");
            if(response.statusCode()!=200 || !data.path("ok").isBoolean() || !data.path("ok").booleanValue()) {
                String code=data.path("error").asText("");
                throw new Failure(code.matches("[a-z_]{1,48}") ? code : "unavailable");
            }
            return data;
        } catch(Failure e) { throw e; }
        catch(InterruptedException e) { Thread.currentThread().interrupt(); throw new Failure("unavailable"); }
        catch(Exception e) { throw new Failure("unavailable"); }
    }
    /** Apply the size limit while streaming, not after allocating an unbounded provider response. */
    private static class LimitedBody implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> delegate=HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;
        private int size;
        public CompletionStage<byte[]> getBody() { return delegate.getBody(); }
        public void onSubscribe(Flow.Subscription subscription) { this.subscription=subscription;delegate.onSubscribe(subscription); }
        public void onNext(List<ByteBuffer> buffers) {
            for(ByteBuffer b:buffers)size+=b.remaining();
            if(size>16384) { subscription.cancel();delegate.onError(new IOException("eOTP response too large")); }
            else delegate.onNext(buffers);
        }
        public void onError(Throwable error) { delegate.onError(error); }
        public void onComplete() { delegate.onComplete(); }
    }
}
