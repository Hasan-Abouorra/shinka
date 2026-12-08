package app.shinka.domain.sync;

import java.util.Optional;

/** Port zur Prüfung einer Nutzlast gegen ein exportiertes JSON Schema (R2). */
public interface PayloadValidator {

    /**
     * @param schemaId etwa {@code quest.fitness.v1}
     * @param payload  die Nutzlast als JSON-Struktur aus Maps, Listen und Werten
     * @return eine Beschreibung des Problems oder leer, wenn die Nutzlast gültig ist;
     *         ein unbekanntes Schema ist ebenfalls ein Problem
     */
    Optional<String> validate(String schemaId, Object payload);
}
