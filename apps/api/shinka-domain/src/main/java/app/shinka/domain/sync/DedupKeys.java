package app.shinka.domain.sync;

import static java.util.Map.entry;

import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Bildet den fachlichen Schlüssel eines Ereignisses nach denselben Vorlagen wie
 * der Domänenkern der App ({@code DEDUP_KEY_TEMPLATES}). Der Server verlässt sich
 * nicht auf den Schlüssel des Geräts, sondern rechnet nach (R1).
 */
public final class DedupKeys {

    /** Leerer Wert: Jedes Ereignis dieses Typs zählt einzeln. */
    private static final Map<String, String> TEMPLATES = Map.ofEntries(
            entry("quest.completed", "quest.completed:{questId}:{occurrence}"),
            entry("dev.step_completed", "dev.step_completed:{itemId}"),
            entry("fitness.set_logged", "fitness.set_logged:{itemId}"),
            entry("language.card_reviewed", ""),
            entry("language.card_recognized", "language.card_recognized:{cardId}:{day}"),
            entry("knowledge.insight_captured", "knowledge.insight_captured:{noteId}"),
            entry("focus.session_completed", ""),
            entry("rhythm.rest_day_set", ""));

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(\\w+)}");

    private DedupKeys() {
    }

    public static boolean isKnownType(String type) {
        return TEMPLATES.containsKey(type);
    }

    /**
     * Liefert den Schlüssel oder leer, wenn der Typ keinen hat.
     *
     * @throws IllegalArgumentException wenn der Typ unbekannt ist oder ein Feld fehlt oder kein Text ist
     */
    public static Optional<String> compute(String type, Map<?, ?> payload) {
        String template = TEMPLATES.get(type);
        if (template == null) {
            throw new IllegalArgumentException("Unbekannter Ereignistyp: " + type);
        }
        if (template.isEmpty()) {
            return Optional.empty();
        }
        Matcher matcher = PLACEHOLDER.matcher(template);
        StringBuilder key = new StringBuilder();
        while (matcher.find()) {
            // Nur Text: Zahlen schreiben Java und JavaScript verschieden (5.0 gegenüber 5).
            if (!(payload.get(matcher.group(1)) instanceof String value) || value.isEmpty()) {
                throw new IllegalArgumentException(type + ": Feld " + matcher.group(1) + " fehlt oder ist kein Text");
            }
            matcher.appendReplacement(key, Matcher.quoteReplacement(value));
        }
        matcher.appendTail(key);
        return Optional.of(key.toString());
    }

    public static Map<String, String> templates() {
        return TEMPLATES;
    }
}
