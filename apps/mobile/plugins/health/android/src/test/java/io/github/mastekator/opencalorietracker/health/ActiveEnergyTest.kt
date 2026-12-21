package io.github.mastekator.opencalorietracker.health

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Test

class ActiveEnergyTest {
    private val zone = ZoneOffset.ofHours(3)
    private val day = LocalDate.of(2026, 12, 21)

    private fun at(time: String) = Instant.parse("2026-12-21T${time}:00+03:00")
    private fun burn(from: String, to: String, kcal: Double, source: String = "samsung") = Burn(at(from), at(to), kcal, source)
    private fun sums(vararg records: Burn) = activeKcalByDay(records.toList(), zone, day.minusDays(1), day.plusDays(1))
    private fun assertDays(expected: Map<LocalDate, Double>, actual: Map<LocalDate, Double>) {
        assertEquals(expected.keys, actual.keys)
        expected.forEach { (d, kcal) -> assertEquals(kcal, actual.getValue(d), 1e-9) }
    }

    @Test fun nestedRecordOfOneSourceIsNotCountedTwice() =
        assertDays(mapOf(day to 4.0), sums(burn("12:25", "12:25", 0.7), burn("12:25", "12:27", 4.0)))

    @Test fun recordInsideALongerOneCountsNothing() =
        assertDays(mapOf(day to 10.0), sums(burn("10:00", "11:00", 10.0), burn("10:10", "10:20", 3.0)))

    @Test fun partialOverlapCountsTheUncoveredShare() =
        assertDays(mapOf(day to 10.0 + 3.0), sums(burn("10:00", "10:10", 10.0), burn("10:05", "10:15", 6.0)))

    @Test fun zeroLengthRecordOutsideCoverageCountsWhole() =
        assertDays(mapOf(day to 5.7), sums(burn("10:00", "10:10", 5.0), burn("10:10", "10:10", 0.7)))

    @Test fun separateRecordsAddUp() =
        assertDays(mapOf(day to 7.0), sums(burn("09:00", "09:05", 2.0), burn("15:00", "15:30", 5.0)))

    @Test fun sourcesDoNotAddUpTheLargerDayWins() =
        assertDays(
            mapOf(day to 9.0),
            sums(burn("09:00", "10:00", 9.0, "watch"), burn("09:00", "09:30", 4.0, "phone"), burn("12:00", "12:30", 3.0, "phone")),
        )

    @Test fun recordOverMidnightIsSplitByTime() =
        assertDays(mapOf(day to 3.0, day.plusDays(1) to 1.0), sums(Burn(at("23:30"), Instant.parse("2026-12-22T00:10:00+03:00"), 4.0, "s")))

    @Test fun daysOutsideTheRangeAreDropped() =
        assertDays(
            mapOf(day to 1.0),
            activeKcalByDay(listOf(Burn(at("00:00").minusSeconds(3600), at("01:00"), 2.0, "s")), zone, day, day),
        )

    @Test fun noRecordsNoDays() = assertDays(emptyMap(), sums())
}
