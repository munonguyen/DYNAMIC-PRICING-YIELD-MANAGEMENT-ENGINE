package com.yieldengine.service;

import java.io.IOException;

/** SMS delivery capability; a send must obtain a provider acknowledgment before returning. */
public interface OtpSmsSender {
    boolean available();
    void send(String target, String body) throws IOException, InterruptedException;
}
