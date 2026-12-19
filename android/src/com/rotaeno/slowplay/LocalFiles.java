package com.rotaeno.slowplay;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class LocalFiles {
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d*)-(\\d*)", Pattern.CASE_INSENSITIVE);

    private LocalFiles() {}

    static WebResourceResponse serve(File directory, WebResourceRequest request, String audioMime) {
        String path = request.getUrl().getEncodedPath();
        boolean audio = "/audio".equals(path);
        if (!audio && !"/chart.txt".equals(path)) return error(404, "Not Found");
        String method = request.getMethod();
        if (!"GET".equals(method) && !"HEAD".equals(method)) {
            Map<String, String> headers = headers();
            headers.put("Allow", "GET, HEAD");
            return response("text/plain", "UTF-8", 405, "Method Not Allowed", headers, empty());
        }
        boolean head = "HEAD".equals(method);
        File file = new File(directory, audio ? "audio.dat" : "chart.txt");
        String mime = audio ? audioMime : "text/plain";
        String encoding = audio ? null : "UTF-8";
        RandomAccessFile source = null;
        try {
            source = new RandomAccessFile(file, "r");
            long length = source.length();
            Map<String, String> headers = headers();
            int status = 200;
            String reason = "OK";
            long start = 0;
            long end = length - 1;
            if (audio) {
                headers.put("Accept-Ranges", "bytes");
                String range = head ? null : requestHeader(request, "Range");
                if (range != null) {
                    Matcher match = RANGE.matcher(range.trim());
                    // For unsupported syntax (including multiple ranges), return the whole resource.
                    if (match.matches() && !(match.group(1).isEmpty() && match.group(2).isEmpty())) {
                        try {
                            if (match.group(1).isEmpty()) {
                                long suffix = Long.parseLong(match.group(2));
                                start = length - Math.min(suffix, length);
                            } else {
                                start = Long.parseLong(match.group(1));
                                if (!match.group(2).isEmpty()) end = Math.min(end, Long.parseLong(match.group(2)));
                            }
                        } catch (NumberFormatException exception) {
                            return unsatisfiable(headers, length);
                        }
                        if (start > end) return unsatisfiable(headers, length);
                        status = 206;
                        reason = "Partial Content";
                        headers.put("Content-Range", "bytes " + start + "-" + end + "/" + length);
                    }
                }
            }
            long count = end - start + 1;
            headers.put("Content-Length", Long.toString(count));
            if (head) return response(mime, encoding, status, reason, headers, empty());
            source.seek(start);
            WebResourceResponse result = response(mime, encoding, status, reason, headers, new Slice(source, count));
            source = null; // WebView closes the stream.
            return result;
        } catch (FileNotFoundException exception) {
            return error(404, "Not Found");
        } catch (IOException exception) {
            return error(500, "Internal Server Error");
        } finally {
            if (source != null) {
                try { source.close(); } catch (IOException ignored) { }
            }
        }
    }

    /** 从 APK 的 assets/www/ 里读取本地曲库静态文件（index.html 的 JS 用 https://appassets.local/www/... 访问）。 */
    static WebResourceResponse serveAsset(android.content.res.AssetManager assets, String assetPath) {
        try {
            InputStream in = assets.open("www/" + assetPath);
            String mime = mimeOf(assetPath);
            String encoding = (mime.startsWith("text/") || mime.equals("application/json")
                    || mime.equals("application/javascript")) ? "UTF-8" : null;
            return response(mime, encoding, 200, "OK", headers(), in);
        } catch (IOException e) {
            return error(404, "Not Found");
        }
    }

    private static String mimeOf(String path) {
        String l = path.toLowerCase(java.util.Locale.US);
        if (l.endsWith(".json")) return "application/json";
        if (l.endsWith(".txt")) return "text/plain";
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js")) return "application/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
        if (l.endsWith(".svg")) return "image/svg+xml";
        if (l.endsWith(".wav")) return "audio/wav";
        if (l.endsWith(".mp3")) return "audio/mpeg";
        if (l.endsWith(".ogg")) return "audio/ogg";
        if (l.endsWith(".m4a")) return "audio/mp4";
        return "application/octet-stream";
    }

    private static String requestHeader(WebResourceRequest request, String name) {
        for (Map.Entry<String, String> header : request.getRequestHeaders().entrySet()) {
            if (name.equalsIgnoreCase(header.getKey())) return header.getValue();
        }
        return null;
    }

    private static Map<String, String> headers() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Access-Control-Expose-Headers", "Accept-Ranges, Content-Range");
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        return headers;
    }

    private static WebResourceResponse unsatisfiable(Map<String, String> headers, long length) {
        headers.put("Content-Range", "bytes */" + length);
        headers.put("Content-Length", "0");
        return response("text/plain", "UTF-8", 416, "Range Not Satisfiable", headers, empty());
    }

    static WebResourceResponse error(int status, String reason) {
        return response("text/plain", "UTF-8", status, reason, headers(), empty());
    }

    private static InputStream empty() {
        return new ByteArrayInputStream(new byte[0]);
    }

    private static WebResourceResponse response(String mime, String encoding, int status, String reason,
                                                Map<String, String> headers, InputStream stream) {
        return new WebResourceResponse(mime, encoding, status, reason, headers, stream);
    }

    private static final class Slice extends InputStream {
        private final RandomAccessFile source;
        private long remaining;

        Slice(RandomAccessFile source, long remaining) {
            this.source = source;
            this.remaining = remaining;
        }

        @Override public int read() throws IOException {
            if (remaining == 0) return -1;
            int value = source.read();
            if (value >= 0) remaining--;
            return value;
        }

        @Override public int read(byte[] buffer, int offset, int length) throws IOException {
            if (length == 0) return 0;
            if (remaining == 0) return -1;
            int count = source.read(buffer, offset, (int) Math.min(length, remaining));
            if (count > 0) remaining -= count;
            return count;
        }

        @Override public int available() {
            return (int) Math.min(remaining, Integer.MAX_VALUE);
        }

        @Override public void close() throws IOException {
            source.close();
        }
    }
}
