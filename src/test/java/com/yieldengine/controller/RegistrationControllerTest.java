package com.yieldengine.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.controller.auth.RegistrationController;
import com.yieldengine.exception.*;
import com.yieldengine.record.auth.*;
import com.yieldengine.security.turnstile.*;
import com.yieldengine.service.*;
import com.yieldengine.service.auth.*;
import org.junit.jupiter.api.*;
import org.springframework.http.*;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class RegistrationControllerTest {
    final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    AuthService auth; TurnstileVerifier verifier; TurnstileStateStore state; MockMvc mvc;
    RegisterRequest request = new RegisterRequest("new-player", "player@example.test", "password-123", "New", "Player", null, "registration-token", null, null);
    @BeforeEach void setup() {
        auth=mock(AuthService.class); verifier=mock(TurnstileVerifier.class); state=mock(TurnstileStateStore.class);
        var props=new TurnstileProperties(true,"fixture-site","fixture-secret","arenapulse.online","https://arenapulse.online",1000,"memory",true);
        var proofs=new TurnstileProofVerifier(verifier,state);
        var emails=new RegistrationEmailProtection(props,proofs,state);
        var accounts=new PendingAccountRegistration(auth,emails);
        var flow=new AccountRegistration(props,proofs,accounts);
        mvc=MockMvcBuilders.standaloneSetup(new RegistrationController(flow,mock(RegistrationVerificationService.class),emails))
            .setControllerAdvice(new GlobalExceptionHandler()).build();
        when(auth.register(any())).thenReturn(new UserSummaryResponse(UUID.randomUUID(),"new-player","player@example.test","New","Player","PENDING_VERIFICATION",null,null,List.of()));
    }
    ResultActions register(RegisterRequest body) throws Exception {
        return mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)));
    }
    @Test void missingProofNeverReachesDatabase() throws Exception {
        register(new RegisterRequest("new-player","player@example.test","password-123","New","Player",null))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("AUTH_TURNSTILE_REQUIRED"));
        verifyNoInteractions(auth,verifier,state);
    }
    @Test void oneSolveCreatesOnlyPendingIdentityAndEmailContinuationInOrder() throws Exception {
        register(request).andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PENDING_VERIFICATION"))
            .andExpect(jsonPath("$.accessToken").doesNotExist());
        var order=inOrder(verifier,auth,state);
        order.verify(verifier).verify("registration-token","register",null);
        order.verify(auth).register(request);
        order.verify(state).authorizeRegistrationEmail("new-player","password-123");
        verify(auth,never()).login(any());
    }
    @Test void invalidOrReplayedProofNeverCreatesAccount() throws Exception {
        doThrow(new AppException(com.yieldengine.exception.ErrorCode.AUTH_TURNSTILE_INVALID, "invalid")).when(verifier).verify(any(),eq("register"),isNull());
        register(request).andExpect(status().isForbidden()); verifyNoInteractions(auth,state);
    }
    @Test void duplicateAccountNeverGrantsEmailPermission() throws Exception {
        when(auth.register(any())).thenThrow(new AppException(com.yieldengine.exception.ErrorCode.AUTH_USERNAME_TAKEN, "duplicate"));
        register(request).andExpect(status().isConflict());
        verify(state,never()).authorizeRegistrationEmail(any(),any());
    }
    @Test void nativeProofIsBoundToRegistrationPurpose() throws Exception {
        var id=UUID.randomUUID();
        register(new RegisterRequest("new-player","player@example.test","password-123","New","Player",null,null,id,"private-proof"))
            .andExpect(status().isCreated());
        verify(state).consumeVerified(id,"private-proof","new-player",TurnstileAction.REGISTER); verifyNoInteractions(verifier);
    }
    @Test void mixedAndInvalidInputsDoNotConsumeProof() throws Exception {
        register(new RegisterRequest("new-player","bad-email","password-123","New","Player",null,"token",null,null)).andExpect(status().isBadRequest());
        register(new RegisterRequest("new-player","player@example.test","password-123","New","Player",null,"token",UUID.randomUUID(),"proof")).andExpect(status().isForbidden());
        verifyNoInteractions(auth,verifier,state);
    }
    @Test void registrationOnlyModeStillRequiresValidConfiguration() {
        assertThrows(IllegalArgumentException.class,()->new TurnstileProperties(false,"","","arenapulse.online","https://arenapulse.online",1000,"memory",true));
        var props=new TurnstileProperties(false,"fixture-site","fixture-secret","arenapulse.online","https://arenapulse.online",1000,"memory",true);
        var proofs=new TurnstileProofVerifier(verifier,state);
        var emails=new RegistrationEmailProtection(props,proofs,state);
        var gate=new TurnstileLoginProtection(props,proofs,emails,mock(TurnstileNativeChallengeService.class));
        assertTrue(gate.config().registrationEnabled()); assertEquals("fixture-site",gate.config().siteKey()); assertEquals("login",gate.config().action());
        assertFalse(request.toString().contains("password-123")); assertFalse(request.toString().contains("registration-token"));
    }
}
