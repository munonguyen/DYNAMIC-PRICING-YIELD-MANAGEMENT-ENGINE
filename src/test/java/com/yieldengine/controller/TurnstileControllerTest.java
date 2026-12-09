package com.yieldengine.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.controller.auth.*;
import com.yieldengine.exception.GlobalExceptionHandler;
import com.yieldengine.exception.AppException;
import com.yieldengine.record.auth.*;
import com.yieldengine.record.auth.TurnstileRecords.*;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.security.turnstile.*;
import com.yieldengine.service.*;
import org.junit.jupiter.api.*;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class TurnstileControllerTest {
    AuthService auth;RegistrationVerificationService registration;TurnstileVerifier verifier;TurnstileStateStore state;TurnstileLoginProtection gate;MockMvc mvc;
    ObjectMapper json=new ObjectMapper().findAndRegisterModules();
    @BeforeEach void setup(){setup(true);}
    void setup(boolean enabled){
        auth=mock(AuthService.class);verifier=mock(TurnstileVerifier.class);state=mock(TurnstileStateStore.class);
        var props=new TurnstileProperties(enabled,"fixture-site","fixture-secret","arenapulse.online","https://arenapulse.online",5000,"memory");
        var proofs=new TurnstileProofVerifier(verifier,state);
        var emails=new RegistrationEmailProtection(props,proofs,state);
        gate=new TurnstileLoginProtection(props,proofs,emails,new TurnstileNativeChallengeService(props,verifier,state,new TurnstileNativeTickets(props,json)));registration=mock(RegistrationVerificationService.class);
        mvc=MockMvcBuilders.standaloneSetup(new AuthSessionController(auth,mock(PasswordResetService.class),mock(RbacGuard.class),gate),new TurnstileController(gate),new RegistrationController(mock(com.yieldengine.service.auth.AccountRegistration.class),registration,emails)).setControllerAdvice(new GlobalExceptionHandler()).build();
        when(auth.login(any())).thenReturn(new AuthResponse("session-token",Instant.now().plusSeconds(100),UUID.randomUUID(),"player","player@example.test","Player",List.of()));
    }
    @Test void exposesOnlyPublicConfigWithNoStore() throws Exception {
        mvc.perform(get("/api/v1/auth/turnstile/config")).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.enabled").value(true)).andExpect(jsonPath("$.siteKey").value("fixture-site")).andExpect(jsonPath("$.action").value("login")).andExpect(jsonPath("$.secretKey").doesNotExist());
    }
    @Test void missingTokenIsRejectedBeforePasswordChecksEvenWithSpoofedPlatformHeaders() throws Exception {
        for(String platform:List.of("WEB","NATIVE","ANDROID","IOS"))mvc.perform(post("/api/v1/auth/login").header("X-Platform",platform).header("User-Agent","ArenaPulse Native").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\",\"password\":\"password\"}"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("AUTH_TURNSTILE_REQUIRED"));
        verifyNoInteractions(auth,verifier,state);
    }
    @Test void validatesBeforeAuthenticationAndUsesNoNativeOriginExemption() throws Exception {
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\",\"password\":\"password\",\"turnstileToken\":\"proof-token\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.accessToken").value("session-token"));
        var order=inOrder(verifier,auth);order.verify(verifier).verify("proof-token","login",null);order.verify(auth).login(any());
    }
    @Test void oversizedOrMixedProofInputIsRejectedBeforeAuthentication() throws Exception {
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\",\"password\":\"password\",\"turnstileToken\":\""+"a".repeat(2049)+"\"}" )).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\",\"password\":\"password\",\"turnstileToken\":\"token\",\"turnstileChallengeId\":\""+UUID.randomUUID()+"\",\"turnstileProof\":\"proof\"}" )).andExpect(status().isForbidden());
        verifyNoInteractions(auth,verifier,state);
    }
    @Test void disabledGatePreservesExistingClientsAndDoesNotContactCloudflare() throws Exception {
        setup(false);mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\",\"password\":\"password\"}" )).andExpect(status().isOk());verifyNoInteractions(verifier,state);
        mvc.perform(get("/api/v1/auth/turnstile/config")).andExpect(jsonPath("$.enabled").value(false)).andExpect(jsonPath("$.siteKey").isEmpty());
    }
    @Test void nativeCompletionBindsProviderActionAndChallengeData() throws Exception {
        var response=mvc.perform(post("/api/v1/auth/turnstile/native/start").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\"}"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andReturn().getResponse();
        var started=json.readTree(response.getContentAsString());UUID id=UUID.fromString(started.get("challengeId").asText());String proof=started.get("proof").asText();
        String url=started.get("challengeUrl").asText();assertTrue(url.startsWith("https://arenapulse.online/auth/turnstile.html#challenge="+id+"&ticket="));
        assertFalse(url.contains(proof));verifyNoInteractions(state,verifier);String ticket=url.substring(url.indexOf("&ticket=")+8);
        Instant issuedAt=Instant.now().minusSeconds(290);when(verifier.verify("token","login_native",id.toString())).thenReturn(issuedAt);
        mvc.perform(post("/api/v1/auth/turnstile/native/complete").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("challengeId",id,"challengeTicket",ticket,"turnstileToken","token")))).andExpect(status().isNoContent());
        var order=inOrder(verifier,state);order.verify(verifier).verify("token","login_native",id.toString());order.verify(state).saveVerified(eq(id),argThat(v->v.expiresAt().equals(issuedAt.plusSeconds(300))));
        verifyNoInteractions(auth);
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("username","player","password","password","turnstileChallengeId",id,"turnstileProof",proof)))).andExpect(status().isOk());
        verify(state).consumeVerified(id,proof,"player",TurnstileAction.LOGIN);
    }
    @Test void registrationEmailEndpointCannotBeUsedAsUnprotectedPasswordOracle() throws Exception {
        mvc.perform(post("/api/v1/auth/email/challenge").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\",\"password\":\"password\"}")).andExpect(status().isForbidden());
        verifyNoInteractions(auth,registration,verifier);verify(state).consumeRegistrationEmailApproval("player","password");
        when(state.consumeRegistrationEmailApproval("player","password")).thenReturn(true);
        mvc.perform(post("/api/v1/auth/email/challenge").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\",\"password\":\"password\"}")).andExpect(status().isOk());verify(registration).request(any());
    }
    @Test void onlyProtectedPasswordVerifiedPendingLoginGrantsRegistrationResends() throws Exception {
        when(auth.login(any())).thenThrow(new AppException(com.yieldengine.exception.ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED, "pending"));
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"player\",\"password\":\"password\",\"turnstileToken\":\"token\"}")).andExpect(status().isForbidden());
        var order=inOrder(verifier,auth,state);order.verify(verifier).verify("token","login",null);order.verify(auth).login(any());order.verify(state).authorizeRegistrationEmail("player","password");
    }
    @Test void pendingLoginContinuationUsesWireCodeForTheLegacyStatusAlias() throws Exception {
        when(auth.login(any())).thenThrow(new AppException(
                com.yieldengine.exception.ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED_FOR_ACTIVATION, "pending"));
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"player\",\"password\":\"password\",\"turnstileToken\":\"token\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_EMAIL_VERIFICATION_REQUIRED"));
        var order = inOrder(verifier, auth, state);
        order.verify(verifier).verify("token", "login", null);
        order.verify(auth).login(any());
        order.verify(state).authorizeRegistrationEmail("player", "password");
    }
    @Test void requestObjectsNeverPrintCredentialsOrTokens(){
        assertFalse(new LoginRequest("player","sensitive-password","token").toString().contains("sensitive-password"));
        assertFalse(new NativeStarted(UUID.randomUUID(),"private-proof","https://arenapulse.online",300).toString().contains("private-proof"));
    }
}
