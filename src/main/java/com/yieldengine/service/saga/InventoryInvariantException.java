package com.yieldengine.service.saga;

/** Roll back the entire allocation before starting compensation in a separate transaction. */
public final class InventoryInvariantException extends RuntimeException {
    public InventoryInvariantException() { super("The complete reservation allocation could not be verified."); }
}
