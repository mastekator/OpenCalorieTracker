package io.github.mastekator.opencalorietracker.health

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** One active-energy record, reduced to what the day sums need. */
data class Burn(val start: Instant, val end: Instant, val kcal: Double, val source: String)

/**
 * Active kcal per local day between [first] and [last] (OCT-1206). Health Connect's aggregate adds up
 * overlapping records of one app (Samsung Health nests them), so the sum is counted here: within a
 * source only the part of a record not covered by an earlier one counts, by share of its time; a
 * record spanning midnight is split by time; between sources the larger day total wins, so a watch
 * and a phone don't add up. Days without records are left out.
 */
fun activeKcalByDay(records: List<Burn>, zone: ZoneId, first: LocalDate, last: LocalDate): Map<LocalDate, Double> {
    val perSource = records.groupBy { it.source }.values.map { burns ->
        val days = mutableMapOf<LocalDate, Double>()
        var covered = Instant.MIN
        // Longer first on the same start, so a record nested at the start counts as covered.
        for (b in burns.sortedWith(compareBy<Burn> { it.start }.thenByDescending { it.end })) {
            val from = maxOf(b.start, covered)
            val total = Duration.between(b.start, b.end).toMillis()
            if (total <= 0L) {
                // Zero length: whole inside a covered span, nothing; otherwise all to its day.
                if (b.start >= covered) days.merge(b.start.atZone(zone).toLocalDate(), b.kcal, Double::plus)
            } else if (from < b.end) {
                var at = from
                while (at < b.end) {
                    val day = at.atZone(zone).toLocalDate()
                    val next = minOf(b.end, day.plusDays(1).atStartOfDay(zone).toInstant())
                    days.merge(day, b.kcal * Duration.between(at, next).toMillis() / total, Double::plus)
                    at = next
                }
            }
            covered = maxOf(covered, b.end)
        }
        days
    }
    return perSource.flatMap { it.entries }
        .filter { it.key in first..last }
        .groupBy({ it.key }, { it.value })
        .mapValues { it.value.max() }
        .toSortedMap()
}
