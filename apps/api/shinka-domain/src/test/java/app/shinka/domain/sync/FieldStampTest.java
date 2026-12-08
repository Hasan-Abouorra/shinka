package app.shinka.domain.sync;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class FieldStampTest {

    private static final String PHONE = "0193a5b0-7c00-7000-8000-00000000d001";
    private static final String LAPTOP = "0193a5b0-7c00-7000-8000-00000000d002";
    private static final long NOW = 1_796_749_200_000L;

    @Test
    void liestUndSchreibtDieTextform() {
        FieldStamp stamp = new FieldStamp(NOW, 7, PHONE);
        assertEquals("001796749200000-00007-" + PHONE, stamp.text());
        assertEquals(Optional.of(stamp), FieldStamp.parse(stamp.text()));
    }

    @Test
    void sortiertWieDerTextvergleich() {
        List<FieldStamp> stamps = List.of(
                new FieldStamp(NOW, 10, PHONE), new FieldStamp(NOW, 9, LAPTOP), new FieldStamp(NOW + 1, 0, PHONE),
                new FieldStamp(999_999_999_999L, 0, PHONE), new FieldStamp(1_000_000_000_000L, 0, PHONE),
                new FieldStamp(NOW, 9, PHONE));
        for (FieldStamp a : stamps) {
            for (FieldStamp b : stamps) {
                assertEquals(Integer.signum(a.text().compareTo(b.text())), Integer.signum(a.compareTo(b)), a + " / " + b);
            }
        }
    }

    @Test
    void lehntUngueltigeTexteAb() {
        String valid = new FieldStamp(NOW, 0, PHONE).text();
        for (Object invalid : new Object[] {null, 42, "", "gestern", valid.toUpperCase(), valid + "\n", " " + valid,
                "1796749200000-00000-" + PHONE}) {
            assertTrue(FieldStamp.parse(invalid).isEmpty(), String.valueOf(invalid));
        }
        assertThrows(IllegalArgumentException.class, () -> new FieldStamp(NOW, FieldStamp.MAX_COUNTER + 1, PHONE));
        assertThrows(IllegalArgumentException.class, () -> new FieldStamp(NOW, 0, "Telefon"));
    }

    @Test
    void schreibtZiffernUnabhaengigVonDerSpracheDesServers() {
        Locale previous = Locale.getDefault();
        try {
            Locale.setDefault(Locale.forLanguageTag("ar-EG"));
            assertEquals("001796749200000-00007-" + PHONE, new FieldStamp(NOW, 7, PHONE).text());
        } finally {
            Locale.setDefault(previous);
        }
    }

    @Test
    void laesstStempelInnerhalbDerAbweichungUnveraendert() {
        StampClock clock = new StampClock(NOW);
        FieldStamp ahead = new FieldStamp(NOW + FieldStamp.MAX_FUTURE_SKEW_MS, 3, PHONE);
        assertSame(ahead, clock.normalize(ahead));
    }

    @Test
    void setztStempelAusDerZukunftInReihenfolgeAufDieServerzeit() {
        StampClock clock = new StampClock(NOW);
        FieldStamp first = clock.normalize(new FieldStamp(NOW + 86_400_000L, 0, PHONE));
        FieldStamp second = clock.normalize(new FieldStamp(NOW + 86_400_001L, 0, PHONE));
        assertEquals(new FieldStamp(NOW, 0, PHONE), first);
        assertEquals(new FieldStamp(NOW, 1, PHONE), second);
    }

    @Test
    void wechseltDieMillisekundeWennDerZaehlerVollIst() {
        StampClock clock = new StampClock(NOW);
        FieldStamp future = new FieldStamp(NOW + 86_400_000L, 0, PHONE);
        FieldStamp last = null;
        for (int index = 0; index <= FieldStamp.MAX_COUNTER + 1; index++) {
            last = clock.normalize(future);
        }
        assertEquals(new FieldStamp(NOW + 1, 0, PHONE), last);
    }
}
