package com.yieldengine.advisor;

final class AdvisorUnavailableException extends RuntimeException {
    AdvisorUnavailableException() { super("Advisor temporarily unavailable"); }
}
