package com.yieldengine.exception;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ErrorCodeArchitectureTest {
    private static final Path ROOT = Path.of("src/main/java/com/yieldengine");

    @Test
    void businessLayersDoNotChooseHttpStatuses() throws IOException {
        List<String> violations = new ArrayList<>();
        for (Path file : businessFiles()) {
            String relative = ROOT.relativize(file).toString();
            String source = Files.readString(file);
            if (source.contains("HttpStatus") || source.contains("ResponseStatusException")) {
                violations.add(relative);
            }
        }
        assertEquals(List.of(), violations, "Choose an ErrorCode instead of an HTTP status");
    }

    @Test
    void namedBusinessFailuresUseTypedCatalogEntries() throws IOException {
        Pattern rawCode = Pattern.compile(
                "new (?:[\\w.]*)(?:App|BusinessConflict|ForbiddenAccess|Unauthorized|ResourceNotFound)Exception"
                        + "\\(\\s*\"[A-Z][A-Z_0-9]+\"\\s*,");
        List<String> violations = new ArrayList<>();
        for (Path file : businessFiles()) {
            String relative = ROOT.relativize(file).toString();
            if (rawCode.matcher(Files.readString(file)).find()) {
                violations.add(relative);
            }
        }
        assertEquals(List.of(), violations, "Use a typed ErrorCode for named business failures");
    }

    private static List<Path> businessFiles() throws IOException {
        List<Path> files = new ArrayList<>();
        for (String directory : List.of("service", "security", "validate", "utils")) {
            try (var paths = Files.walk(ROOT.resolve(directory))) {
                files.addAll(paths.filter(file -> file.toString().endsWith(".java")).toList());
            }
        }
        return files;
    }
}
