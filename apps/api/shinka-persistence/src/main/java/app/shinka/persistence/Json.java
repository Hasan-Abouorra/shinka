package app.shinka.persistence;

import app.shinka.domain.sync.StoreRejection;
import java.util.Collection;
import java.util.Locale;
import java.util.Map;

/**
 * Schreibt Maps, Listen und einfache Werte als JSON-Text für Parameter vom Typ jsonb.
 * Gelesen wird JSON nur in SQL (etwa mit {@code jsonb_each_text}), deshalb genügt ein Schreiber.
 */
final class Json {

    private Json() {
    }

    static String write(Object value) {
        StringBuilder out = new StringBuilder();
        append(out, value);
        return out.toString();
    }

    private static void append(StringBuilder out, Object value) {
        switch (value) {
            case null -> out.append("null");
            case String text -> appendString(out, text);
            case Boolean flag -> out.append(flag);
            case Double number when number.isNaN() || number.isInfinite() -> throw notJson("Zahl ohne JSON-Form");
            case Float number when number.isNaN() || number.isInfinite() -> throw notJson("Zahl ohne JSON-Form");
            case Number number -> out.append(number);
            case Map<?, ?> map -> appendObject(out, map);
            case Collection<?> items -> appendArray(out, items);
            default -> throw notJson("Wert vom Typ " + value.getClass().getSimpleName());
        }
    }

    private static void appendObject(StringBuilder out, Map<?, ?> map) {
        out.append('{');
        boolean first = true;
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            if (!(entry.getKey() instanceof String key)) {
                throw notJson("Schlüssel ist kein Text");
            }
            if (!first) {
                out.append(',');
            }
            first = false;
            appendString(out, key);
            out.append(':');
            append(out, entry.getValue());
        }
        out.append('}');
    }

    private static void appendArray(StringBuilder out, Collection<?> items) {
        out.append('[');
        boolean first = true;
        for (Object item : items) {
            if (!first) {
                out.append(',');
            }
            first = false;
            append(out, item);
        }
        out.append(']');
    }

    private static void appendString(StringBuilder out, String text) {
        out.append('"');
        for (int index = 0; index < text.length(); index++) {
            char character = text.charAt(index);
            switch (character) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                case '\b' -> out.append("\\b");
                case '\f' -> out.append("\\f");
                default -> {
                    if (character < 0x20) {
                        out.append(String.format(Locale.ROOT, "\\u%04x", (int) character));
                    } else {
                        out.append(character);
                    }
                }
            }
        }
        out.append('"');
    }

    private static StoreRejection notJson(String what) {
        return new StoreRejection("Kein gültiger JSON-Wert: " + what);
    }
}
