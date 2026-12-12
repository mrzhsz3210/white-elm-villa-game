package com.cele.whiteelm;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class GateRoleTest {
    @Test
    public void acceptsOnlyBundledRoleIds() {
        for (String id : new String[]{"myrrh", "tonka", "fennel"}) {
            assertTrue(id, GateController.validRole(id));
        }
        for (String id : new String[]{null, "", "Myrrh", "fennel ", "unknown"}) {
            assertFalse(id, GateController.validRole(id));
        }
    }
}
