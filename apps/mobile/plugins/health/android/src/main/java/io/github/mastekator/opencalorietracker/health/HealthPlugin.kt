package io.github.mastekator.opencalorietracker.health

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.HydrationRecord
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Length
import androidx.health.connect.client.units.Mass
import androidx.health.connect.client.units.Percentage
import androidx.health.connect.client.units.Volume
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Instant
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import java.util.UUID
import kotlin.reflect.KClass
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Health Connect for «Health» (ADR-0048 §6), the same interface as HealthKit on iOS. A meal is one
 * NutritionRecord with clientRecordId = the meal's clientId: Health Connect replaces it on a higher
 * clientRecordVersion and ignores the same or a lower one, so no local id map is kept.
 */
@CapacitorPlugin(name = "Health")
class HealthPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val client by lazy { HealthConnectClient.getOrCreate(context) }
    private val mealsWrite = HealthPermission.getWritePermission(NutritionRecord::class)
    private val permissions = mapOf(
        // Read too: the app finds its own entries again (listMeals).
        "meals" to setOf(mealsWrite, HealthPermission.getReadPermission(NutritionRecord::class)),
        "profile" to setOf(
            HealthPermission.getReadPermission(WeightRecord::class),
            HealthPermission.getReadPermission(HeightRecord::class),
        ),
        "activeEnergy" to setOf(HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)) +
            // seedTestSamples writes active energy; the permission is declared in the debug manifest only.
            (if (BuildConfig.DEBUG) setOf(HealthPermission.getWritePermission(ActiveCaloriesBurnedRecord::class)) else emptySet()),
        "weighings" to readWrite(WeightRecord::class) + readWrite(BodyFatRecord::class),
        "water" to readWrite(HydrationRecord::class),
        "height" to setOf(HealthPermission.getWritePermission(HeightRecord::class)),
        "steps" to setOf(HealthPermission.getReadPermission(StepsRecord::class)) +
            // seedTestSamples writes steps; the permission is declared in the debug manifest only.
            (if (BuildConfig.DEBUG) setOf(HealthPermission.getWritePermission(StepsRecord::class)) else emptySet()),
    )

    private fun readWrite(type: KClass<out Record>) =
        setOf(HealthPermission.getReadPermission(type), HealthPermission.getWritePermission(type))

    /** ADR-0066 §3: the plugin speaks kg, %, cm and ml, as Health Connect does after conversion. */
    private val sampleTypes: Map<String, KClass<out Record>> = mapOf(
        "weight" to WeightRecord::class,
        "bodyFat" to BodyFatRecord::class,
        "height" to HeightRecord::class,
        "water" to HydrationRecord::class,
    )

    private fun sdkStatus() = HealthConnectClient.getSdkStatus(context, PROVIDER)

    /** Runs a Health Connect call; any failure rejects the call instead of crashing the app. */
    private fun run(call: PluginCall, block: suspend () -> Unit) {
        scope.launch {
            try {
                block()
            } catch (e: Exception) {
                call.reject(e.message ?: e.javaClass.simpleName)
            }
        }
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val status = sdkStatus()
        val result = JSObject().put("available", status == HealthConnectClient.SDK_AVAILABLE)
        if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) result.put("installRequired", true)
        call.resolve(result)
    }

    @PluginMethod
    fun requestAuthorization(call: PluginCall) {
        if (sdkStatus() != HealthConnectClient.SDK_AVAILABLE) return call.reject("Health Connect is not available")
        val types = call.getArray("types")?.toList<String>() ?: emptyList()
        val wanted = types.flatMap { permissions[it] ?: emptySet() }.toSet()
        run(call) {
            if (client.permissionController.getGrantedPermissions().containsAll(wanted)) return@run resolveGranted(call)
            val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, wanted)
            startActivityForResult(call, intent, "permissionsResult")
        }
    }

    /** What `requestAuthorization` answers, without the system screen: access may be revoked in settings. */
    @PluginMethod
    fun checkAuthorization(call: PluginCall) {
        if (sdkStatus() != HealthConnectClient.SDK_AVAILABLE) return call.reject("Health Connect is not available")
        run(call) { resolveGranted(call) }
    }

    @ActivityCallback
    private fun permissionsResult(call: PluginCall, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        run(call) { resolveGranted(call) }
    }

    private suspend fun resolveGranted(call: PluginCall) {
        val granted = client.permissionController.getGrantedPermissions()
        val writes = { types: List<KClass<out Record>> -> types.all { HealthPermission.getWritePermission(it) in granted } }
        call.resolve(
            JSObject()
                .put("meals", mealsWrite in granted)
                .put("weighings", writes(listOf(WeightRecord::class, BodyFatRecord::class)))
                .put("weighingsRead", HealthPermission.getReadPermission(WeightRecord::class) in granted)
                .put("bodyFatRead", HealthPermission.getReadPermission(BodyFatRecord::class) in granted)
                .put("waterRead", HealthPermission.getReadPermission(HydrationRecord::class) in granted)
                .put("water", writes(listOf(HydrationRecord::class)))
                .put("height", writes(listOf(HeightRecord::class))),
        )
    }

    @PluginMethod
    fun readProfile(call: PluginCall) {
        run(call) {
            val granted = client.permissionController.getGrantedPermissions()
            val result = JSObject()
            // Health Connect keeps no birth date or sex: absent, as the interface allows.
            if (HealthPermission.getReadPermission(WeightRecord::class) in granted) {
                latest(WeightRecord::class)?.let { result.put("weightKg", it.weight.inKilograms) }
            }
            if (HealthPermission.getReadPermission(HeightRecord::class) in granted) {
                latest(HeightRecord::class)?.let { result.put("heightCm", it.height.inMeters * 100) }
            }
            call.resolve(result)
        }
    }

    private suspend fun <T : androidx.health.connect.client.records.Record> latest(type: kotlin.reflect.KClass<T>): T? =
        client.readRecords(
            ReadRecordsRequest(type, TimeRangeFilter.before(Instant.now()), ascendingOrder = false, pageSize = 1),
        ).records.firstOrNull()

    @PluginMethod
    fun readActiveEnergy(call: PluginCall) {
        val zone = ZoneId.systemDefault()
        val from = instant(call, "from") ?: return call.reject("from and to are required")
        val to = instant(call, "to") ?: return call.reject("from and to are required")
        run(call) {
            if (HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class) !in client.permissionController.getGrantedPermissions()) {
                return@run call.resolve(JSObject().put("days", JSArray()))
            }
            val first = LocalDateTime.ofInstant(from, zone).toLocalDate()
            val last = LocalDateTime.ofInstant(to, zone)
            // Raw records, not the aggregate: it adds up one app's overlapping records (OCT-1206).
            val burns = readAll(ActiveCaloriesBurnedRecord::class, TimeRangeFilter.between(first.atStartOfDay(), last), null)
                .map { it as ActiveCaloriesBurnedRecord }
                .map { Burn(it.startTime, it.endTime, it.energy.inKilocalories, it.metadata.dataOrigin.packageName) }
            val days = JSArray()
            for ((date, kcal) in activeKcalByDay(burns, zone, first, last.toLocalDate())) {
                days.put(JSObject().put("date", date.toString()).put("kcal", kcal))
            }
            call.resolve(JSObject().put("days", days))
        }
    }

    @PluginMethod
    fun readSteps(call: PluginCall) = dailySums(call, StepsRecord::class, StepsRecord.COUNT_TOTAL, "steps") { it }

    private fun <T : Any> dailySums(
        call: PluginCall,
        type: KClass<out Record>,
        metric: AggregateMetric<T>,
        key: String,
        value: (T) -> Any,
    ) {
        val zone = ZoneId.systemDefault()
        val from = instant(call, "from") ?: return call.reject("from and to are required")
        val to = instant(call, "to") ?: return call.reject("from and to are required")
        run(call) {
            // Not allowed: no days, as on iOS, instead of a SecurityException.
            if (HealthPermission.getReadPermission(type) !in client.permissionController.getGrantedPermissions()) {
                return@run call.resolve(JSObject().put("days", JSArray()))
            }
            // Local days, summed by the system across sources without double counting (AC-7.11).
            val groups = client.aggregateGroupByPeriod(
                AggregateGroupByPeriodRequest(
                    metrics = setOf(metric),
                    timeRangeFilter = TimeRangeFilter.between(
                        LocalDateTime.ofInstant(from, zone).toLocalDate().atStartOfDay(),
                        LocalDateTime.ofInstant(to, zone),
                    ),
                    timeRangeSlicer = Period.ofDays(1),
                ),
            )
            val days = JSArray()
            for (group in groups) {
                val sum = group.result[metric] ?: continue
                days.put(JSObject().put("date", group.startTime.toLocalDate().toString()).put(key, value(sum)))
            }
            call.resolve(JSObject().put("days", days))
        }
    }

    @PluginMethod
    fun writeMeal(call: PluginCall) {
        val id = call.getString("id")
        val eaten = instant(call, "date")
        if (id == null || eaten == null) return call.reject("id and date are required")
        val version = (call.getInt("version") ?: 0).toLong()
        val grams = { key: String -> Mass.grams(maxOf(0.0, call.getDouble(key) ?: 0.0)) }
        // ADR-0068 §2: micros (shared MICRO_KEYS) go into the same record; a missing key stays null.
        val micros = call.getObject("micros")
        val micro = { key: String, mass: (Double) -> Mass ->
            if (micros?.has(key) == true) mass(maxOf(0.0, micros.getDouble(key))) else null
        }
        run(call) {
            val (start, end) = span(eaten)
            val offset = ZoneId.systemDefault().rules.getOffset(start)
            client.insertRecords(
                listOf(
                    NutritionRecord(
                        startTime = start,
                        startZoneOffset = offset,
                        endTime = end,
                        endZoneOffset = offset,
                        metadata = Metadata.manualEntry(clientRecordId = id, clientRecordVersion = version),
                        energy = Energy.kilocalories(maxOf(0.0, call.getDouble("kcal") ?: 0.0)),
                        protein = grams("proteinG"),
                        totalFat = grams("fatG"),
                        totalCarbohydrate = grams("carbsG"),
                        dietaryFiber = micro("fiberG", Mass.Companion::grams),
                        sodium = micro("sodiumMg", Mass.Companion::milligrams),
                        potassium = micro("potassiumMg", Mass.Companion::milligrams),
                        calcium = micro("calciumMg", Mass.Companion::milligrams),
                        iron = micro("ironMg", Mass.Companion::milligrams),
                        magnesium = micro("magnesiumMg", Mass.Companion::milligrams),
                        vitaminC = micro("vitCMg", Mass.Companion::milligrams),
                        vitaminD = micro("vitDMcg", Mass.Companion::micrograms),
                    ),
                ),
            )
            call.resolve()
        }
    }

    @PluginMethod
    fun deleteMeal(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("id is required")
        run(call) {
            client.deleteRecords(NutritionRecord::class, emptyList(), listOf(id))
            call.resolve()
        }
    }

    @PluginMethod
    fun listMeals(call: PluginCall) {
        val from = instant(call, "from") ?: return call.reject("from and to are required")
        val to = instant(call, "to") ?: return call.reject("from and to are required")
        run(call) {
            val meals = JSArray()
            var page: String? = null
            // Every page: a missed entry would be written again as a duplicate.
            do {
                val response = client.readRecords(
                    ReadRecordsRequest(
                        NutritionRecord::class,
                        TimeRangeFilter.between(from, to),
                        dataOriginFilter = setOf(DataOrigin(context.packageName)),
                        pageToken = page,
                    ),
                )
                for (r in response.records) {
                    val id = r.metadata.clientRecordId ?: continue
                    meals.put(JSObject().put("id", id).put("version", r.metadata.clientRecordVersion))
                }
                page = response.pageToken
            } while (page != null)
            call.resolve(JSObject().put("meals", meals))
        }
    }

    @PluginMethod
    fun readSamples(call: PluginCall) {
        val type = sampleType(call) ?: return
        val from = instant(call, "from") ?: return call.reject("from and to are required")
        val to = instant(call, "to") ?: return call.reject("from and to are required")
        run(call) {
            val samples = JSArray()
            // Not allowed: an empty list, as on iOS. Any other failure (a background read
            // included) rejects, so the pass deletes nothing on a read it never made.
            if (HealthPermission.getReadPermission(type) !in client.permissionController.getGrantedPermissions()) {
                return@run call.resolve(JSObject().put("samples", samples))
            }
            for (r in readAll(type, TimeRangeFilter.between(from, to), null)) {
                // The app's own samples are skipped: no loop (ADR-0066 §2).
                if (r.metadata.clientRecordId?.startsWith(OWN) == true) continue
                val (time, value) = timeAndValue(r)
                samples.put(JSObject().put("id", "hc:${r.metadata.id}").put("time", time.toString()).put("value", value))
            }
            call.resolve(JSObject().put("samples", samples))
        }
    }

    @PluginMethod
    fun writeSamples(call: PluginCall) {
        val type = sampleType(call) ?: return
        val items = call.getArray("items")?.toList<org.json.JSONObject>() ?: emptyList()
        val valid = items.all { item ->
            item.optString("id").startsWith(OWN) && item.has("value") &&
                runCatching { Instant.parse(item.optString("time")) }.isSuccess
        }
        if (!valid) return call.reject("each item needs an oct: id, time and value")
        // Built inside run: a record Health Connect refuses rejects the call instead of crashing the app.
        run(call) {
            val records = items.map { item ->
                // Health Connect replaces on a higher version and ignores the same or a lower one.
                val metadata = Metadata.manualEntry(clientRecordId = item.getString("id"), clientRecordVersion = item.optLong("version"))
                record(type, Instant.parse(item.getString("time")), item.getDouble("value"), metadata)
            }
            if (records.isNotEmpty()) client.insertRecords(records)
            call.resolve()
        }
    }

    @PluginMethod
    fun deleteSamples(call: PluginCall) {
        val type = sampleType(call) ?: return
        val ids = call.getArray("ids")?.toList<String>() ?: emptyList()
        // Another source's samples are never deleted, checked before the store.
        if (!ids.all { it.startsWith(OWN) }) return call.reject(NOT_OWN)
        run(call) {
            if (ids.isNotEmpty()) client.deleteRecords(type, emptyList(), ids)
            call.resolve()
        }
    }

    /** Debug builds only (ADR-0066 §7): «another source's» samples for native e2e. */
    @PluginMethod
    fun seedTestSamples(call: PluginCall) {
        if (!BuildConfig.DEBUG) return call.unimplemented()
        val name = call.getString("type") ?: ""
        val type = debugTypes[name] ?: sampleTypes[name] ?: return call.reject("unknown type")
        val items = call.getArray("items")?.toList<org.json.JSONObject>() ?: emptyList()
        run(call) {
            val records = items.mapNotNull { item ->
                val time = runCatching { Instant.parse(item.optString("time")) }.getOrNull() ?: return@mapNotNull null
                val metadata = Metadata.manualEntry(clientRecordId = "$TEST${UUID.randomUUID()}", clientRecordVersion = 1)
                val end = runCatching { Instant.parse(item.optString("end")) }.getOrNull()
                // Active energy takes an explicit end, so overlapping records can be seeded (OCT-1206).
                if (type == ActiveCaloriesBurnedRecord::class && end != null) {
                    val offset = ZoneId.systemDefault().rules.getOffset(time)
                    ActiveCaloriesBurnedRecord(
                        startTime = time, startZoneOffset = offset, endTime = end, endZoneOffset = offset,
                        energy = Energy.kilocalories(item.optDouble("value")), metadata = metadata,
                    )
                } else {
                    record(type, time, item.optDouble("value"), metadata)
                }
            }
            if (records.isNotEmpty()) client.insertRecords(records)
            call.resolve()
        }
    }

    @PluginMethod
    fun clearTestSamples(call: PluginCall) {
        if (!BuildConfig.DEBUG) return call.unimplemented()
        run(call) {
            for (type in sampleTypes.values + debugTypes.values) {
                val ids = try {
                    readAll(type, TimeRangeFilter.after(Instant.EPOCH), setOf(DataOrigin(context.packageName)))
                        .mapNotNull { it.metadata.clientRecordId }.filter { it.startsWith(TEST) }
                } catch (e: SecurityException) {
                    emptyList()
                }
                if (ids.isNotEmpty()) client.deleteRecords(type, emptyList(), ids)
            }
            call.resolve()
        }
    }

    private fun sampleType(call: PluginCall): KClass<out Record>? =
        sampleTypes[call.getString("type") ?: ""] ?: run {
            call.reject("type must be weight, bodyFat, height or water")
            null
        }

    /** Every page of a type's records. */
    @Suppress("UNCHECKED_CAST")
    private suspend fun readAll(type: KClass<out Record>, range: TimeRangeFilter, origins: Set<DataOrigin>?): List<Record> {
        val records = mutableListOf<Record>()
        var page: String? = null
        do {
            val response = client.readRecords(
                ReadRecordsRequest(type as KClass<Record>, range, dataOriginFilter = origins ?: emptySet(), ascendingOrder = true, pageToken = page),
            )
            records += response.records
            page = response.pageToken
        } while (page != null)
        return records
    }

    private fun timeAndValue(r: Record): Pair<Instant, Double> = when (r) {
        is WeightRecord -> r.time to r.weight.inKilograms
        is BodyFatRecord -> r.time to r.percentage.value
        is HeightRecord -> r.time to r.height.inMeters * 100
        is HydrationRecord -> r.startTime to r.volume.inMilliliters
        else -> error("unsupported record")
    }

    /**
     * One minute from `time`, never after now: Health Connect throws on a future record, and the
     * time may come from a clock a little ahead of the phone's. A future time lands on now on purpose.
     */
    private fun span(time: Instant): Pair<Instant, Instant> {
        val now = Instant.now()
        val start = minOf(time, now.minusSeconds(1))
        return start to minOf(start.plusSeconds(60), now)
    }

    /** Instant records at `time`; interval ones (water, steps) one minute from it; never in the future. */
    private fun record(type: KClass<out Record>, at: Instant, value: Double, metadata: Metadata): Record {
        val (time, end) = span(at)
        val offset = ZoneId.systemDefault().rules.getOffset(time)
        return when (type) {
            WeightRecord::class -> WeightRecord(time = time, zoneOffset = offset, weight = Mass.kilograms(value), metadata = metadata)
            BodyFatRecord::class -> BodyFatRecord(time = time, zoneOffset = offset, percentage = Percentage(value), metadata = metadata)
            HeightRecord::class -> HeightRecord(time = time, zoneOffset = offset, height = Length.meters(value / 100), metadata = metadata)
            HydrationRecord::class -> HydrationRecord(
                startTime = time, startZoneOffset = offset, endTime = end, endZoneOffset = offset,
                volume = Volume.milliliters(value), metadata = metadata,
            )
            else -> StepsRecord(
                startTime = time, startZoneOffset = offset, endTime = end, endZoneOffset = offset,
                count = value.toLong(), metadata = metadata,
            )
        }
    }

    /** Health Connect's settings, or its page in Google Play when it is to be installed or updated. */
    @PluginMethod
    fun openSettings(call: PluginCall) {
        val intent = if (sdkStatus() == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
            Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PROVIDER&url=healthconnect%3A%2F%2Fonboarding"))
                .setPackage("com.android.vending")
        } else {
            Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
        }
        try {
            activity.startActivity(intent)
        } catch (e: Exception) {
            // No Play Store: the same page on the web.
            try {
                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$PROVIDER")))
            } catch (e: Exception) {
                return call.reject("Nothing can open Health Connect")
            }
        }
        call.resolve()
    }

    private fun instant(call: PluginCall, key: String): Instant? =
        call.getString(key)?.let { runCatching { Instant.parse(it) }.getOrNull() }

    private companion object {
        const val PROVIDER = "com.google.android.apps.healthdata"
        const val OWN = "oct:"
        const val TEST = "e2e:"
        private val debugTypes = mapOf("steps" to StepsRecord::class, "activeEnergy" to ActiveCaloriesBurnedRecord::class)
        const val NOT_OWN = "only the app's own (oct:) samples can be deleted"
    }
}
