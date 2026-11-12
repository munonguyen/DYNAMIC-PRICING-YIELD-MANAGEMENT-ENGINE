package com.yieldengine.utils;

import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;

/**
 * Low-level image magic-byte verification, safe filename/path normalization, and disk write helpers.
 */
public final class MediaImageBinaryUtils {

    private static final long MAX_IMAGE_BYTES = 10L * 1024L * 1024L;
    private static final String DEFAULT_CAPTION = "Ảnh thực tế chủ sân tải lên • Góc nhìn trực tiếp tại sân";

    private MediaImageBinaryUtils() {
    }

    public record ValidatedImage(String contentType, String extension, String sanitizedFileName) {}

    public static ValidatedImage validateImageUpload(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Tệp ảnh tải lên không được để trống.");
        }
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw new IllegalArgumentException("Dung lượng ảnh tối đa cho phép là 10MB.");
        }
        byte[] header = readHeaderBytes(file);
        String verifiedContentType = detectVerifiedImageType(header, file.getContentType());
        String extension = extensionForMime(verifiedContentType);
        String safeName = sanitizeFileName(file.getOriginalFilename(), extension);
        return new ValidatedImage(verifiedContentType, extension, safeName);
    }

    public static String sanitizeCaption(String caption) {
        if (caption == null || caption.isBlank()) {
            return DEFAULT_CAPTION;
        }
        String trimmed = caption.trim();
        return trimmed.substring(0, Math.min(trimmed.length(), 240));
    }

    public static Path resolveSafeDiskPath(Path storageRootDir, String storageKey) {
        Path resolved = storageRootDir.resolve(storageKey).normalize();
        if (!resolved.startsWith(storageRootDir)) {
            throw new IllegalArgumentException("Đường dẫn lưu trữ ảnh không hợp lệ.");
        }
        return resolved;
    }

    public static void writeMultipartToPath(MultipartFile file, Path targetPath) {
        try {
            Files.createDirectories(targetPath.getParent());
            try (InputStream in = file.getInputStream()) {
                Files.copy(in, targetPath, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException ex) {
            throw new IllegalStateException("Không thể lưu tệp ảnh xuống thư mục lưu trữ.", ex);
        }
    }

    private static byte[] readHeaderBytes(MultipartFile file) {
        try (InputStream in = file.getInputStream()) {
            byte[] buf = new byte[12];
            int read = in.readNBytes(buf, 0, buf.length);
            return Arrays.copyOf(buf, read);
        } catch (IOException ex) {
            throw new IllegalArgumentException("Không thể đọc dữ liệu ảnh tải lên.", ex);
        }
    }

    private static String detectVerifiedImageType(byte[] h, String declaredContentType) {
        if (h.length >= 3 && (h[0] & 0xFF) == 0xFF && (h[1] & 0xFF) == 0xD8 && (h[2] & 0xFF) == 0xFF) {
            return MediaType.IMAGE_JPEG_VALUE;
        }
        if (h.length >= 8
                && (h[0] & 0xFF) == 0x89 && h[1] == 0x50 && h[2] == 0x4E && h[3] == 0x47
                && h[4] == 0x0D && h[5] == 0x0A && h[6] == 0x1A && h[7] == 0x0A) {
            return MediaType.IMAGE_PNG_VALUE;
        }
        if (h.length >= 12
                && h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F'
                && h[8] == 'W' && h[9] == 'E' && h[10] == 'B' && h[11] == 'P') {
            return "image/webp";
        }
        throw new IllegalArgumentException(
                "Định dạng ảnh không hợp lệ (" + declaredContentType + "). Chỉ chấp nhận JPEG, PNG hoặc WebP thực tế."
        );
    }

    private static String extensionForMime(String mime) {
        return switch (mime) {
            case MediaType.IMAGE_PNG_VALUE -> "png";
            case "image/webp" -> "webp";
            default -> "jpg";
        };
    }

    private static String sanitizeFileName(String originalName, String fallbackExt) {
        if (originalName == null || originalName.isBlank()) {
            return "court-photo." + fallbackExt;
        }
        String base = Paths.get(originalName).getFileName().toString()
                .replaceAll("[^a-zA-Z0-9._-]", "_");
        return base.length() > 120 ? base.substring(0, 120) : base;
    }
}

