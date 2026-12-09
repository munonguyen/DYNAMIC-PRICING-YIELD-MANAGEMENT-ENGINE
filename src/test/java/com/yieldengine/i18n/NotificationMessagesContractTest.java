package com.yieldengine.i18n;

import org.junit.jupiter.api.Test;
import java.nio.file.*;
import java.util.*;
import java.util.regex.Pattern;
import static org.junit.jupiter.api.Assertions.*;

class NotificationMessagesContractTest {
    @Test void everyNotificationLiteralResolvesInEachBundleWithMatchingArguments() throws Exception {
        Set<String> keys=new TreeSet<>();var pattern=Pattern.compile("\"(notif\\.[a-z_.]+)\"");
        try(var files=Files.walk(Path.of("src/main/java"))) {
            for(Path p:files.filter(p->p.toString().endsWith(".java")).toList()) {
                var matches=pattern.matcher(Files.readString(p));while(matches.find())keys.add(matches.group(1));
            }
        }
        assertEquals(40,keys.size());
        for(String name:List.of("messages.properties","messages_vi.properties","messages_en.properties")) {
            Properties bundle=new Properties();try(var reader=Files.newBufferedReader(Path.of("src/main/resources",name))){bundle.load(reader);}
            for(String key:keys)assertTrue(bundle.containsKey(key),name+" missing "+key);
        }
        for(String key:keys) {
            String vi=Messages.vi(key,90000,90000,90000,90000);
            String en=Messages.en(key,90000,90000,90000,90000);
            assertFalse(vi.equals(key));assertFalse(en.equals(key));assertFalse(vi.contains("{0"));assertFalse(en.contains("{0"));
        }
        assertTrue(Messages.en("notif.booking.cancelled.refund_body",90000).contains("not confirmation"));
    }
}
